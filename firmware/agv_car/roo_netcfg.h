#pragma once
/**
 * @file roo_netcfg.h
 * @brief Persistent LittleFS KV Config + SoftAP Fallback ("Roo-Setup") + HTTP API + UDP Beacon
 *
 * Allows flashing Roo ONCE over USB, then changing Wi-Fi SSID, Wi-Fi password,
 * laptop/broker IP, and AGV-1 API key wirelessly from the Carkroo Roo Studio (/roo)
 * or directly at http://192.168.4.1 when in fallback SoftAP mode.
 *
 * Keeps 100% of Roo's driving / PID / servo / ultrasonic / MQTT logic untouched.
 */

#include "ameba_soc.h"
#include "os_wrapper.h"
#include "wifi_api.h"
#include "lwip_netconf.h"
#include "lwip/sockets.h"
#include "dhcp/dhcps.h"
#include "kv.h"

#include "config.h"
#include "agv_controller.h"

#define ROO_CFG_MAGIC           0x524F4F31U  /* "ROO1" */
#define ROO_CFG_VERSION         1U
#define ROO_CFG_KV_KEY          "roo_netcfg"

#define ROO_SETUP_AP_SSID       "Roo-Setup"
#define ROO_SETUP_AP_CHANNEL    6U
#define ROO_SETUP_HTTP_PORT     80U
#define ROO_DISCOVERY_UDP_PORT  41234U
#define ROO_FALLBACK_AP_MS      20000U       /* Start Roo-Setup AP if disconnected > 20s */
#define ROO_AP_AUTOSTOP_MS      12000U       /* Stop Roo-Setup AP after STA+MQTT healthy > 12s */

typedef struct {
    uint32_t magic;
    uint32_t version;
    char     wifi_ssid[64];
    char     wifi_pass[64];
    char     broker_ip[40];
    char     device_key[48];
    uint32_t checksum;
} RooFlashCfg;

typedef struct {
    RooFlashCfg   cfg;
    bool          kv_ready;
    volatile bool ap_active;
    volatile bool force_ap;
    volatile uint32_t last_http_save_ms;
} RooNetCfgState;

static RooNetCfgState g_roo_netcfg;

static inline uint32_t roo_cfg_fnv1a(const uint8_t *data, size_t len) {
    uint32_t h = 2166136261U;
    for (size_t i = 0; i < len; ++i) {
        h ^= data[i];
        h *= 16777619U;
    }
    return h;
}

static inline uint32_t roo_cfg_compute_crc(const RooFlashCfg *c) {
    return roo_cfg_fnv1a((const uint8_t *)c, offsetof(RooFlashCfg, checksum));
}

static inline void roo_cfg_load_defaults(RooFlashCfg *c) {
    memset(c, 0, sizeof(*c));
    c->magic   = ROO_CFG_MAGIC;
    c->version = ROO_CFG_VERSION;
    strncpy(c->wifi_ssid,  WIFI_SSID,       sizeof(c->wifi_ssid)  - 1);
    strncpy(c->wifi_pass,  WIFI_PASSWORD,   sizeof(c->wifi_pass)  - 1);
    strncpy(c->broker_ip,  MQTT_BROKER_IP,  sizeof(c->broker_ip)  - 1);
    strncpy(c->device_key, MQTT_DEVICE_KEY, sizeof(c->device_key) - 1);
    c->checksum = roo_cfg_compute_crc(c);
}

