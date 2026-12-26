#pragma once
/**
 * @file mqtt_protocol.h
 * @brief Spec-Compliant MQTT 3.1.1 Client (QoS 0/1 + Retained LWT + Auth) & C JSON Parser
 *
 * Implements the exact Carkroo wire contract (docs/protocol.md):
 *  - Broker TCP 1883 login: ClientID = CAR_ID ("AGV-1"), Username = CAR_ID, Password = key
 *  - Last Will & Testament: topic "factory/car/AGV-1/status", retained = true,
 *                           payload {"state":"OFFLINE"}
 *  - Subscribe (QoS 1)    : "factory/car/AGV-1/cmd"
 *  - Status   (QoS 0, ret): "factory/car/AGV-1/status" every 1000 ms & immediately on connect
 *  - Events   (QoS 1)     : "factory/car/AGV-1/event" with Packet ID + PUBACK retry queue
 *  - Zero-malloc C JSON parser supporting `task` (2 legs), `reroute`, `resume`, `stop`, `charge`
 *    with 1536-byte buffers (unlike Arduino PubSubClient's 256B cap & QoS 0-only publish!).
 */

#include "hal_platform.h"
#include <stdlib.h>
#include <ctype.h>

#define MQTT_MAX_PACKET_BYTES    1536U
#define MQTT_EVENT_QUEUE_SIZE    10U
#define MQTT_QOS1_RETRY_MS       1500U
#define MAX_ROUTE_COMMANDS       24U
#define MAX_TASK_LEGS            2U

// =============================================================================
// Parsed Command Structures (AI -> Car on factory/car/AGV-1/cmd)
// =============================================================================
typedef enum {
    DRIVE_CMD_STRAIGHT = 0,
    DRIVE_CMD_LEFT     = 1,
    DRIVE_CMD_RIGHT    = 2,
    DRIVE_CMD_UTURN    = 3,
    DRIVE_CMD_STOP     = 4
} DriveTurnCmd;

typedef enum {
    LEG_ACTION_NONE   = 0,
    LEG_ACTION_LIFT   = 1,
    LEG_ACTION_LOWER  = 2,
    LEG_ACTION_CHARGE = 3
} LegActionType;

typedef struct {
    char          to_node[16];
    LegActionType action;
    uint8_t       num_commands;
    DriveTurnCmd  commands[MAX_ROUTE_COMMANDS];
} TaskLegSpec;

typedef enum {
    IN_MSG_NONE    = 0,
    IN_MSG_TASK    = 1,
    IN_MSG_REROUTE = 2,
    IN_MSG_RESUME  = 3,
    IN_MSG_STOP    = 4,
    IN_MSG_CHARGE  = 5,
    IN_MSG_CONFIG  = 6,
    IN_MSG_RECOVER = 7
} IncomingCmdType;

typedef struct {
    IncomingCmdType type;
    int32_t         task_id;
    int32_t         leg;            // Used by reroute & recover
    char            material[8];    // Used by task & recover ("A", "B", "C")
    uint8_t         num_legs;
    TaskLegSpec     legs[MAX_TASK_LEGS];

    // Used by IN_MSG_RECOVER (operator position & IR state recovery)
    bool            recover_idle;
    bool            has_black_level;
    int32_t         recover_black_level;
    char            recover_ir_state[16];

    // Used by IN_MSG_CONFIG (wireless provisioning from Carkroo dashboard)
    bool            has_wifi_ssid;
    bool            has_wifi_pass;
    bool            has_broker_ip;
    bool            has_device_key;
    char            cfg_wifi_ssid[64];
    char            cfg_wifi_pass[64];
    char            cfg_broker_ip[40];
    char            cfg_device_key[48];
} ParsedCarCommand;

static inline const char *drive_cmd_name(DriveTurnCmd c) {
    switch (c) {
    case DRIVE_CMD_STRAIGHT: return "STRAIGHT";
    case DRIVE_CMD_LEFT:     return "LEFT";
    case DRIVE_CMD_RIGHT:    return "RIGHT";
    case DRIVE_CMD_UTURN:    return "UTURN";
    case DRIVE_CMD_STOP:     return "STOP";
    default:                 return "?";
    }
}

static inline const char *leg_action_name(LegActionType a) {
    switch (a) {
    case LEG_ACTION_LIFT:   return "LIFT";
    case LEG_ACTION_LOWER:  return "LOWER";
    case LEG_ACTION_CHARGE: return "CHARGE";
    default:                return "NONE";
    }
}

