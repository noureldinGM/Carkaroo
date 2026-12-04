# Carkaroo (Roo) — Complete From-Scratch Setup & Car Flashing Guide

This guide walks you through everything needed on a Windows PC to:
1. Download the Carkaroo project (website + AI + car firmware)
2. Set up the Realtek `ameba-rtos` SDK to flash the **BW20-12F-Kit** car board
3. Run the local Carkaroo website & MQTT broker
4. Flash the firmware onto the car ("Roo") and connect it to the website

---

## 1. What You Need to Install First (One-Time Setup)

1. **Git**: https://git-scm.com/download/win
2. **Python 3.11+**: https://www.python.org/downloads/ *(check **"Add Python to PATH"** during install)*
3. **Eclipse Mosquitto** (local MQTT broker): https://mosquitto.org/download/ *(install with default path `C:\Program Files\mosquitto`)*
4. **CH340 USB-Serial Driver** (so Windows recognizes the BW20-12F-Kit over USB):
   - Already included inside this repo at `firmware\tools\CH341SER.EXE` — double-click it and click **INSTALL**.

---

## 2. Download the Carkaroo Repository

Open **PowerShell** (or Command Prompt) and run:

```powershell
cd C:\
git clone https://github.com/noureldinGM/Carkaroo.git Carkroo
cd C:\Carkroo
```

Create the Python virtual environment and install dependencies:

```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
```

Inside `C:\Carkroo\firmware\`, you now have everything for the hardware in one place:
- `firmware\agv_car\` — **Main car firmware** (line following, turns, fork servo, ultrasonic, battery, Wi-Fi + MQTT connection to the website)
- `firmware\bw20_test\` — **Standalone IR line-follower test firmware** (tests motors & IR sensors offline without Wi-Fi/MQTT)
- `firmware\station_node\` — **Station load-cell firmware** (`S1`–`S4`)
- `firmware\tools\` — `CH341SER.EXE` (USB driver) and `car_control.py`

---

## 3. Install the Realtek `ameba-rtos` SDK (One-Time Setup for Flashing the Car)

The car uses an **Ai-Thinker BW20-12F-Kit** (Realtek RTL8721Dx / AmebaDplus). Because the SDK and compiler toolchain are ~2.3 GB, they are downloaded separately from Realtek's official repo:

1. Clone `ameba-rtos` right inside `C:\Carkroo\firmware\ameba-rtos` (or `C:\BW20_Development\ameba-rtos` — `env.bat` automatically checks both):
   ```powershell
   git clone --depth 1 https://github.com/Ameba-AIoT/ameba-rtos.git C:\Carkroo\firmware\ameba-rtos
   ```
2. Open **Command Prompt** (`cmd.exe`) and initialize the SDK once (this downloads the Realtek GCC toolchain into `C:\rtk-toolchain` automatically):
   ```bat
   cd /d C:\Carkroo\firmware\ameba-rtos
   env.bat
   ameba.py install
   ```
   *(If prompted for Python packages, allow `ameba.py` to install them.)*

---

## 4. Prepare Your Windows Laptop for the Car (One-Time Setup)

1. **Stop the default Windows Mosquitto service** (Carkaroo starts its own authenticated Mosquitto broker on port 1883):
   Open **PowerShell as Administrator** and run:
   ```powershell
   Stop-Service mosquitto
   Set-Service mosquitto -StartupType Manual
   ```
2. **Allow port 1883 in Windows Firewall** (same Administrator PowerShell):
   ```powershell
   New-NetFirewallRule -DisplayName "Carkroo MQTT 1883" -Direction Inbound -Protocol TCP -LocalPort 1883 -Action Allow -Profile Any
   ```
3. **Turn on Windows Mobile Hotspot**:
   - Go to **Settings → Network & internet → Mobile hotspot**
   - Turn it **On**
   - Set **Network band** to **2.4 GHz** (or *Any available*)
   - Note your Hotspot **Network name (SSID)** and **Password**
   - On Windows Mobile Hotspot, your laptop's IP address for the car is always **`192.168.137.1`**.

---

## 5. Start the Carkaroo Website & Get the Car's Device Key

1. Open **PowerShell** in `C:\Carkroo`:
   ```powershell
   cd C:\Carkroo
   .venv\Scripts\python scripts\run_app.py
   ```
   You should see: `MQTT broker with device keys on ...:1883` and `Dashboard on http://localhost:8050`.
2. Open **http://localhost:8050** in your browser.
3. Log in or create a factory.
4. Go to **Setup → Devices → AGV-1** and copy the **16-character device key**.

---

## 6. Configure Wi-Fi & Device Key in the Car Code

Open `C:\Carkroo\firmware\agv_car\config.h` in any text editor (VS Code, Notepad, etc.) and edit these 4 lines near the top:

