/**
 * @file app_main.c
 * @brief Native Realtek ameba-rtos (RTL8721Dx / BW20-12F-Kit) Entry for AGV Car "Roo"
 */

#include "ameba_soc.h"
#include "os_wrapper.h"
#include "shell.h"
#include <math.h>

#include "config.h"
#include "pins.h"
#include "agv_controller.h"

volatile int g_ameba_wifi_ready = 0;

static char g_wifi_ssid[64] = WIFI_SSID;
static char g_wifi_pass[64] = WIFI_PASSWORD;
static volatile int g_wifi_force_reconnect = 0;

static AgvCar g_car;

static bool sta_has_valid_ip(void) {
    uint8_t *ip = lwip_get_ip(NETIF_WLAN_STA_INDEX);
    return (ip != NULL) && (ip[0] != 0);
}

void hal_wifi_start_bg(const char *ssid, const char *pass) {
    if (ssid && ssid[0]) {
        strncpy(g_wifi_ssid, ssid, sizeof(g_wifi_ssid) - 1);
        g_wifi_ssid[sizeof(g_wifi_ssid) - 1] = '\0';
    }
    if (pass) {
        strncpy(g_wifi_pass, pass, sizeof(g_wifi_pass) - 1);
        g_wifi_pass[sizeof(g_wifi_pass) - 1] = '\0';
    }
    g_wifi_force_reconnect = 1;
}

/* =========================================================================
 * Background Wi-Fi Association & Auto-Reconnect Task
 * ========================================================================= */
static void wifi_mgr_task(void *param) {
    (void)param;

    while (!wifi_is_running(STA_WLAN_INDEX)) {
        rtos_time_delay_ms(300);
    }
    hal_log("[WIFI] WLAN STA ready. Target SSID=\"%s\"\r\n", g_wifi_ssid);

    bool announced = false;

    while (1) {
        if (g_wifi_force_reconnect) {
            g_wifi_force_reconnect = 0;
            g_ameba_wifi_ready = 0;
            announced = false;
            wifi_disconnect();
            rtos_time_delay_ms(300);
        }

        // Check both SDK connectivity helper AND whether DHCP already assigned an IP
        // (handles SDK fast-connect/auto-reconnect and Windows Mobile Hotspot)
        if (lwip_check_connectivity(NETIF_WLAN_STA_INDEX) == CONNECTION_VALID || sta_has_valid_ip()) {
            g_ameba_wifi_ready = 1;
            if (!announced) {
                uint8_t *ip = lwip_get_ip(NETIF_WLAN_STA_INDEX);
                hal_log("[WIFI] Connected! Roo IP = %u.%u.%u.%u -> Broker %s:%u\r\n",
                        ip[0], ip[1], ip[2], ip[3],
                        g_car.mqtt.broker_ip, g_car.mqtt.broker_port);
                announced = true;
            }
            rtos_time_delay_ms(1000);
            continue;
        }

        g_ameba_wifi_ready = 0;
        announced = false;
        if (g_wifi_ssid[0] == '\0') {
            rtos_time_delay_ms(2000);
            continue;
        }

        struct rtw_network_info net = {0};
        size_t slen = strlen(g_wifi_ssid);
        if (slen > sizeof(net.ssid.val)) slen = sizeof(net.ssid.val);
        memcpy(net.ssid.val, g_wifi_ssid, slen);
        net.ssid.len = (unsigned char)slen;

        size_t plen = strlen(g_wifi_pass);
        if (plen > 0) {
            net.password = (unsigned char *)g_wifi_pass;
            net.password_len = (int)plen;
        } else {
            net.security_type = RTW_SECURITY_OPEN;
        }

        hal_log("[WIFI] Joining \"%s\"...\r\n", g_wifi_ssid);
        int ret = wifi_connect(&net, 1);
        if (ret == RTK_SUCCESS) {
            if (sta_has_valid_ip() || lwip_request_ip(NETIF_WLAN_STA_INDEX) == DHCP_ADDRESS_ASSIGNED) {
                uint8_t *ip = lwip_get_ip(NETIF_WLAN_STA_INDEX);
                g_ameba_wifi_ready = 1;
                announced = true;
                hal_log("[WIFI] Connected! Roo IP = %u.%u.%u.%u -> Broker %s:%u\r\n",
                        ip[0], ip[1], ip[2], ip[3],
                        g_car.mqtt.broker_ip, g_car.mqtt.broker_port);
                rtos_time_delay_ms(1000);
                continue;
            }
            hal_log("[WIFI] DHCP failed; retrying...\r\n");
            wifi_disconnect();
        } else {
            // If SDK auto-reconnect already connected while wifi_connect returned busy (-3),
            // the next loop iteration will immediately detect sta_has_valid_ip() and set ready=1.
            hal_log("[WIFI] Join status (rc=%d); checking link in 2 s...\r\n", ret);
        }

        rtos_time_delay_ms(2000);
    }
}

