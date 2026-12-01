/**
 * @file agv_car.ino
 * @brief Phase 3 Firmware for Carkroo Line-Follower AGV Car "Roo" (Arduino IDE Entry)
 *
 * Target Hardware: Ai-Thinker BW20-12F-Kit (Realtek RTL8711Dx / RTL8721Dx)
 *   - Note: For fastest/most reliable Windows builds on BW20-12F-Kit, you can ALSO
 *     build natively with Realtek ameba-rtos (`app_agv_car/app_main.c` in this same
 *     folder) using `C:\BW20_Development\ameba-rtos` — zero code changes required!
 *
 * Interactive USB Serial Bench-Test Commands (115200 baud, when IDLE / ERROR):
 *   ?  - Show help & current state / Wi-Fi / MQTT status
 *   i  - Read 3/5 IR line sensors ([B B B] check & polarity)
 *   v  - Invert IR black/white logic level
 *   u  - Run 10x HC-SR04 ultrasonic calibration sample (mean & std dev)
 *   b  - Read 2S battery ADC voltage & percentage
 *   l  - Test fork LIFT servo angle
 *   d  - Test fork LOWER servo angle
 *   t  - Test 180-deg UTURN spin around itself until back on black track
 *   g  - Test standalone line-follow until next [B B B] stop line
 *   s  - Emergency STOP motors & reset ERROR -> IDLE
 */

#include <math.h>
#include "config.h"
#include "pins.h"
#include "agv_controller.h"

static AgvCar g_car;

static void run_ultrasonic_cal_burst(void) {
    float vals[10];
    float sum = 0.0f;
    hal_log("\r\n[CAL] Taking 10 ultrasonic samples...\r\n");
    for (int i = 0; i < 10; ++i) {
        vals[i] = ultrasonic_measure_once_cm();
        sum += vals[i];
        hal_delay_ms(60);
    }
    float mean = sum / 10.0f;
    float var = 0.0f;
    for (int i = 0; i < 10; ++i) {
        float diff = vals[i] - mean;
        var += diff * diff;
    }
    float sd = sqrtf(var / 10.0f);
    int m10 = (int)(mean * 10.0f + 0.5f);
    int s10 = (int)(sd * 10.0f + 0.5f);
    hal_log("[CAL] Ultrasonic 10-sample avg = %d.%d cm, std_dev = %d.%d cm\r\n",
            m10 / 10, m10 % 10, s10 / 10, s10 % 10);
}

static void handle_serial_bench_cli(void) {
    if (!Serial.available()) return;
    char ch = (char)Serial.read();
    if (ch == '\r' || ch == '\n' || ch == ' ') return;

    uint32_t now_ms = hal_millis();
    switch (ch) {
    case 's':
    case 'S':
        motors_brake(&g_car.motors);
        g_car.local_manual_mode = false;
        g_car.task_id = -1;
        g_car.leg = -1;
        g_car.state = AGV_STATE_IDLE;
        agv_publish_status_now(&g_car, now_ms);
        hal_log("[CLI] STOPPED -> IDLE\r\n");
        break;

    case 'i':
    case 'I':
        line_pid_sample(&g_car.line, now_ms);
        hal_log("[CLI] IR [%c %c %c] (5ch: %u%u%u%u%u) junction=%d black_lvl=%d\r\n",
                g_car.line.b[1] ? 'B' : '.',
                g_car.line.b[2] ? 'B' : '.',
                g_car.line.b[3] ? 'B' : '.',
                g_car.line.b[0], g_car.line.b[1], g_car.line.b[2],
                g_car.line.b[3], g_car.line.b[4],
                g_car.line.raw_junction ? 1 : 0,
                g_car.line.black_level);
        break;

    case 'v':
    case 'V':
        g_car.line.black_level = g_car.line.black_level ? 0 : 1;
        hal_log("[CLI] IR black_level set to %d\r\n", g_car.line.black_level);
        break;

    case 'u':
    case 'U':
        if (g_car.state == AGV_STATE_IDLE || g_car.state == AGV_STATE_ERROR) {
            run_ultrasonic_cal_burst();
        }
        break;

    case 'b':
    case 'B':
        battery_sample_now(&g_car.battery);
        hal_log("[CLI] Battery ADC=%ld mV, Vbat=%d.%02d V, Soc=%d.%d%%\r\n",
                (long)g_car.battery.last_adc_mv,
                (int)g_car.battery.voltage_v,
                (int)(g_car.battery.voltage_v * 100.0f) % 100,
                (int)g_car.battery.percent,
                (int)(g_car.battery.percent * 10.0f) % 10);
        break;

    case 'l':
    case 'L':
        if (g_car.state == AGV_STATE_IDLE || g_car.state == AGV_STATE_ERROR) {
            fork_servo_lift(&g_car.fork);
            hal_log("[CLI] Fork -> UP (%d deg)\r\n", SERVO_UP_ANGLE_DEG);
        }
        break;

    case 'd':
    case 'D':
        if (g_car.state == AGV_STATE_IDLE || g_car.state == AGV_STATE_ERROR) {
            fork_servo_lower(&g_car.fork);
            hal_log("[CLI] Fork -> DOWN (%d deg)\r\n", SERVO_DOWN_ANGLE_DEG);
        }
        break;

    case 't':
    case 'T':
        if (g_car.state == AGV_STATE_IDLE || g_car.state == AGV_STATE_ERROR) {
            g_car.local_manual_mode = true;
            agv_execute_drive_cmd(&g_car, DRIVE_CMD_UTURN, false, now_ms);
            hal_log("[CLI] Testing 180-deg UTURN until center sensor locks onto track...\r\n");
        }
        break;

    case 'g':
    case 'G':
        if (g_car.state == AGV_STATE_IDLE || g_car.state == AGV_STATE_ERROR) {
            g_car.local_manual_mode = true;
            agv_execute_drive_cmd(&g_car, DRIVE_CMD_STRAIGHT, false, now_ms);
            hal_log("[CLI] Bench line-follow started (will stop on [B B B] black line)\r\n");
        }
        break;

    case '?':
    default:
        hal_log("\r\n=== Roo AGV Bench CLI ===\r\n"
                "State=%s | WiFi=%s | MQTT=%s (%s:%u)\r\n"
                "Commands: [i]R  [v]invert  [u]ltrasonic  [b]attery  "
                "[l]ift  [d]own  [t]uturn  [g]o-to-line  [s]top\r\n",
                agv_state_str(g_car.state),
                hal_wifi_is_connected() ? "UP" : "DOWN",
                mqtt_client_is_ready(&g_car.mqtt) ? "READY" : "CONNECTING",
                g_car.mqtt.broker_ip, g_car.mqtt.broker_port);
        break;
    }
}

void setup() {
    Serial.begin(115200);
    delay(300);
    hal_log("\r\n============================================\r\n");
    hal_log(" Carkroo Phase 3 AGV Firmware - Car %s\r\n", CAR_ID);
    hal_log(" Broker target: %s:%u\r\n", MQTT_BROKER_IP, MQTT_BROKER_PORT);
    hal_log("============================================\r\n");

    agv_car_init(&g_car);
    hal_wifi_start_bg(WIFI_SSID, WIFI_PASSWORD);
}

void loop() {
    agv_car_tick(&g_car);
    handle_serial_bench_cli();
    delay(1);
}