static inline bool roo_cfg_init_and_load(void) {
    memset(&g_roo_netcfg, 0, sizeof(g_roo_netcfg));
    roo_cfg_load_defaults(&g_roo_netcfg.cfg);

    if (vfs_kv_init() == 0) {
        g_roo_netcfg.kv_ready = true;
        RooFlashCfg tmp;
        memset(&tmp, 0, sizeof(tmp));
        int32_t got = rt_kv_get(ROO_CFG_KV_KEY, &tmp, (int32_t)sizeof(tmp));
        if (got == (int32_t)sizeof(tmp) &&
            tmp.magic == ROO_CFG_MAGIC &&
            tmp.version == ROO_CFG_VERSION &&
            tmp.checksum == roo_cfg_compute_crc(&tmp)) {
            tmp.wifi_ssid[sizeof(tmp.wifi_ssid) - 1]   = '\0';
            tmp.wifi_pass[sizeof(tmp.wifi_pass) - 1]   = '\0';
            tmp.broker_ip[sizeof(tmp.broker_ip) - 1]   = '\0';
            tmp.device_key[sizeof(tmp.device_key) - 1] = '\0';
            g_roo_netcfg.cfg = tmp;
            hal_log("[CFG] Loaded saved flash config: SSID=\"%s\" Broker=%s\r\n",
                    g_roo_netcfg.cfg.wifi_ssid, g_roo_netcfg.cfg.broker_ip);
            return true;
        }
        hal_log("[CFG] No saved flash config yet; using config.h defaults.\r\n");
    } else {
        hal_log("[CFG] LittleFS KV init failed; running with RAM defaults.\r\n");
    }
    return false;
}

static inline bool roo_cfg_save_flash(void) {
    g_roo_netcfg.cfg.magic    = ROO_CFG_MAGIC;
    g_roo_netcfg.cfg.version  = ROO_CFG_VERSION;
    g_roo_netcfg.cfg.checksum = roo_cfg_compute_crc(&g_roo_netcfg.cfg);
    if (!g_roo_netcfg.kv_ready) {
        if (vfs_kv_init() == 0) {
            g_roo_netcfg.kv_ready = true;
        } else {
            return false;
        }
    }
    int32_t res = rt_kv_set(ROO_CFG_KV_KEY, &g_roo_netcfg.cfg, (int32_t)sizeof(g_roo_netcfg.cfg));
    if (res == (int32_t)sizeof(g_roo_netcfg.cfg)) {
        hal_log("[CFG] Saved to flash (SSID=\"%s\", Broker=%s)\r\n",
                g_roo_netcfg.cfg.wifi_ssid, g_roo_netcfg.cfg.broker_ip);
        return true;
    }
    hal_log("[CFG] Flash save failed (rc=%ld)\r\n", (long)res);
    return false;
}

static inline void roo_cfg_reset_flash(void) {
    if (g_roo_netcfg.kv_ready) {
        rt_kv_delete(ROO_CFG_KV_KEY);
    }
    roo_cfg_load_defaults(&g_roo_netcfg.cfg);
    hal_log("[CFG] Cleared flash config; restored config.h defaults.\r\n");
}

/* =========================================================================
 * SoftAP Fallback ("Roo-Setup" at 192.168.4.1)
 * ========================================================================= */
static inline bool roo_softap_start(void) {
    if (g_roo_netcfg.ap_active) return true;

    struct rtw_softap_info ap;
    memset(&ap, 0, sizeof(ap));
    size_t slen = strlen(ROO_SETUP_AP_SSID);
    memcpy(ap.ssid.val, ROO_SETUP_AP_SSID, slen);
    ap.ssid.len      = (unsigned char)slen;
    ap.security_type = RTW_SECURITY_OPEN;
    ap.channel       = ROO_SETUP_AP_CHANNEL;

    dhcps_deinit(pnetif_ap);
    lwip_clear_ip(SOFTAP_WLAN_INDEX);
    wifi_stop_ap();

    int ret = wifi_start_ap(&ap);
    if (ret != RTK_SUCCESS) {
        hal_log("[AP] Failed to start \"%s\" (rc=%d)\r\n", ROO_SETUP_AP_SSID, ret);
        return false;
    }

    ap_ip[0] = 192; ap_ip[1] = 168; ap_ip[2] = 4; ap_ip[3] = 1;
    ap_netmask[0] = 255; ap_netmask[1] = 255; ap_netmask[2] = 255; ap_netmask[3] = 0;
    ap_gw[0] = 192; ap_gw[1] = 168; ap_gw[2] = 4; ap_gw[3] = 1;

    lwip_alloc_ip(NETIF_WLAN_AP_INDEX);
    dhcps_init(pnetif_ap);
    dhcps_start(pnetif_ap);

    g_roo_netcfg.ap_active = true;
    uint8_t *aip = lwip_get_ip(NETIF_WLAN_AP_INDEX);
    hal_log("[AP] \"%s\" started -> http://%u.%u.%u.%u/\r\n",
            ROO_SETUP_AP_SSID, aip[0], aip[1], aip[2], aip[3]);
    return true;
}

