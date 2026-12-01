# Car & station firmware (Phase 3)

Firmware for the line-follower car **Roo** (`AGV-1`) and the station load-cell nodes (`S1`–`S4`), both on the **Ai-Thinker BW20-12F-Kit** (Realtek RTL8711Dx / RTL8721Dx "AmebaDplus", dual-band Wi-Fi + BLE 5.0, 4 MB flash). It is not an Arduino/AVR board, which the capstone rules require.

The firmware speaks exactly the MQTT contract in [docs/protocol.md](../docs/protocol.md) and behaves like the simulated car in [agv_brain/sim_devices.py](../agv_brain/sim_devices.py), so the AI and the website can't tell the real car from the simulator.

```
firmware/
├── agv_car/                    the car connected to the website (Roo, AGV-1: Wi-Fi + MQTT + line PID + servo + ultrasonic)
│   ├── config.h                ← EVERYTHING you edit: Wi-Fi, laptop IP, AGV-1 key, speeds, PID, servo angles
│   ├── pins.h                  BW20-12F-Kit pin map (matches the wiring already on the car)
│   ├── hal_platform.h          thin layer: ameba-rtos SDK / Arduino core / host tests
│   ├── motors.h                L298N (4-pin, default) or TB6612FNG (6-pin) driver
│   ├── line_pid.h              3- or 5-sensor PID + debounced black stop-line / junction detector
│   ├── fork_servo.h            50 Hz servo pulses for LIFT / LOWER
│   ├── ultrasonic.h            HC-SR04 at 20 Hz, median filter, stop / clear debounce
│   ├── battery.h               2S Li-ion % from the ADC, 16-sample moving average
│   ├── mqtt_protocol.h         MQTT 3.1.1 client (login, last will, real QoS 1) + JSON parser
│   ├── agv_controller.h        the state machine: task / reroute / resume / stop / charge
│   ├── app_agv_car/app_main.c  entry point for the Realtek ameba-rtos SDK (recommended)
│   ├── agv_car.ino             entry point for the Arduino IDE (alternative)
│   └── CMakeLists.txt, env.bat, Kconfig, prj.conf, soc_info.json   (SDK project files)
├── bw20_test/                  standalone 3-sensor IR line-follower test firmware (offline bench/track test, no Wi-Fi/MQTT)
│   ├── app_example/app_main.c  standalone 3-sensor IR line follower + serial console (`car ir/go/stop/F/B/L/R/S`)
│   └── CMakeLists.txt, env.bat, env.sh, Kconfig, prj.conf, soc_info.json
├── station_node/               a station (S1..S4) with an HX711 load cell
│   ├── config.h                ← station ID, key, material, calibration
│   ├── hx711_scale.h, station_mqtt.h
│   ├── app_station/app_main.c  ameba-rtos entry      station_node.ino  Arduino entry
│   └── (SDK project files)
└── tools/                      host utilities
    ├── car_control.py          optional keyboard TCP drive tester
    └── CH341SER.EXE            Windows CH340 USB-serial driver for BW20-12F-Kit
```

---

## 1. How Roo drives a task

The track is black tape on a light floor. **Every node is a straight black bar across the line**, wide enough that all 3 sensors see black at once (`[B B B]`):

- at a **junction** (cross `+` or `T`) the crossing tape already does this;
- at the **end of a spur** (rack `W-A`…, station `S1`…, dock `HOME`) stick a short perpendicular bar (about 3 cm thick and wider than the sensor bar) as the **stop marker**.

```
   rack / station spur                       what the sensors see
        ███████   ← stop bar                 [B B B]  → node! (counted once)
           █
           █      ← line                     [. B .]  → drive straight (PID)
           █
  ─────────█─────────  ← junction            [B B B]  → node! run next command
```

For a task `{"legs":[{"to":"W-B","commands":["STRAIGHT","RIGHT","LEFT","STOP"],"action":"LIFT"}, {"to":"S3","commands":["UTURN","STRAIGHT","STRAIGHT","STOP"],"action":"LOWER"}]}`:

```mermaid
flowchart TD
    A["task arrives (QoS 1, duplicates ignored by task_id)"] --> B["Leg 0: run commands[0] at once"]
    B --> C["Follow line with PID"]
    C -->|"[B B B] black bar"| D["node_index += 1, publish node event"]
    D --> E{"commands[node_index]"}
    E -->|"STRAIGHT / LEFT / RIGHT / UTURN"| C
    E -->|STOP| F["Brake ON the bar. LIFTING: fork up"]
    F --> G["publish done (LIFT) - website shows Picked up"]
    G --> H["Leg 1: commands[0] = UTURN, spin on the spot until the centre sensor is back on the line"]
    H --> C2["Follow line, count bars"]
    C2 -->|STOP| I["LOWERING: fork down, done (LOWER) - website shows Delivered"]
    I --> J["IDLE, ready for the next task"]
```