```c
#define WIFI_SSID        "YOUR_HOTSPOT_NAME"
#define WIFI_PASSWORD    "YOUR_HOTSPOT_PASSWORD"
#define MQTT_BROKER_IP   "192.168.137.1"
#define MQTT_DEVICE_KEY  "PASTE_16_CHAR_KEY_HERE"
```

Save the file.

*(Tip: You can also change Wi-Fi and broker settings temporarily without reflashing by typing `car wifi <ssid> <pass>` and `car broker 192.168.137.1 <key>` in the serial monitor.)*

---

## 7. Build & Flash the Code onto the Car

1. Plug the **BW20-12F-Kit** into your laptop via USB.
2. Open **Device Manager → Ports (COM & LPT)** and note the **CH340** COM port number (for example, `COM5`).
   - If you don't see it, run `C:\Carkroo\firmware\tools\CH341SER.EXE` to install the driver and replug the USB cable.
3. Open **Command Prompt** (`cmd.exe`) and run:
   ```bat
   cd /d C:\Carkroo\firmware\agv_car
   env.bat
   ```
   Wait until the `AMEBA CMD` prompt appears, then build the firmware:
   ```bat
   ameba.py build
   ```
4. **Put the BW20 board into Download (Flash) Mode**:
   - Hold down the **BURN** button
   - Press and release the **RST** (EN) button
   - Release the **BURN** button
5. **Flash the board** (replace `COM5` with your COM port from Device Manager):
   ```bat
   ameba.py flash -p COM5
   ```
6. When flashing finishes, press the **RST** button on the board to start the car!

### Optional: Flash the Standalone Line-Follower Test (`bw20_test`)
If you only want to test the IR sensors and motors offline without Wi-Fi/MQTT:
```bat
cd /d C:\Carkroo\firmware\bw20_test
env.bat
ameba.py build
ameba.py flash -p COM5
```

---

## 8. Test the Car & Connect to the Website

Open the live serial monitor (1,500,000 baud):
```bat
ameba.py monitor -p COM5 -b 1500000
```

Within a few seconds you should see:
```text
[WIFI] Connected! Roo IP = 192.168.137.x
[MQTT] Connected & subscribed as AGV-1
```
And on **http://localhost:8050**, Roo (`AGV-1`) turns **green / IDLE**.

### Quick Bench-Test Commands (put the car on a box so wheels spin freely first!)
Type these directly into the serial monitor:
- `car status` — Check Wi-Fi, MQTT, battery, and state
- `car F` / `car B` / `car L` / `car R` / `car S` — Test forward, backward, left, right, stop
- `car ir` — Check 3 IR sensors (`[. . .]` on white floor, `[B B B]` on black stop bar)
- `car lift` / `car lower` — Test the fork servo
- `car us` — Test the ultrasonic obstacle sensor
- `car go` — Follow a black tape line and stop automatically at the next black cross-bar

### Running with Real Car + Simulated Stations
If the physical station nodes aren't connected yet, open a second PowerShell terminal:
```powershell
cd C:\Carkroo
.venv\Scripts\python scripts\run_simulator.py
```
Open **http://localhost:8060**, select the same factory, paste the device keys from **Setup → Devices → "Copy all for the simulator"**, and **only connect the stations** (leave `AGV-1` disconnected in the simulator so the real car uses it). Then click **Start** on `http://localhost:8050`.

---

## 9. Viewing Live Telemetry from Any Other Device (Vercel)

Anyone on any phone or laptop (even on mobile data / a different Wi-Fi) can view the live factory in read-only mode at:
- **https://carkaroo.vercel.app**

*(Note: For live updates to appear on Vercel, the laptop running `scripts\run_app.py` must have internet access and the Supabase bridge key in `config\supabase.local.yaml`.)*

---

## 10. Quick Troubleshooting

| Problem | Fix |
|---|---|
| `Broker refused login (rc=5)` in monitor | Wrong `MQTT_DEVICE_KEY` in `config.h` — copy the exact 16-char key from `http://localhost:8050` → Setup → Devices → `AGV-1`. |
| Car connects to Wi-Fi but stuck connecting to MQTT | Check Windows Firewall rule for port 1883 (Step 4.2) and make sure `MQTT_BROKER_IP` is `192.168.137.1` (Windows Hotspot). |
| `scripts\run_app.py` says port 1883 is in use | Stop the Windows Mosquitto service (`Stop-Service mosquitto` in Admin PowerShell, Step 4.1). |
| `ameba.py flash` fails to connect | Re-enter download mode: hold **BURN**, tap **RST**, release **BURN**, then run `ameba.py flash -p COMx` again. |
| Board won't boot when wired | Make sure `PB30` (servo) and `PB31` (HC-SR04 TRIG) are not pulled LOW at power-on; unplug them and press **RST** to verify. |