// =============================================================================
// Lightweight Bounds-Checked C JSON Parser (Zero Dynamic Allocation)
// =============================================================================
static inline const char *json_skip_ws(const char *p, const char *end) {
    while (p < end && (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n')) p++;
    return p;
}

static inline const char *json_skip_value(const char *p, const char *end) {
    p = json_skip_ws(p, end);
    if (p >= end) return end;
    if (*p == '"') {
        p++;
        while (p < end && *p != '"') {
            if (*p == '\\' && (p + 1) < end) p += 2;
            else p++;
        }
        return (p < end) ? (p + 1) : end;
    }
    if (*p == '{' || *p == '[') {
        char open_c = *p;
        char close_c = (open_c == '{') ? '}' : ']';
        int depth = 1;
        p++;
        while (p < end && depth > 0) {
            if (*p == '"') {
                p = json_skip_value(p, end);
                continue;
            }
            if (*p == open_c) depth++;
            else if (*p == close_c) depth--;
            p++;
        }
        return p;
    }
    while (p < end && *p != ',' && *p != '}' && *p != ']' &&
           *p != ' ' && *p != '\t' && *p != '\r' && *p != '\n') {
        p++;
    }
    return p;
}

// Find a key at the top level of the JSON object [obj_start .. obj_end)
static inline const char *json_find_key_in_obj(
    const char *obj_start, const char *obj_end, const char *key)
{
    const char *p = json_skip_ws(obj_start, obj_end);
    if (p >= obj_end || *p != '{') return NULL;
    p++;
    size_t klen = strlen(key);

    while (p < obj_end) {
        p = json_skip_ws(p, obj_end);
        if (p >= obj_end || *p == '}') return NULL;
        if (*p == ',') { p++; continue; }
        if (*p != '"') return NULL;

        const char *kstart = p + 1;
        const char *kend = kstart;
        while (kend < obj_end && *kend != '"') {
            if (*kend == '\\' && (kend + 1) < obj_end) kend += 2;
            else kend++;
        }
        if (kend >= obj_end) return NULL;
        bool match = ((size_t)(kend - kstart) == klen) && (memcmp(kstart, key, klen) == 0);
        p = json_skip_ws(kend + 1, obj_end);
        if (p >= obj_end || *p != ':') return NULL;
        p = json_skip_ws(p + 1, obj_end);
        if (match) return p;
        p = json_skip_value(p, obj_end);
    }
    return NULL;
}

static inline bool json_read_str(
    const char *obj_start, const char *obj_end, const char *key, char *out, size_t out_sz)
{
    if (out_sz == 0) return false;
    out[0] = '\0';
    const char *v = json_find_key_in_obj(obj_start, obj_end, key);
    if (!v || v >= obj_end || *v != '"') return false;
    v++;
    size_t i = 0;
    while (v < obj_end && *v != '"') {
        if (*v == '\\' && (v + 1) < obj_end) v++;
        if (i + 1 < out_sz) out[i++] = *v;
        v++;
    }
    out[i] = '\0';
    return (v < obj_end && *v == '"');
}

static inline bool json_read_int(
    const char *obj_start, const char *obj_end, const char *key, int32_t *out)
{
    const char *v = json_find_key_in_obj(obj_start, obj_end, key);
    if (!v || v >= obj_end) return false;
    if (*v != '-' && !isdigit((unsigned char)*v)) return false;
    char tmp[24];
    size_t i = 0;
    while (v < obj_end && i + 1 < sizeof(tmp) && (*v == '-' || isdigit((unsigned char)*v))) {
        tmp[i++] = *v++;
    }
    tmp[i] = '\0';
    *out = (int32_t)strtol(tmp, NULL, 10);
    return i > 0;
}

static inline bool json_parse_cmd_token(const char *s, DriveTurnCmd *out) {
    if (strcmp(s, "STRAIGHT") == 0) { *out = DRIVE_CMD_STRAIGHT; return true; }
    if (strcmp(s, "LEFT") == 0)     { *out = DRIVE_CMD_LEFT;     return true; }
    if (strcmp(s, "RIGHT") == 0)    { *out = DRIVE_CMD_RIGHT;    return true; }
    if (strcmp(s, "UTURN") == 0)    { *out = DRIVE_CMD_UTURN;    return true; }
    if (strcmp(s, "STOP") == 0)     { *out = DRIVE_CMD_STOP;     return true; }
    return false;
}

static inline uint8_t json_read_commands_array(
    const char *arr_start, const char *arr_end, DriveTurnCmd *cmds, uint8_t max_cmds)
{
    const char *p = json_skip_ws(arr_start, arr_end);
    if (!p || p >= arr_end || *p != '[') return 0;
    p++;
    uint8_t count = 0;
    while (p < arr_end) {
        p = json_skip_ws(p, arr_end);
        if (p >= arr_end || *p == ']') break;
        if (*p == ',') { p++; continue; }
        if (*p != '"') return 0;
        p++;
        char tok[16];
        size_t i = 0;
        while (p < arr_end && *p != '"') {
            if (i + 1 < sizeof(tok)) tok[i++] = *p;
            p++;
        }
        tok[i] = '\0';
        if (p >= arr_end) return 0;
        p++; // skip closing quote

        DriveTurnCmd dc;
        if (!json_parse_cmd_token(tok, &dc)) return 0;
        if (count < max_cmds) {
            cmds[count++] = dc;
        }
    }
    return count;
}

static inline bool mqtt_parse_car_command(
    const char *json, size_t len, ParsedCarCommand *out)
{
    memset(out, 0, sizeof(*out));
    out->task_id = -1;
    out->leg = -1;
    const char *end = json + len;

    char type_str[16];
    if (!json_read_str(json, end, "type", type_str, sizeof(type_str))) {
        return false;
    }

    if (strcmp(type_str, "stop") == 0) {
        out->type = IN_MSG_STOP;
        return true;
    }

    if (strcmp(type_str, "recover") == 0) {
        json_read_str(json, end, "ir_state", out->recover_ir_state, sizeof(out->recover_ir_state));
        if (json_read_int(json, end, "black_level", &out->recover_black_level)) {
            if (out->recover_black_level == 0 || out->recover_black_level == 1) {
                out->has_black_level = true;
            }
        }
        char mode_str[16];
        if (json_read_str(json, end, "mode", mode_str, sizeof(mode_str)) &&
            strcmp(mode_str, "idle") == 0) {
            out->recover_idle = true;
            out->type = IN_MSG_RECOVER;
            return true;
        }
        if (!json_read_int(json, end, "task_id", &out->task_id)) return false;
        json_read_int(json, end, "leg", &out->leg);
        json_read_str(json, end, "material", out->material, sizeof(out->material));

        const char *legs_val = json_find_key_in_obj(json, end, "legs");
        if (legs_val && *legs_val == '[') {
            const char *legs_end = json_skip_value(legs_val, end);
            const char *p = legs_val + 1;
            uint8_t leg_idx = 0;
            while (p < legs_end && leg_idx < MAX_TASK_LEGS) {
                p = json_skip_ws(p, legs_end);
                if (p >= legs_end || *p == ']') break;
                if (*p == ',') { p++; continue; }
                if (*p != '{') return false;
                const char *leg_obj_end = json_skip_value(p, legs_end);
                TaskLegSpec *ls = &out->legs[leg_idx];
                json_read_str(p, leg_obj_end, "to", ls->to_node, sizeof(ls->to_node));
                char act_str[12];
                if (json_read_str(p, leg_obj_end, "action", act_str, sizeof(act_str))) {
                    if (strcmp(act_str, "LIFT") == 0)        ls->action = LEG_ACTION_LIFT;
                    else if (strcmp(act_str, "LOWER") == 0)  ls->action = LEG_ACTION_LOWER;
                    else if (strcmp(act_str, "CHARGE") == 0) ls->action = LEG_ACTION_CHARGE;
                    else                                     ls->action = LEG_ACTION_NONE;
                }
                const char *cval = json_find_key_in_obj(p, leg_obj_end, "commands");
                if (!cval) return false;
                const char *cend = json_skip_value(cval, leg_obj_end);
                ls->num_commands = json_read_commands_array(
                    cval, cend, ls->commands, MAX_ROUTE_COMMANDS);
                if (ls->num_commands == 0) return false;
                leg_idx++;
                p = leg_obj_end;
            }
            if (leg_idx == 0) return false;
            out->num_legs = leg_idx;
            out->type = IN_MSG_RECOVER;
            return true;
        }

        const char *cmds_val = json_find_key_in_obj(json, end, "commands");
        if (!cmds_val) return false;
        const char *cmds_end = json_skip_value(cmds_val, end);
        TaskLegSpec *ls = &out->legs[0];
        json_read_str(json, end, "to", ls->to_node, sizeof(ls->to_node));
        char act_str[12];
        if (json_read_str(json, end, "action", act_str, sizeof(act_str))) {
            if (strcmp(act_str, "LIFT") == 0)        ls->action = LEG_ACTION_LIFT;
            else if (strcmp(act_str, "LOWER") == 0)  ls->action = LEG_ACTION_LOWER;
            else if (strcmp(act_str, "CHARGE") == 0) ls->action = LEG_ACTION_CHARGE;
            else                                     ls->action = LEG_ACTION_NONE;
        }
        ls->num_commands = json_read_commands_array(
            cmds_val, cmds_end, ls->commands, MAX_ROUTE_COMMANDS);
        if (ls->num_commands == 0) return false;
        out->num_legs = 1;
        out->type = IN_MSG_RECOVER;
        return true;
    }

    if (strcmp(type_str, "config") == 0) {
        out->has_wifi_ssid  = json_read_str(json, end, "wifi_ssid",     out->cfg_wifi_ssid,  sizeof(out->cfg_wifi_ssid));
        out->has_wifi_pass  = json_read_str(json, end, "wifi_password", out->cfg_wifi_pass,  sizeof(out->cfg_wifi_pass));
        out->has_broker_ip  = json_read_str(json, end, "broker_ip",     out->cfg_broker_ip,  sizeof(out->cfg_broker_ip));
        out->has_device_key = json_read_str(json, end, "device_key",    out->cfg_device_key, sizeof(out->cfg_device_key));
        if (!out->has_wifi_ssid && !out->has_wifi_pass && !out->has_broker_ip && !out->has_device_key) {
            return false;
        }
        out->type = IN_MSG_CONFIG;
        return true;
    }

    if (strcmp(type_str, "resume") == 0) {
        if (!json_read_int(json, end, "task_id", &out->task_id)) return false;
        out->type = IN_MSG_RESUME;
        return true;
    }

    if (strcmp(type_str, "reroute") == 0) {
        if (!json_read_int(json, end, "task_id", &out->task_id)) return false;
        json_read_int(json, end, "leg", &out->leg);
        const char *cmds_val = json_find_key_in_obj(json, end, "commands");
        if (!cmds_val) return false;
        const char *cmds_end = json_skip_value(cmds_val, end);
        out->legs[0].num_commands = json_read_commands_array(
            cmds_val, cmds_end, out->legs[0].commands, MAX_ROUTE_COMMANDS);
        if (out->legs[0].num_commands == 0) return false;
        out->num_legs = 1;
        out->type = IN_MSG_REROUTE;
        return true;
    }

    if (strcmp(type_str, "charge") == 0) {
        if (!json_read_int(json, end, "task_id", &out->task_id)) return false;
        json_read_str(json, end, "to", out->legs[0].to_node, sizeof(out->legs[0].to_node));
        out->legs[0].action = LEG_ACTION_CHARGE;
        const char *cmds_val = json_find_key_in_obj(json, end, "commands");
        if (!cmds_val) return false;
        const char *cmds_end = json_skip_value(cmds_val, end);
        out->legs[0].num_commands = json_read_commands_array(
            cmds_val, cmds_end, out->legs[0].commands, MAX_ROUTE_COMMANDS);
        if (out->legs[0].num_commands == 0) return false;
        out->num_legs = 1;
        out->type = IN_MSG_CHARGE;
        return true;
    }

    if (strcmp(type_str, "task") == 0) {
        if (!json_read_int(json, end, "task_id", &out->task_id)) return false;
        json_read_str(json, end, "material", out->material, sizeof(out->material));
        const char *legs_val = json_find_key_in_obj(json, end, "legs");
        if (!legs_val || *legs_val != '[') return false;
        const char *legs_end = json_skip_value(legs_val, end);

        const char *p = legs_val + 1;
        uint8_t leg_idx = 0;
        while (p < legs_end && leg_idx < MAX_TASK_LEGS) {
            p = json_skip_ws(p, legs_end);
            if (p >= legs_end || *p == ']') break;
            if (*p == ',') { p++; continue; }
            if (*p != '{') return false;
            const char *leg_obj_end = json_skip_value(p, legs_end);

            TaskLegSpec *ls = &out->legs[leg_idx];
            json_read_str(p, leg_obj_end, "to", ls->to_node, sizeof(ls->to_node));

            char act_str[12];
            if (json_read_str(p, leg_obj_end, "action", act_str, sizeof(act_str))) {
                if (strcmp(act_str, "LIFT") == 0)       ls->action = LEG_ACTION_LIFT;
                else if (strcmp(act_str, "LOWER") == 0) ls->action = LEG_ACTION_LOWER;
                else                                    ls->action = LEG_ACTION_NONE;
            }

            const char *cval = json_find_key_in_obj(p, leg_obj_end, "commands");
            if (!cval) return false;
            const char *cend = json_skip_value(cval, leg_obj_end);
            ls->num_commands = json_read_commands_array(
                cval, cend, ls->commands, MAX_ROUTE_COMMANDS);
            if (ls->num_commands == 0) return false;

            leg_idx++;
            p = leg_obj_end;
        }
        if (leg_idx == 0) return false;
        out->num_legs = leg_idx;
        out->type = IN_MSG_TASK;
        return true;
    }

    return false;
}

// =============================================================================
// Non-Blocking MQTT 3.1.1 Client with QoS 1 Event Queue & Retained Status
// =============================================================================
typedef enum {
    MQTT_LINK_DISCONNECTED = 0,
    MQTT_LINK_TCP_CONNECTING,
    MQTT_LINK_WAIT_CONNACK,
    MQTT_LINK_WAIT_SUBACK,
    MQTT_LINK_READY
} MqttLinkState;

typedef struct {
    bool     used;
    bool     sent_once;
    uint16_t packet_id;
    uint32_t last_send_ms;
    char     payload[220];
} MqttQueuedEvent;

typedef void (*MqttCmdCallback)(const ParsedCarCommand *cmd, void *user_ctx);

typedef struct {
    HalTcpSocket    sock;
    MqttLinkState   state;
    char            broker_ip[40];
    uint16_t        broker_port;
    char            car_id[24];
    char            device_key[48];

    char            topic_status[64];
    char            topic_event[64];
    char            topic_cmd[64];

    uint8_t         rx_buf[MQTT_MAX_PACKET_BYTES];
    size_t          rx_len;
    uint8_t         tx_buf[MQTT_MAX_PACKET_BYTES];

    uint16_t        next_pkt_id;
    uint16_t        sub_pkt_id;
    uint32_t        state_enter_ms;
    uint32_t        last_reconnect_ms;
    uint32_t        last_tx_ms;
    uint32_t        last_rx_ms;
    bool            ping_outstanding;
    bool            just_connected;

    MqttQueuedEvent event_queue[MQTT_EVENT_QUEUE_SIZE];
    uint8_t         ev_head;
    uint8_t         ev_tail;

    MqttCmdCallback on_cmd;
    void           *user_ctx;
} MqttAgvClient;

static inline uint16_t mqtt_alloc_pkt_id(MqttAgvClient *c) {
    c->next_pkt_id++;
    if (c->next_pkt_id == 0) c->next_pkt_id = 1;
    return c->next_pkt_id;
}

static inline size_t mqtt_put_u16(uint8_t *dst, uint16_t v) {
    dst[0] = (uint8_t)((v >> 8) & 0xFFU);
    dst[1] = (uint8_t)(v & 0xFFU);
    return 2;
}

static inline size_t mqtt_put_str(uint8_t *dst, const char *s) {
    uint16_t len = (uint16_t)strlen(s);
    mqtt_put_u16(dst, len);
    memcpy(dst + 2, s, len);
    return (size_t)len + 2U;
}

static inline size_t mqtt_encode_rem_len(uint8_t *dst, size_t rem_len) {
    size_t idx = 0;
    do {
        uint8_t enc = (uint8_t)(rem_len % 128U);
        rem_len /= 128U;
        if (rem_len > 0) enc |= 0x80U;
        dst[idx++] = enc;
    } while (rem_len > 0);
    return idx;
}

static inline bool mqtt_send_all(MqttAgvClient *c, const uint8_t *buf, size_t len) {
    size_t off = 0;
    uint32_t start_ms = hal_millis();
    while (off < len) {
        int n = hal_tcp_write(&c->sock, buf + off, len - off);
        if (n < 0) return false;
        if (n == 0) {
            if ((uint32_t)(hal_millis() - start_ms) > 150U) return false;
            continue;
        }
        off += (size_t)n;
    }
    c->last_tx_ms = hal_millis();
    return true;
}

static inline void mqtt_client_init(
    MqttAgvClient *c, MqttCmdCallback cb, void *user_ctx)
{
    memset(c, 0, sizeof(*c));
    hal_tcp_init(&c->sock);
    c->state = MQTT_LINK_DISCONNECTED;
    strncpy(c->broker_ip,  MQTT_BROKER_IP,  sizeof(c->broker_ip) - 1);
    c->broker_port = MQTT_BROKER_PORT;
    strncpy(c->car_id,     CAR_ID,          sizeof(c->car_id) - 1);
    strncpy(c->device_key, MQTT_DEVICE_KEY, sizeof(c->device_key) - 1);

    snprintf(c->topic_status, sizeof(c->topic_status), "factory/car/%s/status", c->car_id);
    snprintf(c->topic_event,  sizeof(c->topic_event),  "factory/car/%s/event",  c->car_id);
    snprintf(c->topic_cmd,    sizeof(c->topic_cmd),    "factory/car/%s/cmd",    c->car_id);

    c->next_pkt_id = 1;
    c->on_cmd = cb;
    c->user_ctx = user_ctx;
}

static inline void mqtt_client_set_broker(
    MqttAgvClient *c, const char *ip, uint16_t port, const char *key)
{
    if (ip && ip[0]) strncpy(c->broker_ip, ip, sizeof(c->broker_ip) - 1);
    if (port > 0)    c->broker_port = port;
    if (key && key[0]) strncpy(c->device_key, key, sizeof(c->device_key) - 1);
    hal_tcp_close(&c->sock);
    c->state = MQTT_LINK_DISCONNECTED;
}

static inline bool mqtt_client_is_ready(const MqttAgvClient *c) {
    return c->state == MQTT_LINK_READY;
}

static inline void mqtt_drop_link(MqttAgvClient *c, uint32_t now_ms) {
    hal_tcp_close(&c->sock);
    c->state = MQTT_LINK_DISCONNECTED;
    c->rx_len = 0;
    c->ping_outstanding = false;
    c->last_reconnect_ms = now_ms;
    // Mark in-flight QoS 1 events for immediate re-send once reconnected
    for (uint8_t i = 0; i < MQTT_EVENT_QUEUE_SIZE; ++i) {
        if (c->event_queue[i].used) {
            c->event_queue[i].last_send_ms = 0;
        }
    }
}

static inline bool mqtt_send_connect_pkt(MqttAgvClient *c) {
    const char *will_payload = "{\"state\":\"OFFLINE\"}";
    uint8_t body[384];
    size_t n = 0;

    // Variable header: "MQTT" (4), level=4 (v3.1.1), flags, keepalive
    n += mqtt_put_str(body + n, "MQTT");
    body[n++] = 4; // MQTT 3.1.1
    // Flags: User(0x80) | Pass(0x40) | WillRetain(0x20) | WillFlag(0x04) | CleanSession(0x02)
    body[n++] = 0xE6U;
    n += mqtt_put_u16(body + n, MQTT_KEEPALIVE_SEC);

    // Payload: ClientID, WillTopic, WillMsg, Username, Password
    n += mqtt_put_str(body + n, c->car_id);
    n += mqtt_put_str(body + n, c->topic_status);
    n += mqtt_put_str(body + n, will_payload);
    n += mqtt_put_str(body + n, c->car_id);
    n += mqtt_put_str(body + n, c->device_key);

    c->tx_buf[0] = 0x10U; // CONNECT
    size_t hlen = 1U + mqtt_encode_rem_len(c->tx_buf + 1, n);
    memcpy(c->tx_buf + hlen, body, n);
    return mqtt_send_all(c, c->tx_buf, hlen + n);
}

static inline bool mqtt_send_subscribe_cmd(MqttAgvClient *c) {
    uint8_t body[96];
    size_t n = 0;
    c->sub_pkt_id = mqtt_alloc_pkt_id(c);
    n += mqtt_put_u16(body + n, c->sub_pkt_id);
    n += mqtt_put_str(body + n, c->topic_cmd);
    body[n++] = 1U; // Requested QoS = 1

    c->tx_buf[0] = 0x82U; // SUBSCRIBE (QoS 1 required in fixed header)
    size_t hlen = 1U + mqtt_encode_rem_len(c->tx_buf + 1, n);
    memcpy(c->tx_buf + hlen, body, n);
    return mqtt_send_all(c, c->tx_buf, hlen + n);
}

// Publish QoS 0 retained car status on factory/car/AGV-1/status
static inline bool mqtt_publish_status(MqttAgvClient *c, const char *json_payload) {
    if (c->state != MQTT_LINK_READY) return false;
    size_t tlen = strlen(c->topic_status);
    size_t plen = strlen(json_payload);
    size_t rem_len = 2U + tlen + plen;
    if (rem_len + 5U > sizeof(c->tx_buf)) return false;

    c->tx_buf[0] = 0x31U; // PUBLISH, QoS 0, Retain = 1
    size_t pos = 1U + mqtt_encode_rem_len(c->tx_buf + 1, rem_len);
    pos += mqtt_put_str(c->tx_buf + pos, c->topic_status);
    memcpy(c->tx_buf + pos, json_payload, plen);
    if (!mqtt_send_all(c, c->tx_buf, pos + plen)) {
        mqtt_drop_link(c, hal_millis());
        return false;
    }
    return true;
}

// Enqueue a QoS 1 event on factory/car/AGV-1/event (reliable delivery with PUBACK)
static inline bool mqtt_enqueue_event_qos1(MqttAgvClient *c, const char *json_payload) {
    uint8_t next_tail = (uint8_t)((c->ev_tail + 1U) % MQTT_EVENT_QUEUE_SIZE);
    if (c->event_queue[c->ev_tail].used) {
        // Queue full: drop oldest only as last resort
        c->ev_head = (uint8_t)((c->ev_head + 1U) % MQTT_EVENT_QUEUE_SIZE);
    }
    MqttQueuedEvent *slot = &c->event_queue[c->ev_tail];
    slot->used = true;
    slot->sent_once = false;
    slot->packet_id = mqtt_alloc_pkt_id(c);
    slot->last_send_ms = 0;
    strncpy(slot->payload, json_payload, sizeof(slot->payload) - 1);
    slot->payload[sizeof(slot->payload) - 1] = '\0';
    c->ev_tail = next_tail;
    return true;
}

static inline void mqtt_flush_event_queue(MqttAgvClient *c, uint32_t now_ms) {
    if (c->state != MQTT_LINK_READY) return;
    MqttQueuedEvent *front = &c->event_queue[c->ev_head];
    if (!front->used) return;

    if (front->last_send_ms != 0 &&
        (uint32_t)(now_ms - front->last_send_ms) < MQTT_QOS1_RETRY_MS) {
        return;
    }

    size_t tlen = strlen(c->topic_event);
    size_t plen = strlen(front->payload);
    size_t rem_len = 2U + tlen + 2U + plen;
    if (rem_len + 5U > sizeof(c->tx_buf)) {
        front->used = false;
        c->ev_head = (uint8_t)((c->ev_head + 1U) % MQTT_EVENT_QUEUE_SIZE);
        return;
    }

    uint8_t dup_flag = front->sent_once ? 0x08U : 0x00U;
    c->tx_buf[0] = (uint8_t)(0x32U | dup_flag); // PUBLISH, QoS 1, Retain = 0
    size_t pos = 1U + mqtt_encode_rem_len(c->tx_buf + 1, rem_len);
    pos += mqtt_put_str(c->tx_buf + pos, c->topic_event);
    pos += mqtt_put_u16(c->tx_buf + pos, front->packet_id);
    memcpy(c->tx_buf + pos, front->payload, plen);

    if (!mqtt_send_all(c, c->tx_buf, pos + plen)) {
        mqtt_drop_link(c, now_ms);
        return;
    }
    front->sent_once = true;
    front->last_send_ms = now_ms ? now_ms : 1U;
}

static inline void mqtt_ack_puback(MqttAgvClient *c, uint16_t pkt_id) {
    MqttQueuedEvent *front = &c->event_queue[c->ev_head];
    if (front->used && front->packet_id == pkt_id) {
        front->used = false;
        c->ev_head = (uint8_t)((c->ev_head + 1U) % MQTT_EVENT_QUEUE_SIZE);
    } else {
        for (uint8_t i = 0; i < MQTT_EVENT_QUEUE_SIZE; ++i) {
            if (c->event_queue[i].used && c->event_queue[i].packet_id == pkt_id) {
                c->event_queue[i].used = false;
                break;
            }
        }
    }
}

static inline void mqtt_process_rx_packets(MqttAgvClient *c, uint32_t now_ms) {
    while (c->rx_len >= 2U) {
        size_t mult = 1U;
        size_t rem_len = 0U;
        size_t idx = 1U;
        bool complete_varint = false;

        while (idx < c->rx_len && idx <= 4U) {
            uint8_t b = c->rx_buf[idx++];
            rem_len += (size_t)(b & 0x7FU) * mult;
            mult *= 128U;
            if ((b & 0x80U) == 0) {
                complete_varint = true;
                break;
            }
        }
        if (!complete_varint) {
            if (idx > 4U) { mqtt_drop_link(c, now_ms); }
            return;
        }

        size_t total_pkt_len = idx + rem_len;
        if (total_pkt_len > sizeof(c->rx_buf)) {
            hal_log("[MQTT] Oversize packet (%u B), resetting link\r\n", (unsigned)total_pkt_len);
            mqtt_drop_link(c, now_ms);
            return;
        }
        if (c->rx_len < total_pkt_len) {
            return; // Wait for remaining TCP bytes
        }

        uint8_t hdr = c->rx_buf[0];
        uint8_t pkt_type = (uint8_t)((hdr >> 4) & 0x0FU);
        const uint8_t *body = c->rx_buf + idx;

        if (pkt_type == 2U && rem_len >= 2U) {
            // CONNACK
            uint8_t rc = body[1];
            if (rc == 0) {
                if (mqtt_send_subscribe_cmd(c)) {
                    c->state = MQTT_LINK_WAIT_SUBACK;
                    c->state_enter_ms = now_ms;
                } else {
                    mqtt_drop_link(c, now_ms);
                    return;
                }
            } else {
                hal_log("[MQTT] Broker refused login (rc=%u). Check AGV-1 key on Setup -> Devices!\r\n", rc);
                mqtt_drop_link(c, now_ms);
                return;
            }
        } else if (pkt_type == 9U && rem_len >= 3U) {
            // SUBACK
            uint8_t grant = body[2];
            if (grant == 0x80U) {
                hal_log("[MQTT] Broker ACL denied subscription to %s\r\n", c->topic_cmd);
                mqtt_drop_link(c, now_ms);
                return;
            }
            c->state = MQTT_LINK_READY;
            c->just_connected = true;
            c->last_rx_ms = now_ms;
            hal_log("[MQTT] Connected & subscribed as %s to %s:%u!\r\n",
                    c->car_id, c->broker_ip, c->broker_port);
        } else if (pkt_type == 4U && rem_len >= 2U) {
            // PUBACK for our outgoing QoS 1 event
            uint16_t pid = (uint16_t)(((uint16_t)body[0] << 8) | body[1]);
            mqtt_ack_puback(c, pid);
        } else if (pkt_type == 13U) {
            // PINGRESP
            c->ping_outstanding = false;
        } else if (pkt_type == 3U && rem_len >= 2U) {
            // Incoming PUBLISH on factory/car/AGV-1/cmd
            uint8_t qos = (uint8_t)((hdr >> 1) & 0x03U);
            uint16_t tlen = (uint16_t)(((uint16_t)body[0] << 8) | body[1]);
            size_t pos = 2U + (size_t)tlen;
            if (pos <= rem_len) {
                if (qos == 1U) {
                    if (pos + 2U > rem_len) { mqtt_drop_link(c, now_ms); return; }
                    uint16_t in_pid = (uint16_t)(((uint16_t)body[pos] << 8) | body[pos + 1]);
                    pos += 2U;
                    // Immediately send PUBACK (0x40, 0x02, pid_hi, pid_lo)
                    uint8_t puback[4] = {0x40U, 0x02U, (uint8_t)(in_pid >> 8), (uint8_t)(in_pid & 0xFFU)};
                    if (!mqtt_send_all(c, puback, 4U)) {
                        mqtt_drop_link(c, now_ms);
                        return;
                    }
                }
                const char *json_ptr = (const char *)(body + pos);
                size_t json_len = rem_len - pos;
                ParsedCarCommand parsed;
                if (mqtt_parse_car_command(json_ptr, json_len, &parsed)) {
                    if (c->on_cmd) {
                        c->on_cmd(&parsed, c->user_ctx);
                        if (c->state == MQTT_LINK_DISCONNECTED || c->rx_len < total_pkt_len) {
                            return; // Callback dropped link & reset rx_len
                        }
                    }
                } else {
                    hal_log("[MQTT] Ignored malformed cmd JSON (%u B)\r\n", (unsigned)json_len);
                }
            }
        }

        // Shift remaining bytes in RX buffer
        if (c->rx_len > total_pkt_len) {
            memmove(c->rx_buf, c->rx_buf + total_pkt_len, c->rx_len - total_pkt_len);
        }
        c->rx_len -= total_pkt_len;
        c->last_rx_ms = now_ms;
    }
}

static inline void mqtt_client_tick(MqttAgvClient *c, uint32_t now_ms) {
    if (!hal_wifi_is_connected()) {
        if (c->state != MQTT_LINK_DISCONNECTED) {
            hal_log("[MQTT] Wi-Fi dropped; closing MQTT socket\r\n");
            mqtt_drop_link(c, now_ms);
        }
        return;
    }

    switch (c->state) {
    case MQTT_LINK_DISCONNECTED:
        if (c->last_reconnect_ms == 0 ||
            (uint32_t)(now_ms - c->last_reconnect_ms) >= MQTT_RECONNECT_MS) {
            c->last_reconnect_ms = now_ms ? now_ms : 1U;
            c->state = MQTT_LINK_TCP_CONNECTING;
            c->state_enter_ms = now_ms;
        }
        return;

    case MQTT_LINK_TCP_CONNECTING: {
        int rc = hal_tcp_connect_step(&c->sock, c->broker_ip, c->broker_port);
        if (rc == 1) {
            c->rx_len = 0;
            if (mqtt_send_connect_pkt(c)) {
                c->state = MQTT_LINK_WAIT_CONNACK;
                c->state_enter_ms = now_ms;
                c->last_rx_ms = now_ms;
            } else {
                mqtt_drop_link(c, now_ms);
            }
        } else if (rc < 0) {
            mqtt_drop_link(c, now_ms);
        }
        return;
    }

    case MQTT_LINK_WAIT_CONNACK:
    case MQTT_LINK_WAIT_SUBACK:
        if ((uint32_t)(now_ms - c->state_enter_ms) > 3000U) {
            mqtt_drop_link(c, now_ms);
            return;
        }
        break;

    case MQTT_LINK_READY: {
        // Keepalive PINGREQ / PINGRESP check
        uint32_t ka_half_ms = (MQTT_KEEPALIVE_SEC * 500U);
        if (!c->ping_outstanding &&
            (uint32_t)(now_ms - c->last_tx_ms) >= ka_half_ms &&
            (uint32_t)(now_ms - c->last_rx_ms) >= ka_half_ms) {
            const uint8_t pingreq[2] = {0xC0U, 0x00U};
            if (!mqtt_send_all(c, pingreq, 2U)) {
                mqtt_drop_link(c, now_ms);
                return;
            }
            c->ping_outstanding = true;
        }
        if (c->ping_outstanding &&
            (uint32_t)(now_ms - c->last_rx_ms) > (MQTT_KEEPALIVE_SEC * 1200U)) {
            hal_log("[MQTT] Keepalive timeout; reconnecting\r\n");
            mqtt_drop_link(c, now_ms);
            return;
        }
        mqtt_flush_event_queue(c, now_ms);
        break;
    }
    }

    // Drain available TCP bytes non-blockingly
    if (hal_tcp_is_open(&c->sock) && c->rx_len < sizeof(c->rx_buf)) {
        int r = hal_tcp_read(&c->sock, c->rx_buf + c->rx_len, sizeof(c->rx_buf) - c->rx_len);
        if (r < 0) {
            hal_log("[MQTT] Broker closed connection\r\n");
            mqtt_drop_link(c, now_ms);
            return;
        }
        if (r > 0) {
            c->rx_len += (size_t)r;
            mqtt_process_rx_packets(c, now_ms);
            if (c->state == MQTT_LINK_READY) {
                mqtt_flush_event_queue(c, now_ms);
            }
        }
    }
}
