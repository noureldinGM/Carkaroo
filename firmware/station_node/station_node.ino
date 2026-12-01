/**
 * @file station_node.ino
 * @brief Carkroo Station Load-Cell Node Firmware (S1..S4 on Ai-Thinker + HX711)
 *
 * Interactive USB Serial Calibration Commands (115200 baud, docs/calibration.md):
 *   t  - Tare empty bin (averages 20 HX711 readings -> sets tare_raw)
 *   c  - Print 20-sample raw HX711 average for known weight calibration table
 *   p  - Force immediate stock publish to MQTT
 *   ?  - Print current weight (g), counted units, and MQTT status
 */

#include "config.h"
#include "station_mqtt.h"

static StationNode g_station;

void setup() {
    Serial.begin(115200);
    delay(300);
    hal_log("\r\n============================================\r\n");
    hal_log(" Carkroo Station Load-Cell Node - %s\r\n", STATION_ID);
    hal_log(" Broker: %s:%u\r\n", MQTT_BROKER_IP, MQTT_BROKER_PORT);
    hal_log("============================================\r\n");

    station_init(&g_station);
    hal_wifi_start_bg(WIFI_SSID, WIFI_PASSWORD);
}

void loop() {
    station_tick(&g_station);

    if (Serial.available()) {
        char ch = (char)Serial.read();
        if (ch == 't' || ch == 'T') {
            int32_t avg = 0;
            if (hx711_read_avg20(&g_station.bins[0], &avg)) {
                g_station.bins[0].tare_raw = avg;
                hal_log("[CAL] Bin 0 (%s) TARE_RAW = %ld (copy into config.h!)\r\n",
                        g_station.bins[0].material, (long)avg);
            } else {
                hal_log("[CAL] HX711 not ready on DOUT pin!\r\n");
            }
        } else if (ch == 'c' || ch == 'C') {
            int32_t avg = 0;
            if (hx711_read_avg20(&g_station.bins[0], &avg)) {
                hal_log("[CAL] Bin 0 20-sample raw_avg = %ld (delta from tare = %ld)\r\n",
                        (long)avg, (long)(avg - g_station.bins[0].tare_raw));
            } else {
                hal_log("[CAL] HX711 not ready on DOUT pin!\r\n");
            }
        } else if (ch == 'p' || ch == 'P') {
            station_publish_all_bins(&g_station, hal_millis());
        } else if (ch != '\r' && ch != '\n') {
            Hx711Bin *b = &g_station.bins[0];
            int w10 = (int)(b->weight_g * 10.0f + 0.5f);
            hal_log("[STATION %s] MQTT=%s | %s: raw=%ld weight=%d.%d g -> stock=%ld units\r\n"
                    "Commands: [t]are-20  [c]al-raw-20  [p]ublish-now\r\n",
                    g_station.station_id,
                    (g_station.state == MQTT_LINK_READY) ? "READY" : "CONNECTING",
                    b->material, (long)b->last_raw, w10 / 10, (w10 < 0 ? -w10 : w10) % 10,
                    (long)b->stock_units);
        }
    }
    delay(5);
}