static inline void roo_softap_stop(void) {
    if (!g_roo_netcfg.ap_active) return;
    dhcps_deinit(pnetif_ap);
    lwip_clear_ip(SOFTAP_WLAN_INDEX);
    wifi_stop_ap();
    g_roo_netcfg.ap_active = false;
    g_roo_netcfg.force_ap  = false;
    hal_log("[AP] \"%s\" stopped (STA + MQTT healthy)\r\n", ROO_SETUP_AP_SSID);
}

/* =========================================================================
 * Safe JSON String Escaper & Masked Key Hint Helper
 * ========================================================================= */
static inline void roo_json_escape(const char *src, char *dst, size_t dst_sz) {
    if (dst_sz == 0) return;
    size_t j = 0;
    for (size_t i = 0; src && src[i] && j + 2 < dst_sz; ++i) {
        char c = src[i];
        if (c == '"' || c == '\\') {
            if (j + 3 >= dst_sz) break;
            dst[j++] = '\\';
            dst[j++] = c;
        } else if ((unsigned char)c >= 0x20U) {
            dst[j++] = c;
        }
    }
    dst[j] = '\0';
}

static inline void roo_key_hint(const char *key, char *out, size_t out_sz) {
    if (!key || !key[0]) {
        strncpy(out, "", out_sz);
        return;
    }
    size_t n = strlen(key);
    if (n <= 6) {
        snprintf(out, out_sz, "***");
    } else {
        snprintf(out, out_sz, "%.3s...%s", key, key + n - 3);
    }
}

/* Callback provided by app_main.c to apply updated credentials to Wi-Fi & MQTT */
extern void roo_apply_runtime_config(
    bool wifi_changed, const char *ssid, const char *pass,
    bool broker_changed, const char *broker_ip, const char *device_key);

extern AgvCar *roo_get_car_ptr(void);

static inline bool roo_handle_config_json(const char *body, size_t body_len, bool *wifi_changed_out, bool *broker_changed_out) {
    const char *end = body + body_len;
    char new_ssid[64], new_pass[64], new_ip[40], new_key[48];

    bool has_ssid = json_read_str(body, end, "wifi_ssid",     new_ssid, sizeof(new_ssid));
    bool has_pass = json_read_str(body, end, "wifi_password", new_pass, sizeof(new_pass));
    bool has_ip   = json_read_str(body, end, "broker_ip",     new_ip,   sizeof(new_ip));
    bool has_key  = json_read_str(body, end, "device_key",    new_key,  sizeof(new_key));

    bool wifi_changed = false;
    bool broker_changed = false;

    if (has_ssid && new_ssid[0] != '\0') {
        if (strcmp(g_roo_netcfg.cfg.wifi_ssid, new_ssid) != 0) wifi_changed = true;
        strncpy(g_roo_netcfg.cfg.wifi_ssid, new_ssid, sizeof(g_roo_netcfg.cfg.wifi_ssid) - 1);
        g_roo_netcfg.cfg.wifi_ssid[sizeof(g_roo_netcfg.cfg.wifi_ssid) - 1] = '\0';
    }
    if (has_pass) {
        if (strcmp(g_roo_netcfg.cfg.wifi_pass, new_pass) != 0) wifi_changed = true;
        strncpy(g_roo_netcfg.cfg.wifi_pass, new_pass, sizeof(g_roo_netcfg.cfg.wifi_pass) - 1);
        g_roo_netcfg.cfg.wifi_pass[sizeof(g_roo_netcfg.cfg.wifi_pass) - 1] = '\0';
    }
    if (has_ip && new_ip[0] != '\0') {
        if (strcmp(g_roo_netcfg.cfg.broker_ip, new_ip) != 0) broker_changed = true;
        strncpy(g_roo_netcfg.cfg.broker_ip, new_ip, sizeof(g_roo_netcfg.cfg.broker_ip) - 1);
        g_roo_netcfg.cfg.broker_ip[sizeof(g_roo_netcfg.cfg.broker_ip) - 1] = '\0';
    }
    if (has_key && new_key[0] != '\0') {
        if (strcmp(g_roo_netcfg.cfg.device_key, new_key) != 0) broker_changed = true;
        strncpy(g_roo_netcfg.cfg.device_key, new_key, sizeof(g_roo_netcfg.cfg.device_key) - 1);
        g_roo_netcfg.cfg.device_key[sizeof(g_roo_netcfg.cfg.device_key) - 1] = '\0';
    }

    if (!has_ssid && !has_pass && !has_ip && !has_key) {
        return false;
    }

    roo_cfg_save_flash();
    g_roo_netcfg.last_http_save_ms = hal_millis();
    if (wifi_changed_out)   *wifi_changed_out   = wifi_changed || has_ssid || has_pass;
    if (broker_changed_out) *broker_changed_out = broker_changed || has_ip || has_key;
    return true;
}