- **The 3-sensor stop bar is never counted twice:** a node needs `[B B B]` for 25 ms, then the sensors must leave it for 35 ms, then a 320 ms cool-down. After a stop or a turn the detector is disarmed until the car has left the bar it is standing on.
- **UTURN** = spin in place at full torque for at least 450 ms (so the sensors leave the old line), the centre sensor must see white, then the spin stops the moment the centre sensor sees black again. If no line is found in 3.5 s → `ERROR` event.
- **LEFT / RIGHT** at a junction = creep forward 180 ms (wheels over the crossing), then the same spin-until-captured logic with a 260 ms blind time.
- **Obstacle** (< 15 cm for 2 samples): brake, `BLOCKED`, `obstacle` event. When it is ≥ 18 cm for 500 ms → one `clear` event, then wait for `resume`. If `reroute` comes instead: take the new commands, run `commands[0]` (`UTURN`), drive back, the first bar reached is `node_index` 1, continue with `commands[1]`, … exactly like the simulator.
- **stop**: brake, back to `IDLE`. **charge**: drive the route, `done` with `"action":"CHARGE"`, `CHARGING` until the battery is ≥ 98 %, then `IDLE`.
- **Line lost** > 1.2 s while driving → brake, `ERROR`, `error` event.
- **Failsafe:** while `DRIVING`, if Wi-Fi or MQTT is down for more than 3 s, the motors stop and the car goes to `ERROR` (it never drives on blindly).
- Status (`state`, `battery`, `task_id`, `leg`, `node_index`, `fork`) is published retained every second **and right after connecting**, so Roo turns green on the website immediately. The broker publishes the last will `{"state":"OFFLINE"}` if Roo loses power.

---

## 2. Wiring (BW20-12F-Kit)

The **IR sensors and the motor driver stay exactly as they are wired now** (same pins as `firmware/bw20_test`). Only the new parts need wires.

### Header pins used

| Kit pin | GPIO | Connect to | Notes |
|---|---|---|---|
| 2 | PB17 | IR **Left** OUT | already wired (ADC-capable pin, used as digital) |
| 20 | PA27 | IR **Centre** OUT | already wired |
| 3 | PB18 | IR **Right** OUT | already wired |
| 5 | PB20 | L298N **IN1** (left forward) | already wired |
| 6 | PB21 | L298N **IN2** (left reverse) | already wired |
| 9 | PA8 | L298N **IN3** (right forward) | already wired |
| 10 | PA12 | L298N **IN4** (right reverse) | already wired |
| 16 | PB31 | HC-SR04 **TRIG** | new |
| 21 | PA26 | HC-SR04 **ECHO** through divider | new, **divider required** (below) |
| 17 | PB30 | Servo **signal** (orange) | new |
| 4 | PB19 | Battery divider midpoint | new, the only free ADC pin (AD_0, 0–3.3 V max!) |
| 19, 18 | PA30, PA31 | optional IR far-left / far-right | only if you upgrade to 5 sensors (`IR_SENSOR_COUNT 5`) |
| 7, 8 | LOG_RX, LOG_TX | USB serial (CH340) | keep free: flashing + `car …` console |

### Pins you must NOT use
- **Pin 24 (PA16) and pin 25 (PA13):** wired to the module's internal flash.
- **PB30 / PB31 must not be pulled LOW at power-on** (LOW = OTP / chip-test boot mode). That's why the ECHO divider (which pulls to GND) is on PA26, and only the servo signal and TRIG (both high-impedance inputs) are on PB30/PB31. If the board ever refuses to boot, unplug those two wires and reset.
- **PA28 / PA29 (pins 22/23)** are the USB D-/D+ pads and USB is enabled in the default build, so they are left free.

### Wiring notes
```
HC-SR04 ECHO ──[1 kΩ]──┬── PA26 (pin 21)        2S battery + ──[22 kΩ]──┬── PB19 (pin 4)
                       │                                                │
                    [2 kΩ]                                           [10 kΩ]
                       │                                                │
                      GND                                              GND
  5 V × 2/3 = 3.3 V                                8.4 V × 10/32 = 2.63 V (safe < 3.3 V)
```
- **Common ground:** battery −, L298N GND, buck converter GND, HC-SR04 GND, servo GND, IR sensors GND and the board GND must all be connected.
- **Power:** 2S pack → L298N `12V` input (motors). 2S pack → buck converter → **5 V** for the servo and the HC-SR04 (never power the servo from the board). IR sensors on **3.3 V** so their outputs never exceed 3.3 V. The board from its USB or from the buck 5 V into the kit's `5V` pin.
- Keep the L298N `ENA`/`ENB` jumpers **on** (the firmware does PWM on IN1–IN4 at 50 Hz like your test code). For a TB6612FNG instead: set `MOTOR_USE_PWM_PINS 1` in `config.h`, tie `STBY` to 3.3 V.

