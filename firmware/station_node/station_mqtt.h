#pragma once
/**
 * @file station_mqtt.h
 * @brief Lightweight MQTT 3.1.1 Client for Station Load-Cell Nodes (S1..S4)
 *
 * Matches docs/protocol.md & agv_brain/broker.py ACLs:
 *  - Logs in with Username = STATION_ID ("S3"), Password = MQTT_DEVICE_KEY
 *  - Publishes `factory/station/<id>/stock` (QoS 0, retained = false) every 5 s:
 *      {"material":"B","stock":2,"weight_g":30.0,"ts":125.4}
 *  - Subscribes to `factory/car/+/event` (QoS 1) to detect car deliveries:
 *      {"type":"done","task_id":7,"leg":1,"node":"S3","action":"LOWER","material":"B"}
 *    Deduplicates QoS 1 `task_id`s and triggers an immediate post-settle stock publish!
 */

#include "config.h"
#include "hx711_scale.h"
#include "../agv_car/mqtt_protocol.h"

typedef struct {
    HalTcpSocket  sock;
    MqttLinkState state;
    char          broker_ip[40];
    uint16_t      broker_port;
    char          station_id[16];
    char          client_id[24];
    char          device_key[48];
    char          topic_stock[64];
    char          topic_car_event[48];

    uint8_t       rx_buf[768];
    size_t        rx_len;
    uint8_t       tx_buf[512];

    uint32_t      state_enter_ms;
    uint32_t      last_reconnect_ms;
    uint32_t      last_tx_ms;
    uint32_t      last_rx_ms;
    uint32_t      last_pub_ms;
    bool          ping_outstanding;
    bool          just_connected;

    // Post-delivery settle trigger (deduplicated across last 8 QoS 1 task_ids)
    int32_t       seen_task_ids[8];
    uint8_t       seen_idx;
    bool          delivery_pending;
    uint32_t      delivery_pub_at_ms;

    Hx711Bin      bins[2];
    uint8_t       num_bins;
} StationNode;

static inline bool station_send_all(StationNode *s, const uint8_t *buf, size_t len) {
    size_t off = 0;
    uint32_t t0 = hal_millis();
    while (off < len) {
        int n = hal_tcp_write(&s->sock, buf + off, len - off);
        if (n < 0) return false;
        if (n == 0) {
            if ((uint32_t)(hal_millis() - t0) > 150U) return false;
            continue;
        }
        off += (size_t)n;
    }
    s->last_tx_ms = hal_millis();
    return true;
}

static inline void station_drop_link(StationNode *s, uint32_t now_ms) {
    hal_tcp_close(&s->sock);
    s->state = MQTT_LINK_DISCONNECTED;
    s->rx_len = 0;
    s->ping_outstanding = false;
    s->last_reconnect_ms = now_ms;
}

static inline void station_init(StationNode *s) {
    memset(s, 0, sizeof(*s));
    hal_tcp_init(&s->sock);
    for (int i = 0; i < 8; ++i) s->seen_task_ids[i] = -1;

    strncpy(s->broker_ip,  MQTT_BROKER_IP,  sizeof(s->broker_ip) - 1);
    s->broker_port = MQTT_BROKER_PORT;
    strncpy(s->station_id, STATION_ID,      sizeof(s->station_id) - 1);
    strncpy(s->client_id,  MQTT_CLIENT_ID,  sizeof(s->client_id) - 1);
    strncpy(s->device_key, MQTT_DEVICE_KEY, sizeof(s->device_key) - 1);

    snprintf(s->topic_stock,     sizeof(s->topic_stock),     "factory/station/%s/stock", s->station_id);
    snprintf(s->topic_car_event, sizeof(s->topic_car_event), "factory/car/+/event");

    s->num_bins = (NUM_STATION_BINS >= 2) ? 2U : 1U;
    hx711_bin_init(&s->bins[0], BIN0_MATERIAL, PIN_HX711_0_DOUT, PIN_HX711_0_SCK,
                   BIN0_TARE_RAW, BIN0_SCALE_PER_G, BIN0_UNIT_WEIGHT_G);
    if (s->num_bins == 2U) {
        hx711_bin_init(&s->bins[1], BIN1_MATERIAL, PIN_HX711_1_DOUT, PIN_HX711_1_SCK,
                       BIN1_TARE_RAW, BIN1_SCALE_PER_G, BIN1_UNIT_WEIGHT_G);
    }
}