static inline int roo_build_status_json(char *out, size_t out_sz) {
    AgvCar *car = roo_get_car_ptr();
    uint8_t *sip = lwip_get_ip(NETIF_WLAN_STA_INDEX);
    uint8_t *aip = lwip_get_ip(NETIF_WLAN_AP_INDEX);
    char esc_ssid[96], esc_ip[64], hint[24];
    roo_json_escape(g_roo_netcfg.cfg.wifi_ssid, esc_ssid, sizeof(esc_ssid));
    roo_json_escape(g_roo_netcfg.cfg.broker_ip, esc_ip,   sizeof(esc_ip));
    roo_key_hint(g_roo_netcfg.cfg.device_key, hint, sizeof(hint));

    char sta_ip_str[20];
    if (sip && sip[0] != 0) {
        snprintf(sta_ip_str, sizeof(sta_ip_str), "%u.%u.%u.%u", sip[0], sip[1], sip[2], sip[3]);
    } else {
        strcpy(sta_ip_str, "");
    }

    char ap_ip_str[20];
    if (g_roo_netcfg.ap_active && aip && aip[0] != 0) {
        snprintf(ap_ip_str, sizeof(ap_ip_str), "%u.%u.%u.%u", aip[0], aip[1], aip[2], aip[3]);
    } else {
        strcpy(ap_ip_str, "");
    }

    int bat10 = car ? (int)(car->battery.percent * 10.0f + 0.5f) : 0;
    return snprintf(
        out, out_sz,
        "{\"ok\":true,\"id\":\"%s\",\"wifi_ssid\":\"%s\",\"broker_ip\":\"%s\","
        "\"key_set\":%s,\"key_hint\":\"%s\",\"wifi_up\":%s,\"mqtt_ready\":%s,"
        "\"sta_ip\":\"%s\",\"ap_active\":%s,\"ap_ip\":\"%s\","
        "\"state\":\"%s\",\"battery\":%d.%d}",
        CAR_ID,
        esc_ssid,
        esc_ip,
        g_roo_netcfg.cfg.device_key[0] ? "true" : "false",
        hint,
        hal_wifi_is_connected() ? "true" : "false",
        (car && mqtt_client_is_ready(&car->mqtt)) ? "true" : "false",
        sta_ip_str,
        g_roo_netcfg.ap_active ? "true" : "false",
        ap_ip_str,
        car ? agv_state_str(car->state) : "IDLE",
        bat10 / 10, bat10 % 10
    );
}