/* =========================================================================
 * Real-Time 1 ms AGV Control + Non-Blocking MQTT Loop Task
 * ========================================================================= */
static void agv_ctrl_task(void *param) {
    (void)param;

    hal_log("\r\n========================================================\r\n");
    hal_log(" Carkroo Phase 3 AGV Firmware (%s on BW20-12F-Kit)\r\n", CAR_ID);
    hal_log(" IR(%dch): L=PB17 C=PA27 R=PB18 | Motors: PB20,PB21,PA8,PA12\r\n", IR_SENSOR_COUNT);
    hal_log(" Ultrasonic: TRIG=PB31 ECHO=PA26 | Servo=PB30 | Vbat=PB19\r\n");
    hal_log(" Type `car` in serial console for bench-test commands.\r\n");
    hal_log("========================================================\r\n");

    while (1) {
        agv_car_tick(&g_car);
        rtos_time_delay_ms(1);
    }
}

/* =========================================================================
 * Interactive USB Serial Console Commands (`car ...`)
 * ========================================================================= */
static u32 car_shell_cmd(u16 argc, u8 *argv[]) {
    uint32_t now_ms = hal_millis();

    if (argc < 1) {
        hal_log("\r\n=== Roo AGV Serial Commands ===\r\n"
                "  car status              : Show state, Wi-Fi IP, MQTT, sensors, battery\r\n"
                "  car ir                  : Read IR sensors [L C R] & [B B B] stop-line flag\r\n"
                "  car invert              : Flip IR black/white polarity (HIGH vs LOW)\r\n"
                "  car go                  : Bench line-follow until next [B B B] stop line\r\n"
                "  car uturn               : Spin 180 deg around itself back onto black track\r\n"
                "  car stop                : Brake motors & reset ERROR -> IDLE\r\n"
                "  car lift | car lower    : Test fork servo UP / DOWN angles\r\n"
                "  car us                  : Take 10x ultrasonic calibration readings\r\n"
                "  car bat                 : Read 2S battery ADC voltage & %\r\n"
                "  car F | B | L | R | S   : Direct motor polarity test\r\n"
                "  car wifi <ssid> <pass>  : Set Wi-Fi credentials at runtime\r\n"
                "  car broker <ip> <key>   : Set Laptop IP & AGV-1 key at runtime\r\n");
        return TRUE;
    }

    const char *sub = (const char *)argv[0];

    if (strcmp(sub, "status") == 0) {
        uint8_t *ip = lwip_get_ip(NETIF_WLAN_STA_INDEX);
        line_pid_sample(&g_car.line, now_ms);
        int d_cm = (int)(g_car.sonar.distance_cm + 0.5f);
        int b10  = (int)(g_car.battery.percent * 10.0f + 0.5f);
        hal_log("[STATUS] state=%s | WiFi=%s (%u.%u.%u.%u) | MQTT=%s (%s:%u)\r\n"
                "         task=%ld leg=%ld node_idx=%ld fork=%s | IR=[%c %c %c] | US=%d cm | Bat=%d.%d%%\r\n",
                agv_state_str(g_car.state),
                hal_wifi_is_connected() ? "UP" : "DOWN",
                ip[0], ip[1], ip[2], ip[3],
                mqtt_client_is_ready(&g_car.mqtt) ? "READY" : "DISCONNECTED",
                g_car.mqtt.broker_ip, g_car.mqtt.broker_port,
                (long)g_car.task_id, (long)g_car.leg, (long)g_car.node_index,
                fork_servo_state_str(&g_car.fork),
                g_car.line.b[1] ? 'B' : '.',
                g_car.line.b[2] ? 'B' : '.',
                g_car.line.b[3] ? 'B' : '.',
                d_cm, b10 / 10, b10 % 10);
        return TRUE;
    }

    if (strcmp(sub, "ir") == 0) {
        line_pid_sample(&g_car.line, now_ms);
        hal_log("[IR] seen [%c %c %c] (B=black, .=white, black_level=%d, [BBB]=%d)\r\n",
                g_car.line.b[1] ? 'B' : '.',
                g_car.line.b[2] ? 'B' : '.',
                g_car.line.b[3] ? 'B' : '.',
                g_car.line.black_level,
                g_car.line.raw_junction ? 1 : 0);
        return TRUE;
    }

    if (strcmp(sub, "invert") == 0) {
        g_car.line.black_level = g_car.line.black_level ? 0 : 1;
        hal_log("[IR] black_level flipped to %d (%s on black tape)\r\n",
                g_car.line.black_level, g_car.line.black_level ? "HIGH" : "LOW");
        return TRUE;
    }

    if (strcmp(sub, "stop") == 0 || strcmp(sub, "S") == 0 || strcmp(sub, "s") == 0) {
        motors_brake(&g_car.motors);
        g_car.local_manual_mode = false;
        g_car.task_id = -1;
        g_car.leg = -1;
        g_car.state = AGV_STATE_IDLE;
        agv_publish_status_now(&g_car, now_ms);
        hal_log("[CAR] Stopped -> IDLE\r\n");
        return TRUE;
    }

    if (strcmp(sub, "go") == 0) {
        g_car.local_manual_mode = true;
        agv_execute_drive_cmd(&g_car, DRIVE_CMD_STRAIGHT, false, now_ms);
        hal_log("[CAR] Bench line-following ON (stops automatically at [B B B] line)\r\n");
        return TRUE;
    }

    if (strcmp(sub, "uturn") == 0) {
        g_car.local_manual_mode = true;
        agv_execute_drive_cmd(&g_car, DRIVE_CMD_UTURN, false, now_ms);
        hal_log("[CAR] Spinning 180 deg until center sensor locks onto black track...\r\n");
        return TRUE;
    }

    if (strcmp(sub, "lift") == 0) {
        fork_servo_lift(&g_car.fork);
        hal_log("[FORK] Lifting to %d deg\r\n", SERVO_UP_ANGLE_DEG);
        return TRUE;
    }

    if (strcmp(sub, "lower") == 0) {
        fork_servo_lower(&g_car.fork);
        hal_log("[FORK] Lowering to %d deg\r\n", SERVO_DOWN_ANGLE_DEG);
        return TRUE;
    }

    if (strcmp(sub, "us") == 0) {
        float vals[10];
        float sum = 0.0f;
        for (int i = 0; i < 10; ++i) {
            vals[i] = ultrasonic_measure_once_cm();
            sum += vals[i];
            rtos_time_delay_ms(55);
        }
        float mean = sum / 10.0f;
        float var = 0.0f;
        for (int i = 0; i < 10; ++i) {
            float d = vals[i] - mean;
            var += d * d;
        }
        int m10 = (int)(mean * 10.0f + 0.5f);
        int s10 = (int)(sqrtf(var / 10.0f) * 10.0f + 0.5f);
        hal_log("[US] 10-sample mean = %d.%d cm, std_dev = %d.%d cm\r\n",
                m10 / 10, m10 % 10, s10 / 10, s10 % 10);
        return TRUE;
    }

    if (strcmp(sub, "bat") == 0) {
        battery_sample_now(&g_car.battery);
        int v100 = (int)(g_car.battery.voltage_v * 100.0f + 0.5f);
        int p10  = (int)(g_car.battery.percent * 10.0f + 0.5f);
        hal_log("[BAT] ADC=%ld mV (%s) -> Vbat=%d.%02d V, %d.%d%%\r\n",
                (long)g_car.battery.last_adc_mv,
                g_car.battery.divider_detected ? "divider OK" : "unwired fallback",
                v100 / 100, v100 % 100, p10 / 10, p10 % 10);
        return TRUE;
    }

    if (strcmp(sub, "wifi") == 0 && argc >= 2) {
        const char *new_ssid = (const char *)argv[1];
        const char *new_pass = (argc >= 3) ? (const char *)argv[2] : "";
        hal_wifi_start_bg(new_ssid, new_pass);
        hal_log("[WIFI] Reconnecting to SSID=\"%s\"...\r\n", new_ssid);
        return TRUE;
    }

    if (strcmp(sub, "broker") == 0 && argc >= 3) {
        const char *ip  = (const char *)argv[1];
        const char *key = (const char *)argv[2];
        mqtt_client_set_broker(&g_car.mqtt, ip, MQTT_BROKER_PORT, key);
        hal_log("[MQTT] Broker updated to %s:%u (key len=%u)\r\n",
                ip, MQTT_BROKER_PORT, (unsigned)strlen(key));
        return TRUE;
    }

    // Direct manual motor polarity test: car F | B | L | R
    g_car.local_manual_mode = true;
    g_car.state = AGV_STATE_IDLE;
    switch (sub[0]) {
    case 'F': case 'f': motors_set(&g_car.motors,  SPEED_BASE_PWM,        SPEED_BASE_PWM);        break;
    case 'B': case 'b': motors_set(&g_car.motors, -SPEED_BASE_PWM,       -SPEED_BASE_PWM);        break;
    case 'L': case 'l': motors_pivot_left(&g_car.motors,  SPEED_SHARP_PIVOT_PWM);                 break;
    case 'R': case 'r': motors_pivot_right(&g_car.motors, SPEED_SHARP_PIVOT_PWM);                 break;
    default:            motors_brake(&g_car.motors);                                              break;
    }
    return TRUE;
}

CMD_TABLE_DATA_SECTION
const COMMAND_TABLE agv_car_cmd_table[] = {
    {"car", car_shell_cmd},
};

void app_example(void) {
    agv_car_init(&g_car);
    rtos_task_create(NULL, "wifi_mgr", wifi_mgr_task, NULL, 1024 * 4, 1);
    rtos_task_create(NULL, "agv_ctrl", agv_ctrl_task, NULL, 1024 * 6, 2);
}