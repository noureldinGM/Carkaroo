/**
 * @file app_main.c
 * @brief Native Realtek ameba-rtos (RTL8721Dx / BW20-12F-Kit) Entry for Station Node
 *
 * USB Serial Shell Commands (`station ...`):
 *   station status            : Show Wi-Fi, MQTT, raw HX711, weight (g), stock units
 *   station tare [0|1]        : 20-sample empty-bin tare calibration
 *   station cal  [0|1]        : 20-sample raw average for known-weight calibration table
 *   station pub               : Force immediate stock MQTT publish
 *   station wifi <ssid> <pw>  : Set Wi-Fi credentials at runtime
 *   station broker <ip> <key> : Set Laptop IP & station key at runtime
 */

#include "ameba_soc.h"
#include "os_wrapper.h"
#include "shell.h"

#include "config.h"
#include "station_mqtt.h"

volatile int g_ameba_wifi_ready = 0;

static char g_wifi_ssid[64] = WIFI_SSID;
static char g_wifi_pass[64] = WIFI_PASSWORD;
static volatile int g_wifi_force_reconnect = 0;

static StationNode g_station;

void hal_wifi_start_bg(const char *ssid, const char *pass) {
    if (ssid && ssid[0]) strncpy(g_wifi_ssid, ssid, sizeof(g_wifi_ssid) - 1);
    if (pass)            strncpy(g_wifi_pass, pass, sizeof(g_wifi_pass) - 1);
    g_wifi_force_reconnect = 1;
}

static void wifi_mgr_task(void *param) {
    (void)param;
    while (!wifi_is_running(STA_WLAN_INDEX)) {
        rtos_time_delay_ms(300);
    }

    while (1) {
        if (g_wifi_force_reconnect) {
            g_wifi_force_reconnect = 0;
            g_ameba_wifi_ready = 0;
            wifi_disconnect();
            rtos_time_delay_ms(300);
        }
        if (lwip_check_connectivity(NETIF_WLAN_STA_INDEX) == CONNECTION_VALID) {
            g_ameba_wifi_ready = 1;
            rtos_time_delay_ms(1000);
            continue;
        }
        g_ameba_wifi_ready = 0;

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

        if (wifi_connect(&net, 1) == RTK_SUCCESS &&
            lwip_request_ip(NETIF_WLAN_STA_INDEX) == DHCP_ADDRESS_ASSIGNED) {
            g_ameba_wifi_ready = 1;
            rtos_time_delay_ms(1000);
            continue;
        }
        wifi_disconnect();
        rtos_time_delay_ms(3000);
    }
}

static void station_main_task(void *param) {
    (void)param;
    hal_log("\r\n========================================================\r\n");
    hal_log(" Carkroo Station Load-Cell Node (%s on BW20-12F-Kit)\r\n", STATION_ID);
    hal_log(" HX711 Bin0 (%s): DOUT=PB20 SCK=PB21\r\n", BIN0_MATERIAL);
    hal_log(" Type `station` in serial console for calibration tools.\r\n");
    hal_log("========================================================\r\n");

    while (1) {
        station_tick(&g_station);
        rtos_time_delay_ms(10);
    }
}

static u32 station_shell_cmd(u16 argc, u8 *argv[]) {
    if (argc < 1 || strcmp((const char *)argv[0], "status") == 0) {
        for (uint8_t i = 0; i < g_station.num_bins; ++i) {
            Hx711Bin *b = &g_station.bins[i];
            int w10 = (int)(b->weight_g * 10.0f + 0.5f);
            hal_log("[STATION %s] MQTT=%s | Bin%u(%s): online=%d raw=%ld weight=%d.%d g -> %ld units\r\n",
                    g_station.station_id,
                    (g_station.state == MQTT_LINK_READY) ? "READY" : "DISCONNECTED",
                    (unsigned)i, b->material, b->sensor_online ? 1 : 0,
                    (long)b->last_raw, w10 / 10, (w10 < 0 ? -w10 : w10) % 10,
                    (long)b->stock_units);
        }
        hal_log("Commands: station status | station tare [0|1] | station cal [0|1] | "
                "station pub | station wifi <ssid> <pw> | station broker <ip> <key>\r\n");
        return TRUE;
    }

    const char *sub = (const char *)argv[0];
    int bin_i = (argc >= 2) ? atoi((const char *)argv[1]) : 0;
    if (bin_i < 0 || bin_i >= (int)g_station.num_bins) bin_i = 0;

    if (strcmp(sub, "tare") == 0) {
        int32_t avg = 0;
        if (hx711_read_avg20(&g_station.bins[bin_i], &avg)) {
            g_station.bins[bin_i].tare_raw = avg;
            hal_log("[CAL] Bin%d (%s) TARE_RAW = %ld (save in station_node/config.h)\r\n",
                    bin_i, g_station.bins[bin_i].material, (long)avg);
        } else {
            hal_log("[CAL] HX711 Bin%d DOUT timeout (check 3.3V power & wiring)\r\n", bin_i);
        }
        return TRUE;
    }

    if (strcmp(sub, "cal") == 0) {
        int32_t avg = 0;
        if (hx711_read_avg20(&g_station.bins[bin_i], &avg)) {
            hal_log("[CAL] Bin%d (%s) 20-sample raw_avg = %ld (raw - tare = %ld)\r\n",
                    bin_i, g_station.bins[bin_i].material, (long)avg,
                    (long)(avg - g_station.bins[bin_i].tare_raw));
        } else {
            hal_log("[CAL] HX711 Bin%d DOUT timeout\r\n", bin_i);
        }
        return TRUE;
    }

    if (strcmp(sub, "pub") == 0) {
        station_publish_all_bins(&g_station, hal_millis());
        return TRUE;
    }

    if (strcmp(sub, "wifi") == 0 && argc >= 2) {
        hal_wifi_start_bg((const char *)argv[1], (argc >= 3) ? (const char *)argv[2] : "");
        return TRUE;
    }

    if (strcmp(sub, "broker") == 0 && argc >= 3) {
        strncpy(g_station.broker_ip,  (const char *)argv[1], sizeof(g_station.broker_ip) - 1);
        strncpy(g_station.device_key, (const char *)argv[2], sizeof(g_station.device_key) - 1);
        station_drop_link(&g_station, hal_millis());
        return TRUE;
    }

    return TRUE;
}

CMD_TABLE_DATA_SECTION
const COMMAND_TABLE station_cmd_table[] = {
    {"station", station_shell_cmd},
};

void app_example(void) {
    station_init(&g_station);
    rtos_task_create(NULL, "wifi_mgr", wifi_mgr_task, NULL, 1024 * 4, 1);
    rtos_task_create(NULL, "station",  station_main_task, NULL, 1024 * 4, 2);
}