/* Compact built-in fallback page at http://192.168.4.1/ (works even from a phone!) */
static const char ROO_FALLBACK_HTML[] =
    "<!doctype html><html><head><meta charset=utf-8>"
    "<meta name=viewport content='width=device-width,initial-scale=1'>"
    "<title>Roo Setup</title><style>"
    "body{margin:0;min-height:100vh;display:grid;place-items:center;background:#04130e;color:#f3f7ef;"
    "font:15px/1.4 system-ui,sans-serif;padding:20px}"
    ".c{width:100%;max-width:380px;background:#092118;border:1px solid rgba(204,242,40,.28);"
    "border-radius:14px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.5)}"
    "h1{margin:0 0 4px;font-size:22px;letter-spacing:-.02em}p{margin:0 0 18px;color:#9bb6a9;font-size:13px}"
    "label{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#ccf228;margin:12px 0 5px}"
    "input{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:8px;border:1px solid #1d4234;"
    "background:#04130e;color:#f3f7ef;font-size:14px}"
    "button{margin-top:18px;width:100%;padding:12px;border:0;border-radius:9px;background:#ccf228;"
    "color:#04130e;font-weight:700;font-size:15px;cursor:pointer}#m{margin-top:12px;font-size:13px;color:#ccf228}"
    "</style></head><body><div class=c><h1>ROO // WIRELESS SETUP</h1>"
    "<p>Saved directly to flash. No USB cable needed.</p>"
    "<form id=f><label>Wi-Fi Name (SSID)</label><input id=s required>"
    "<label>Wi-Fi Password</label><input id=p type=password>"
    "<label>Website API Key (AGV-1)</label><input id=k>"
    "<label>Laptop / Broker IP</label><input id=b value='192.168.137.1'>"
    "<button type=submit>Save & Connect</button></form><div id=m></div>"
    "<script>"
    "fetch('/api/config').then(r=>r.json()).then(d=>{s.value=d.wifi_ssid||'';b.value=d.broker_ip||'192.168.137.1';}).catch(()=>{});"
    "f.onsubmit=async e=>{e.preventDefault();m.textContent='Saving to flash...';"
    "const pl={wifi_ssid:s.value.trim(),broker_ip:b.value.trim()};"
    "if(p.value)pl.wifi_password=p.value;if(k.value.trim())pl.device_key=k.value.trim();"
    "try{const r=await fetch('/api/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pl)});"
    "m.textContent=r.ok?'Saved! Roo is connecting now.':'Failed to save.';}catch(err){m.textContent='Saved! Reconnecting...';}};"
    "</script></body></html>";

static inline void roo_http_send_all(int fd, const char *buf, size_t len) {
    size_t sent = 0;
    while (sent < len) {
        int n = lwip_send(fd, buf + sent, len - sent, 0);
        if (n <= 0) break;
        sent += (size_t)n;
    }
}