---

## 3. Toolchain: which one, and how to flash on Windows

**Use the Realtek ameba-rtos SDK** – it is the one officially supporting the RTL8721Dx in the BW20-12F. Because the SDK (~600 MB) and `rtk-toolchain` (~1.7 GB) are large external binaries, they are not checked into git; `env.bat` automatically checks `%AMEBA_RTOS_DIR%`, `firmware\ameba-rtos\env.bat`, and `C:\BW20_Development\ameba-rtos\env.bat`. The Realtek Arduino package (`package_realtek_amebad_index.json`) targets the older RTL8720DN/AmebaD boards (BW16, AMB21…); BW20 support there is not confirmed, so `agv_car.ino` is provided only as a fallback. No external libraries are needed for either (the MQTT client and JSON parser are built in, because Arduino `PubSubClient` can't publish QoS 1 and is limited to 256-byte messages).

### Build and flash (ameba-rtos)
1. Edit `firmware\agv_car\config.h`: `WIFI_SSID`, `WIFI_PASSWORD`, `MQTT_BROKER_IP` (`192.168.137.1` for the Windows hotspot) and `MQTT_DEVICE_KEY` (see step 4).
2. In a **Command Prompt** (`env.bat` opens the `AMEBA CMD` environment — wait for the prompt banner, then type `ameba.py build`):
   ```bat
   cd /d C:\Carkroo\firmware\agv_car
   env.bat
   ameba.py build
   ```
   This produces `build_RTL8721Dx\boot.bin` and `app.bin`.
3. Put the board in download mode: hold **BURN**, press and release **RST** (EN), release **BURN**. Find the COM port in Device Manager (CH340 driver included at `firmware\tools\CH341SER.EXE`).
   ```bat
   ameba.py flash -p COM5
   ```
   (or use Realtek's `AmebaImageTool.exe` with `boot.bin` + `app.bin`). Press **RST** to run.
4. Watch the log: `ameba.py monitor -p COM5` (1 500 000 baud). Type `car` for the bench commands.

The standalone IR line-follower test firmware (`firmware\bw20_test`) and station node (`firmware\station_node`) build and flash the exact same way:
```bat
cd /d C:\Carkroo\firmware\bw20_test
env.bat
ameba.py build
ameba.py flash -p COM5
```
```bat
cd /d C:\Carkroo\firmware\station_node
env.bat
ameba.py build
ameba.py flash -p COM5
```

You can also change Wi-Fi and the key **without reflashing**, in the serial console:
```
car wifi MyHotspot mypassword
car broker 192.168.137.1 <AGV-1 key>
```
(These last until the next reset; put them in `config.h` for good.)

---

## 4. Prepare the Windows laptop (once)

1. **Stop the background Mosquitto service** (it only listens on the laptop itself and holds port 1883). In an **administrator** PowerShell:
   ```powershell
   Stop-Service mosquitto
   Set-Service mosquitto -StartupType Manual
   ```
2. **Allow port 1883 in the Windows Firewall** (administrator PowerShell):
   ```powershell
   New-NetFirewallRule -DisplayName "Carkroo MQTT 1883" -Direction Inbound -Protocol TCP -LocalPort 1883 -Action Allow -Profile Any
   ```
3. **Turn on Mobile Hotspot:** Settings → Network & internet → Mobile hotspot. Set the name/password you put in `config.h`, band **2.4 GHz** (or "Any"). The laptop is then always `192.168.137.1` for the devices.
4. **Start the app** from the repository folder:
   ```powershell
   cd C:\Carkroo
   .venv\Scripts\python scripts\run_app.py
   ```
   It prints `MQTT broker with device keys on …:1883`. If it says the port is in use, step 1 was not done.
5. Open **http://localhost:8050**, log in to your factory, go to **Setup → Devices → AGV-1** and copy the 16-character key into `MQTT_DEVICE_KEY` (or `car broker 192.168.137.1 <key>`). Station keys are under the same page (`S1` … `S4`). *New key* invalidates the old one immediately.
6. Power Roo. Within a few seconds the log shows `[WIFI] Connected! Roo IP = 192.168.137.x` and `[MQTT] Connected & subscribed as AGV-1`, and Roo turns **green / IDLE** on the website.
   - `Broker refused login (rc=5)` → wrong key or wrong car ID.
   - stuck at connecting → firewall (step 2) or wrong IP.

### First runs: real car + simulated stations
Before the station nodes are built, run the stations in the simulator:
```powershell
.venv\Scripts\python scripts\run_simulator.py      # http://localhost:8060
```
On the simulator page choose the same factory, paste the keys from **Setup → Devices → "Copy all for the simulator"**, but **connect only the stations** (leave `AGV-1` to the real car – two clients with the same ID kick each other off). On the website press **Start** (Real factory). The AI now sends tasks to the real Roo.

---

## 5. Bench-test checklist (wheels off the floor first!)

Put Roo on a box so the wheels spin freely, connect USB, open the monitor, then:

| # | Test | Command | Pass when |
|---|---|---|---|
| 1 | Status / Wi-Fi / MQTT | `car status` | WiFi `UP`, MQTT `READY`, website shows Roo IDLE + battery |
| 2 | Motor directions | `car F`, `car B`, `car L`, `car R`, `car S` | F = both forward, L = spin left (left wheels back). Fix a reversed side with `INVERT_LEFT_MOTOR` / `INVERT_RIGHT_MOTOR` |
| 3 | IR sensors | hold over white, then black: `car ir` | white = `[. . .]`, tape = `B` on that sensor. All inverted? `car invert` once, then set `IR_BLACK_LEVEL` |
| 4 | Stop bar | put the car on a bar: `car ir` | `[B B B]` and `[BBB]=1` |
| 5 | Servo | `car lift`, `car lower` | fork reaches up/down without buzzing; tune `SERVO_UP_ANGLE_DEG` / `SERVO_DOWN_ANGLE_DEG` |
| 6 | Ultrasonic | object at 10 / 20 / 30 cm: `car us` | mean within ±1 cm; record a, b for `US_CAL_SLOPE_A/OFFSET_B` |
| 7 | Battery | `car bat` vs. a multimeter | volts match; adjust `VBAT_CAL_MULTIPLIER` |
| 8 | Last will | unplug Roo's power | website shows Roo offline at once |

Then on the floor tape:

| # | Test | Command | Pass when |
|---|---|---|---|
| 9 | Line following | on the line: `car go` | follows curves, **stops by itself on the next black bar** |
| 10 | Turn around | on a line: `car uturn` | spins in place and stops centred back on the line |
| 11 | Simulator rehearsal | real car + simulated stations (section 4) | node events and `done` appear on the website; Roo turns around after LIFT and finishes the delivery |
| 12 | Obstacle | put a box in the path during a task | stops ≥ 5 cm before it, website shows obstacle; remove it → `clear` → resumes |
| 13 | Failsafe | turn the hotspot off while it drives | motors stop within ~3 s |

Tuning knobs (all in `config.h`): `SPEED_BASE_PWM` (cruise), `PID_KP/KD`, `JUNCTION_CREEP_MS`, `TURN_90_BLIND_MS`, `UTURN_BLIND_MS`, `STOP_DIST_CM`. After timing the car (docs/calibration.md §5), put `speed_cm_s`, `turn_s`, `uturn_s` into `config/materials.yaml`.

---

## 6. Station node (S1–S4)

Each station board reads one or two HX711 load cells and publishes `factory/station/<id>/stock` every 5 s (QoS 0, not retained):
```json
{"material": "B", "stock": 2, "weight_g": 30.4, "ts": 125.4}
```
It also listens to `factory/car/+/event`; when it sees `done` / `LOWER` for its own station it re-weighs 0.8 s later and publishes at once (each `task_id` counted once).

| Kit pin | GPIO | HX711 |
|---|---|---|
| 5 | PB20 | DOUT (bin 0) |
| 6 | PB21 | SCK (bin 0) |
| 9 | PA8 | DOUT (bin 1, optional) |
| 10 | PA12 | SCK (bin 1, optional) |
| 3V3 / GND | | VCC / GND (power the HX711 from **3.3 V**) |

Set `STATION_ID`, `MQTT_DEVICE_KEY`, `NUM_STATION_BINS` and each bin's `MATERIAL` in `station_node/config.h`. Calibrate per [docs/calibration.md](../docs/calibration.md) §1 with the serial console: `station tare` (empty bin → `TARE_RAW`), `station cal` with each known weight (raw averages → fit `SCALE_PER_G`), weigh 10 parts → `UNIT_WEIGHT_G`. Stations with two materials need two HX711s (or two boards; give the second one a different `MQTT_CLIENT_ID` such as `S3-C`).