static inline bool station_publish_bin(StationNode *s, const Hx711Bin *b, uint32_t now_ms) {
    if (s->state != MQTT_LINK_READY) return false;

    int w10  = (int)(b->weight_g * 10.0f + (b->weight_g >= 0.0f ? 0.5f : -0.5f));
    uint32_t ts10 = now_ms / 100U;
    char json[140];
    snprintf(json, sizeof(json),
             "{\"material\":\"%s\",\"stock\":%ld,\"weight_g\":%d.%d,\"ts\":%lu.%lu}",
             b->material,
             (long)b->stock_units,
             w10 / 10, (w10 < 0 ? -w10 : w10) % 10,
             (unsigned long)(ts10 / 10U), (unsigned long)(ts10 % 10U));

    size_t tlen = strlen(s->topic_stock);
    size_t plen = strlen(json);
    size_t rem_len = 2U + tlen + plen;

    s->tx_buf[0] = 0x30U; // PUBLISH, QoS 0, Retain = 0
    size_t pos = 1U + mqtt_encode_rem_len(s->tx_buf + 1, rem_len);
    pos += mqtt_put_str(s->tx_buf + pos, s->topic_stock);
    memcpy(s->tx_buf + pos, json, plen);

    if (!station_send_all(s, s->tx_buf, pos + plen)) {
        station_drop_link(s, now_ms);
        return false;
    }
    hal_log("[STATION %s] Published %s\r\n", s->station_id, json);
    return true;
}

static inline void station_publish_all_bins(StationNode *s, uint32_t now_ms) {
    for (uint8_t i = 0; i < s->num_bins; ++i) {
        station_publish_bin(s, &s->bins[i], now_ms);
    }
    s->last_pub_ms = now_ms;
}

static inline void station_handle_car_event(StationNode *s, const char *json, size_t len, uint32_t now_ms) {
    const char *end = json + len;
    char type_s[16], act_s[16], node_s[16];
    if (!json_read_str(json, end, "type", type_s, sizeof(type_s))) return;
    if (strcmp(type_s, "done") != 0) return;
    if (!json_read_str(json, end, "action", act_s, sizeof(act_s))) return;
    if (strcmp(act_s, "LOWER") != 0) return;
    if (!json_read_str(json, end, "node", node_s, sizeof(node_s))) return;
    if (strcmp(node_s, s->station_id) != 0) return;

    int32_t tid = -1;
    json_read_int(json, end, "task_id", &tid);
    if (tid >= 0) {
        for (int i = 0; i < 8; ++i) {
            if (s->seen_task_ids[i] == tid) return; // Duplicate QoS 1 delivery
        }
        s->seen_task_ids[s->seen_idx] = tid;
        s->seen_idx = (uint8_t)((s->seen_idx + 1U) % 8U);
    }

    s->delivery_pending = true;
    s->delivery_pub_at_ms = now_ms + DELIVERY_SETTLE_MS;
    hal_log("[STATION %s] Delivery detected (task %ld) -> re-weighing in %u ms\r\n",
            s->station_id, (long)tid, DELIVERY_SETTLE_MS);
}

static inline void station_process_rx(StationNode *s, uint32_t now_ms) {
    while (s->rx_len >= 2U) {
        size_t mult = 1U, rem_len = 0U, idx = 1U;
        bool ok = false;
        while (idx < s->rx_len && idx <= 4U) {
            uint8_t b = s->rx_buf[idx++];
            rem_len += (size_t)(b & 0x7FU) * mult;
            mult *= 128U;
            if ((b & 0x80U) == 0) { ok = true; break; }
        }
        if (!ok) { if (idx > 4U) station_drop_link(s, now_ms); return; }
        size_t total = idx + rem_len;
        if (total > sizeof(s->rx_buf)) { station_drop_link(s, now_ms); return; }
        if (s->rx_len < total) return;

        uint8_t hdr = s->rx_buf[0];
        uint8_t pkt_type = (uint8_t)((hdr >> 4) & 0x0FU);
        const uint8_t *body = s->rx_buf + idx;

        if (pkt_type == 2U && rem_len >= 2U) {
            if (body[1] == 0) {
                // Subscribe to factory/car/+/event (QoS 1)
                uint8_t sub_body[64];
                size_t n = 0;
                n += mqtt_put_u16(sub_body + n, 1U);
                n += mqtt_put_str(sub_body + n, s->topic_car_event);
                sub_body[n++] = 1U;
                s->tx_buf[0] = 0x82U;
                size_t h = 1U + mqtt_encode_rem_len(s->tx_buf + 1, n);
                memcpy(s->tx_buf + h, sub_body, n);
                if (station_send_all(s, s->tx_buf, h + n)) {
                    s->state = MQTT_LINK_WAIT_SUBACK;
                    s->state_enter_ms = now_ms;
                } else {
                    station_drop_link(s, now_ms);
                    return;
                }
            } else {
                hal_log("[STATION %s] Broker refused login (rc=%u)! Check key on Setup -> Devices.\r\n",
                        s->station_id, body[1]);
                station_drop_link(s, now_ms);
                return;
            }
        } else if (pkt_type == 9U && rem_len >= 3U) {
            s->state = MQTT_LINK_READY;
            s->just_connected = true;
            hal_log("[STATION %s] Connected to broker %s:%u!\r\n",
                    s->station_id, s->broker_ip, s->broker_port);
        } else if (pkt_type == 13U) {
            s->ping_outstanding = false;
        } else if (pkt_type == 3U && rem_len >= 2U) {
            uint8_t qos = (uint8_t)((hdr >> 1) & 0x03U);
            uint16_t tlen = (uint16_t)(((uint16_t)body[0] << 8) | body[1]);
            size_t pos = 2U + (size_t)tlen;
            if (pos <= rem_len) {
                if (qos == 1U) {
                    if (pos + 2U > rem_len) { station_drop_link(s, now_ms); return; }
                    uint16_t pid = (uint16_t)(((uint16_t)body[pos] << 8) | body[pos + 1]);
                    pos += 2U;
                    uint8_t ack[4] = {0x40U, 0x02U, (uint8_t)(pid >> 8), (uint8_t)(pid & 0xFFU)};
                    if (!station_send_all(s, ack, 4U)) { station_drop_link(s, now_ms); return; }
                }
                station_handle_car_event(s, (const char *)(body + pos), rem_len - pos, now_ms);
                if (s->state == MQTT_LINK_DISCONNECTED || s->rx_len < total) {
                    return;
                }
            }
        }

        if (s->rx_len > total) memmove(s->rx_buf, s->rx_buf + total, s->rx_len - total);
        s->rx_len -= total;
        s->last_rx_ms = now_ms;
    }
}