static inline void roo_http_handle_client(int cfd) {
    struct timeval tv;
    tv.tv_sec = 2;
    tv.tv_usec = 0;
    lwip_setsockopt(cfd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    lwip_setsockopt(cfd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

    static char req[1536];
    int total = 0;
    int header_end = -1;
    int content_len = 0;

    while (total < (int)sizeof(req) - 1) {
        int r = lwip_recv(cfd, req + total, sizeof(req) - 1 - (size_t)total, 0);
        if (r <= 0) break;
        total += r;
        req[total] = '\0';

        if (header_end < 0) {
            char *sep = strstr(req, "\r\n\r\n");
            if (sep) {
                header_end = (int)(sep - req) + 4;
                char *cl = strstr(req, "Content-Length:");
                if (!cl) cl = strstr(req, "content-length:");
                if (cl && cl < sep) {
                    content_len = atoi(cl + 15);
                    if (content_len < 0) content_len = 0;
                    if (content_len > 1024) content_len = 1024;
                }
            }
        }
        if (header_end >= 0 && total >= header_end + content_len) {
            break;
        }
    }

    if (total <= 0) {
        lwip_close(cfd);
        return;
    }

    char hdr[320];

    if (strncmp(req, "OPTIONS ", 8) == 0) {
        int n = snprintf(hdr, sizeof(hdr),
            "HTTP/1.1 204 No Content\r\n"
            "Access-Control-Allow-Origin: *\r\n"
            "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
            "Access-Control-Allow-Headers: Content-Type\r\n"
            "Connection: close\r\n\r\n");
        roo_http_send_all(cfd, hdr, (size_t)n);
        lwip_close(cfd);
        return;
    }

    if (strncmp(req, "GET /api/config", 15) == 0) {
        char body[384];
        int blen = roo_build_status_json(body, sizeof(body));
        int hlen = snprintf(hdr, sizeof(hdr),
            "HTTP/1.1 200 OK\r\n"
            "Content-Type: application/json\r\n"
            "Access-Control-Allow-Origin: *\r\n"
            "Cache-Control: no-store\r\n"
            "Content-Length: %d\r\n"
            "Connection: close\r\n\r\n", blen);
        roo_http_send_all(cfd, hdr, (size_t)hlen);
        roo_http_send_all(cfd, body, (size_t)blen);
        lwip_close(cfd);
        return;
    }

    if (strncmp(req, "POST /api/config", 16) == 0 && header_end > 0) {
        const char *body = req + header_end;
        size_t blen = (size_t)(total - header_end);
        bool wifi_ch = false, broker_ch = false;
        if (roo_handle_config_json(body, blen, &wifi_ch, &broker_ch)) {
            const char *resp = "{\"ok\":true,\"saved\":true}";
            int hlen = snprintf(hdr, sizeof(hdr),
                "HTTP/1.1 200 OK\r\n"
                "Content-Type: application/json\r\n"
                "Access-Control-Allow-Origin: *\r\n"
                "Content-Length: %u\r\n"
                "Connection: close\r\n\r\n", (unsigned)strlen(resp));
            roo_http_send_all(cfd, hdr, (size_t)hlen);
            roo_http_send_all(cfd, resp, strlen(resp));
            lwip_close(cfd);
            rtos_time_delay_ms(120);
            roo_apply_runtime_config(
                wifi_ch,   g_roo_netcfg.cfg.wifi_ssid,  g_roo_netcfg.cfg.wifi_pass,
                broker_ch, g_roo_netcfg.cfg.broker_ip,  g_roo_netcfg.cfg.device_key);
            return;
        }
        const char *err = "{\"ok\":false,\"error\":\"no valid config fields\"}";
        int hlen = snprintf(hdr, sizeof(hdr),
            "HTTP/1.1 400 Bad Request\r\n"
            "Content-Type: application/json\r\n"
            "Access-Control-Allow-Origin: *\r\n"
            "Content-Length: %u\r\n"
            "Connection: close\r\n\r\n", (unsigned)strlen(err));
        roo_http_send_all(cfd, hdr, (size_t)hlen);
        roo_http_send_all(cfd, err, strlen(err));
        lwip_close(cfd);
        return;
    }

    if (strncmp(req, "GET / ", 6) == 0 || strncmp(req, "GET /index", 10) == 0) {
        size_t plen = sizeof(ROO_FALLBACK_HTML) - 1U;
        int hlen = snprintf(hdr, sizeof(hdr),
            "HTTP/1.1 200 OK\r\n"
            "Content-Type: text/html; charset=utf-8\r\n"
            "Cache-Control: no-store\r\n"
            "Content-Length: %u\r\n"
            "Connection: close\r\n\r\n", (unsigned)plen);
        roo_http_send_all(cfd, hdr, (size_t)hlen);
        roo_http_send_all(cfd, ROO_FALLBACK_HTML, plen);
        lwip_close(cfd);
        return;
    }

    const char *nf = "{\"error\":\"not found\"}";
    int hlen = snprintf(hdr, sizeof(hdr),
        "HTTP/1.1 404 Not Found\r\n"
        "Content-Type: application/json\r\n"
        "Content-Length: %u\r\n"
        "Connection: close\r\n\r\n", (unsigned)strlen(nf));
    roo_http_send_all(cfd, hdr, (size_t)hlen);
    roo_http_send_all(cfd, nf, strlen(nf));
    lwip_close(cfd);
}

/* =========================================================================
 * Background HTTP Config Server (:80) + UDP LAN Discovery Beacon (:41234)
 * ========================================================================= */
static void roo_netcfg_task(void *param) {
    (void)param;

    while (!lwip_init_done) {
        rtos_time_delay_ms(300);
    }

    int http_fd = lwip_socket(AF_INET, SOCK_STREAM, 0);
    if (http_fd >= 0) {
        int reuse = 1;
        lwip_setsockopt(http_fd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));
        struct sockaddr_in addr;
        memset(&addr, 0, sizeof(addr));
        addr.sin_len         = sizeof(addr);
        addr.sin_family      = AF_INET;
        addr.sin_port        = PP_HTONS(ROO_SETUP_HTTP_PORT);
        addr.sin_addr.s_addr = IPADDR_ANY;
        if (lwip_bind(http_fd, (struct sockaddr *)&addr, sizeof(addr)) == 0 &&
            lwip_listen(http_fd, 3) == 0) {
            hal_log("[CFG] HTTP config server listening on port %u\r\n", ROO_SETUP_HTTP_PORT);
        } else {
            lwip_close(http_fd);
            http_fd = -1;
        }
    }

    int udp_fd = lwip_socket(AF_INET, SOCK_DGRAM, 0);
    if (udp_fd >= 0) {
        int bcast = 1;
        lwip_setsockopt(udp_fd, SOL_SOCKET, SO_BROADCAST, &bcast, sizeof(bcast));
        int reuse = 1;
        lwip_setsockopt(udp_fd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));
        struct sockaddr_in uaddr;
        memset(&uaddr, 0, sizeof(uaddr));
        uaddr.sin_len         = sizeof(uaddr);
        uaddr.sin_family      = AF_INET;
        uaddr.sin_port        = PP_HTONS(ROO_DISCOVERY_UDP_PORT);
        uaddr.sin_addr.s_addr = IPADDR_ANY;
        if (lwip_bind(udp_fd, (struct sockaddr *)&uaddr, sizeof(uaddr)) != 0) {
            lwip_close(udp_fd);
            udp_fd = -1;
        }
    }

    uint32_t last_beacon_ms = 0;

    while (1) {
        fd_set rfds;
        FD_ZERO(&rfds);
        int max_fd = -1;
        if (http_fd >= 0) { FD_SET(http_fd, &rfds); if (http_fd > max_fd) max_fd = http_fd; }
        if (udp_fd >= 0)  { FD_SET(udp_fd,  &rfds); if (udp_fd  > max_fd) max_fd = udp_fd;  }

        struct timeval tv;
        tv.tv_sec  = 0;
        tv.tv_usec = 250000; /* 250 ms */

        int sel = (max_fd >= 0) ? lwip_select(max_fd + 1, &rfds, NULL, NULL, &tv) : 0;

        if (sel > 0 && http_fd >= 0 && FD_ISSET(http_fd, &rfds)) {
            struct sockaddr_in caddr;
            socklen_t clen = sizeof(caddr);
            int cfd = lwip_accept(http_fd, (struct sockaddr *)&caddr, &clen);
            if (cfd >= 0) {
                roo_http_handle_client(cfd);
            }
        }

        if (sel > 0 && udp_fd >= 0 && FD_ISSET(udp_fd, &rfds)) {
            char probe[64];
            struct sockaddr_in from;
            socklen_t flen = sizeof(from);
            int r = lwip_recvfrom(udp_fd, probe, sizeof(probe) - 1, 0,
                                  (struct sockaddr *)&from, &flen);
            if (r > 0) {
                probe[r] = '\0';
                if (strstr(probe, "ROO_DISCOVER") != NULL) {
                    char msg[384];
                    int n = roo_build_status_json(msg, sizeof(msg));
                    if (n > 0) {
                        lwip_sendto(udp_fd, msg, (size_t)n, 0,
                                    (struct sockaddr *)&from, flen);
                    }
                }
            }
        }

        uint32_t now_ms = hal_millis();
        if (udp_fd >= 0 && (hal_wifi_is_connected() || g_roo_netcfg.ap_active) &&
            (last_beacon_ms == 0 || (uint32_t)(now_ms - last_beacon_ms) >= 2500U)) {
            last_beacon_ms = now_ms ? now_ms : 1U;
            char msg[384];
            int n = roo_build_status_json(msg, sizeof(msg));
            if (n > 0) {
                struct sockaddr_in dst;
                memset(&dst, 0, sizeof(dst));
                dst.sin_len         = sizeof(dst);
                dst.sin_family      = AF_INET;
                dst.sin_port        = PP_HTONS(ROO_DISCOVERY_UDP_PORT);
                dst.sin_addr.s_addr = IPADDR_BROADCAST;
                lwip_sendto(udp_fd, msg, (size_t)n, 0, (struct sockaddr *)&dst, sizeof(dst));
            }
        }
    }
}