static inline void station_tick(StationNode *s) {
    uint32_t now_ms = hal_millis();

    // 1. Poll HX711 load cells non-blockingly
    for (uint8_t i = 0; i < s->num_bins; ++i) {
        hx711_poll(&s->bins[i]);
    }

    // 2. Service Wi-Fi & MQTT link
    if (!hal_wifi_is_connected()) {
        if (s->state != MQTT_LINK_DISCONNECTED) station_drop_link(s, now_ms);
        return;
    }

    if (s->state == MQTT_LINK_DISCONNECTED) {
        if (s->last_reconnect_ms == 0 ||
            (uint32_t)(now_ms - s->last_reconnect_ms) >= MQTT_RECONNECT_MS) {
            s->last_reconnect_ms = now_ms ? now_ms : 1U;
            s->state = MQTT_LINK_TCP_CONNECTING;
            s->state_enter_ms = now_ms;
        }
        return;
    }

    if (s->state == MQTT_LINK_TCP_CONNECTING) {
        int rc = hal_tcp_connect_step(&s->sock, s->broker_ip, s->broker_port);
        if (rc == 1) {
            uint8_t body[256];
            size_t n = 0;
            n += mqtt_put_str(body + n, "MQTT");
            body[n++] = 4;     // MQTT 3.1.1
            body[n++] = 0xC2U; // User | Pass | CleanSession
            n += mqtt_put_u16(body + n, MQTT_KEEPALIVE_SEC);
            n += mqtt_put_str(body + n, s->client_id);
            n += mqtt_put_str(body + n, s->station_id);
            n += mqtt_put_str(body + n, s->device_key);

            s->tx_buf[0] = 0x10U;
            size_t h = 1U + mqtt_encode_rem_len(s->tx_buf + 1, n);
            memcpy(s->tx_buf + h, body, n);
            if (station_send_all(s, s->tx_buf, h + n)) {
                s->state = MQTT_LINK_WAIT_CONNACK;
                s->state_enter_ms = now_ms;
            } else {
                station_drop_link(s, now_ms);
            }
        } else if (rc < 0) {
            station_drop_link(s, now_ms);
        }
        return;
    }

    if (s->state == MQTT_LINK_WAIT_CONNACK || s->state == MQTT_LINK_WAIT_SUBACK) {
        if ((uint32_t)(now_ms - s->state_enter_ms) > 3000U) {
            station_drop_link(s, now_ms);
            return;
        }
    }

    if (hal_tcp_is_open(&s->sock) && s->rx_len < sizeof(s->rx_buf)) {
        int r = hal_tcp_read(&s->sock, s->rx_buf + s->rx_len, sizeof(s->rx_buf) - s->rx_len);
        if (r < 0) { station_drop_link(s, now_ms); return; }
        if (r > 0) {
            s->rx_len += (size_t)r;
            station_process_rx(s, now_ms);
        }
    }

    if (s->state != MQTT_LINK_READY) return;

    if (s->just_connected) {
        s->just_connected = false;
        station_publish_all_bins(s, now_ms);
    }

    // Immediate publish after car LOWER delivery settles on scale
    if (s->delivery_pending && (int32_t)(now_ms - s->delivery_pub_at_ms) >= 0) {
        s->delivery_pending = false;
        station_publish_all_bins(s, now_ms);
    }

    // Periodic 5-second stock reading
    if ((uint32_t)(now_ms - s->last_pub_ms) >= STOCK_PUBLISH_PERIOD_MS) {
        station_publish_all_bins(s, now_ms);
    }

    // Keepalive ping
    uint32_t ka_ms = MQTT_KEEPALIVE_SEC * 500U;
    if (!s->ping_outstanding &&
        (uint32_t)(now_ms - s->last_tx_ms) >= ka_ms &&
        (uint32_t)(now_ms - s->last_rx_ms) >= ka_ms) {
        const uint8_t ping[2] = {0xC0U, 0x00U};
        if (!station_send_all(s, ping, 2U)) { station_drop_link(s, now_ms); return; }
        s->ping_outstanding = true;
    }
}
