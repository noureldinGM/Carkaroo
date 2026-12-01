#pragma once
/**
 * @file hal_platform.h
 * @brief Cross-Platform Hardware Abstraction Layer for Ai-Thinker BW20-12F-Kit
 *
 * Supports three compilation targets from the exact same AGV codebase:
 *  1. AMEBA_RTOS_SDK : Official Realtek ameba-rtos (RTL8721Dx / AmebaDplus) C/C++ SDK
 *                      (Primary verified Windows toolchain in C:\BW20_Development\ameba-rtos)
 *  2. ARDUINO        : Realtek Ameba Arduino IDE core (agv_car.ino)
 *  3. HOST_TEST      : Desktop C/C++ unit-test harness for protocol & state-machine verification
 */

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>
#include <stdarg.h>

#include "config.h"
#include "pins.h"

// =============================================================================
// TARGET 1: Official Realtek ameba-rtos SDK (RTL8721Dx / BW20-12F-Kit)
// =============================================================================
#if defined(AMEBA_RTOS_SDK)

#ifdef __cplusplus
extern "C" {
#endif
#include "ameba_soc.h"
#include "os_wrapper.h"
#include "wifi_api.h"
#include "lwip_netconf.h"
#include "lwip/sockets.h"
#include "pwmout_api.h"
#include "analogin_api.h"
#ifdef __cplusplus
}
#endif

static inline uint32_t hal_millis(void) {
    return (uint32_t)rtos_time_get_current_system_time_ms();
}

static inline uint32_t hal_micros(void) {
    // On RTL8721Dx KM4 (ARMv8-M Non-Secure), CoreDebug->DEMCR / DWT->CYCCNT is Secure-only
    // and stays 0. Use Realtek's 1 MHz hardware Debug Timer (DTimestamp_Get) with automatic
    // fallback to the ROM-initialized 32.768 kHz SYSTIMER_TickGet().
    static bool s_dtim_checked = false;
    static bool s_dtim_ok = false;
    if (!s_dtim_checked) {
        DTimer_CLK(1);
        DTimer_Cmd(ENABLE);
        uint32_t t0 = DTimestamp_Get();
        DelayUs(5);
        s_dtim_ok = (DTimestamp_Get() != t0);
        s_dtim_checked = true;
    }
    if (s_dtim_ok) {
        return DTimestamp_Get();
    }
    return (uint32_t)(((uint64_t)SYSTIMER_TickGet() * 1000000ULL) >> 15);
}

static inline void hal_delay_ms(uint32_t ms) {
    rtos_time_delay_ms(ms);
}

static inline void hal_delay_us(uint32_t us) {
    DelayUs(us);
}

static inline void hal_gpio_out(int pin, int initial_val) {
    if (pin < 0) return;
    GPIO_InitTypeDef gpio;
    memset(&gpio, 0, sizeof(gpio));
    Pinmux_Config((uint32_t)pin, PINMUX_FUNCTION_GPIO);
    gpio.GPIO_Pin  = (uint32_t)pin;
    gpio.GPIO_Mode = GPIO_Mode_OUT;
    gpio.GPIO_PuPd = GPIO_PuPd_NOPULL;
    GPIO_Init(&gpio);
    GPIO_WriteBit((uint32_t)pin, initial_val ? 1 : 0);
}

static inline void hal_gpio_in(int pin, bool pullup) {
    if (pin < 0) return;
    GPIO_InitTypeDef gpio;
    memset(&gpio, 0, sizeof(gpio));
    Pinmux_Config((uint32_t)pin, PINMUX_FUNCTION_GPIO);
    gpio.GPIO_Pin  = (uint32_t)pin;
    gpio.GPIO_Mode = GPIO_Mode_IN;
    gpio.GPIO_PuPd = pullup ? GPIO_PuPd_UP : GPIO_PuPd_NOPULL;
    GPIO_Init(&gpio);
}

static inline void hal_gpio_write(int pin, int val) {
    if (pin < 0) return;
    GPIO_WriteBit((uint32_t)pin, val ? 1 : 0);
}

static inline int hal_gpio_read(int pin) {
    if (pin < 0) return 0;
    return GPIO_ReadDataBit((uint32_t)pin) ? 1 : 0;
}

// Hardware PWM wrapper (200 us = 5 kHz for TB6612FNG when MOTOR_USE_PWM_PINS == 1)
typedef struct {
    pwmout_t pwm;
    bool initialized;
    int ch_idx;
} HalPwmChannel;

static inline void hal_pwm_init(HalPwmChannel *ch, int pin, int idx, int period_us) {
    memset(ch, 0, sizeof(*ch));
    if (pin < 0) return;
    ch->ch_idx = idx;
    ch->pwm.pwm_idx = (uint8_t)idx;
    ch->pwm.period = 0;
    pwmout_init(&ch->pwm, (PinName)pin);
    pwmout_period_us(&ch->pwm, period_us);
    pwmout_pulsewidth_us(&ch->pwm, 0);
    ch->initialized = true;
}

static inline void hal_pwm_write_duty(HalPwmChannel *ch, float duty_0_to_1, int period_us) {
    if (!ch || !ch->initialized) return;
    if (duty_0_to_1 <= 0.0f) duty_0_to_1 = 0.0f;
    if (duty_0_to_1 >= 1.0f) duty_0_to_1 = 1.0f;
    int pulse_us = (int)(duty_0_to_1 * (float)period_us + 0.5f);
    pwmout_pulsewidth_us(&ch->pwm, pulse_us);
}

// Factory-calibrated millivolts ADC read on RTL8721Dx (0..3300 mV)
typedef struct {
    analogin_t adc;
    bool initialized;
} HalAdcChannel;

static inline void hal_adc_init(HalAdcChannel *ch, int pin) {
    memset(ch, 0, sizeof(*ch));
    if (pin < 0) return;
    analogin_init(&ch->adc, (PinName)pin);
    ch->initialized = true;
}

static inline int32_t hal_adc_read_mv(HalAdcChannel *ch) {
    if (!ch || !ch->initialized) return 0;
    uint16_t raw = analogin_read_u16(&ch->adc);
    return analogin_voltage_norm(raw);
}

// Logging
static inline void hal_log(const char *fmt, ...) {
    char buf[256];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    RTK_LOGS(NOTAG, RTK_LOG_ALWAYS, "%s", buf);
}

// Non-blocking Wi-Fi + TCP socket state (Wi-Fi association runs in background RTOS task)
extern volatile int g_ameba_wifi_ready;
void hal_wifi_start_bg(const char *ssid, const char *pass);

static inline bool hal_wifi_is_connected(void) {
    uint8_t *ip = lwip_get_ip(NETIF_WLAN_STA_INDEX);
    return (ip != NULL) && (ip[0] != 0);
}

typedef struct {
    int fd;
    bool connecting;
    uint32_t connect_start_ms;
} HalTcpSocket;

static inline void hal_tcp_init(HalTcpSocket *s) {
    s->fd = -1;
    s->connecting = false;
    s->connect_start_ms = 0;
}

static inline void hal_tcp_close(HalTcpSocket *s) {
    if (s->fd >= 0) {
        lwip_close(s->fd);
        s->fd = -1;
    }
    s->connecting = false;
}

static inline bool hal_tcp_is_open(HalTcpSocket *s) {
    return (s->fd >= 0) && !s->connecting;
}

// Non-blocking TCP connect step: returns 1 = connected, 0 = in progress, -1 = error
static inline int hal_tcp_connect_step(HalTcpSocket *s, const char *ip, uint16_t port) {
    if (s->fd < 0) {
        int fd = lwip_socket(AF_INET, SOCK_STREAM, 0);
        if (fd < 0) return -1;
        int nonblock = 1;
        lwip_ioctl(fd, FIONBIO, &nonblock);
        int nodelay = 1;
        lwip_setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &nodelay, sizeof(nodelay));

        struct sockaddr_in addr;
        memset(&addr, 0, sizeof(addr));
        addr.sin_len = sizeof(addr);
        addr.sin_family = AF_INET;
        addr.sin_port = PP_HTONS(port);
        addr.sin_addr.s_addr = inet_addr(ip);

        int rc = lwip_connect(fd, (struct sockaddr *)&addr, sizeof(addr));
        if (rc == 0) {
            s->fd = fd;
            s->connecting = false;
            return 1;
        }
        if (lwip_getsocklasterr(fd) != 0) {
            int so_err = 0;
            socklen_t slen = sizeof(so_err);
            lwip_getsockopt(fd, SOL_SOCKET, SO_ERROR, &so_err, &slen);
            if (so_err != 0 && so_err != EINPROGRESS && so_err != 115) {
                hal_log("[TCP] connect(%s:%u) failed immediately (so_err=%d)\r\n", ip, port, so_err);
                lwip_close(fd);
                return -1;
            }
        }
        s->fd = fd;
        s->connecting = true;
        s->connect_start_ms = hal_millis();
        return 0;
    }

    if (s->connecting) {
        if ((uint32_t)(hal_millis() - s->connect_start_ms) > 2500U) {
            hal_log("[TCP] connect(%s:%u) timed out\r\n", ip, port);
            hal_tcp_close(s);
            return -1;
        }
        fd_set wfds, efds;
        struct timeval tv = {0, 0};
        FD_ZERO(&wfds);
        FD_ZERO(&efds);
        FD_SET(s->fd, &wfds);
        FD_SET(s->fd, &efds);
        int sel = lwip_select(s->fd + 1, NULL, &wfds, &efds, &tv);
        if (sel < 0) {
            hal_tcp_close(s);
            return -1;
        }
        if (sel > 0 && (FD_ISSET(s->fd, &wfds) || FD_ISSET(s->fd, &efds))) {
            int so_err = 0;
            socklen_t len = sizeof(so_err);
            lwip_getsockopt(s->fd, SOL_SOCKET, SO_ERROR, &so_err, &len);
            if (so_err == 0 && !FD_ISSET(s->fd, &efds)) {
                s->connecting = false;
                return 1;
            }
            hal_log("[TCP] connect(%s:%u) refused/reset (so_err=%d)\r\n", ip, port, so_err);
            hal_tcp_close(s);
            return -1;
        }
        return 0;
    }
    return 1;
}

static inline int hal_tcp_write(HalTcpSocket *s, const uint8_t *buf, size_t len) {
    if (s->fd < 0 || s->connecting) return -1;
    fd_set wfds, efds;
    struct timeval tv = {0, 0};
    FD_ZERO(&wfds);
    FD_ZERO(&efds);
    FD_SET(s->fd, &wfds);
    FD_SET(s->fd, &efds);
    int sel = lwip_select(s->fd + 1, NULL, &wfds, &efds, &tv);
    if (sel < 0 || FD_ISSET(s->fd, &efds)) return -1;
    if (sel == 0 || !FD_ISSET(s->fd, &wfds)) return 0;
    int sent = lwip_send(s->fd, buf, len, MSG_DONTWAIT);
    return (sent > 0) ? sent : -1;
}

static inline int hal_tcp_read(HalTcpSocket *s, uint8_t *buf, size_t max_len) {
    if (s->fd < 0 || s->connecting) return -1;
    fd_set rfds, efds;
    struct timeval tv = {0, 0};
    FD_ZERO(&rfds);
    FD_ZERO(&efds);
    FD_SET(s->fd, &rfds);
    FD_SET(s->fd, &efds);
    int sel = lwip_select(s->fd + 1, &rfds, NULL, &efds, &tv);
    if (sel < 0 || FD_ISSET(s->fd, &efds)) return -1;
    if (sel == 0 || !FD_ISSET(s->fd, &rfds)) return 0;
    int r = lwip_recv(s->fd, buf, max_len, MSG_DONTWAIT);
    if (r <= 0) return -1; // Graceful EOF (0) or error (<0 after select readable)
    return r;
}

// =============================================================================
// TARGET 2: Realtek Ameba Arduino Core (Arduino IDE - agv_car.ino)
// =============================================================================
#elif defined(ARDUINO)

#include <Arduino.h>
#include <WiFi.h>

static inline uint32_t hal_millis(void) { return millis(); }
static inline uint32_t hal_micros(void) { return micros(); }
static inline void hal_delay_ms(uint32_t ms) { delay(ms); }
static inline void hal_delay_us(uint32_t us) { delayMicroseconds(us); }

static inline void hal_gpio_out(int pin, int initial_val) {
    if (pin < 0) return;
    pinMode(pin, OUTPUT);
    digitalWrite(pin, initial_val ? HIGH : LOW);
}

static inline void hal_gpio_in(int pin, bool pullup) {
    if (pin < 0) return;
    pinMode(pin, pullup ? INPUT_PULLUP : INPUT);
}

static inline void hal_gpio_write(int pin, int val) {
    if (pin < 0) return;
    digitalWrite(pin, val ? HIGH : LOW);
}

static inline int hal_gpio_read(int pin) {
    if (pin < 0) return 0;
    return digitalRead(pin) == HIGH ? 1 : 0;
}

typedef struct {
    int pin;
    bool initialized;
} HalPwmChannel;

static inline void hal_pwm_init(HalPwmChannel *ch, int pin, int idx, int period_us) {
    (void)idx;
    (void)period_us;
    ch->pin = pin;
    ch->initialized = (pin >= 0);
    if (ch->initialized) {
        pinMode(pin, OUTPUT);
        analogWrite(pin, 0);
    }
}

static inline void hal_pwm_write_duty(HalPwmChannel *ch, float duty_0_to_1, int period_us) {
    (void)period_us;
    if (!ch || !ch->initialized) return;
    if (duty_0_to_1 < 0.0f) duty_0_to_1 = 0.0f;
    if (duty_0_to_1 > 1.0f) duty_0_to_1 = 1.0f;
    analogWrite(ch->pin, (int)(duty_0_to_1 * 255.0f + 0.5f));
}

typedef struct {
    int pin;
    bool initialized;
} HalAdcChannel;

static inline void hal_adc_init(HalAdcChannel *ch, int pin) {
    ch->pin = pin;
    ch->initialized = (pin >= 0);
}

static inline int32_t hal_adc_read_mv(HalAdcChannel *ch) {
    if (!ch || !ch->initialized) return 0;
    // Standard 10-bit (0..1023) or 12-bit (0..4095) Arduino ADC scaled to 3300 mV
    int raw = analogRead(ch->pin);
    int max_counts = (raw > 1023) ? 4095 : 1023;
    return (int32_t)((raw * 3300L) / max_counts);
}

static inline void hal_log(const char *fmt, ...) {
    char buf[256];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    Serial.print(buf);
}

static uint32_t g_ard_last_wifi_attempt_ms = 0;
static char g_ard_ssid[64] = WIFI_SSID;
static char g_ard_pass[64] = WIFI_PASSWORD;

static inline void hal_wifi_start_bg(const char *ssid, const char *pass) {
    strncpy(g_ard_ssid, ssid, sizeof(g_ard_ssid) - 1);
    strncpy(g_ard_pass, pass, sizeof(g_ard_pass) - 1);
}

static inline bool hal_wifi_is_connected(void) {
    if (WiFi.status() == WL_CONNECTED) return true;
    uint32_t now = millis();
    if (g_ard_last_wifi_attempt_ms == 0 || (uint32_t)(now - g_ard_last_wifi_attempt_ms) >= 5000U) {
        g_ard_last_wifi_attempt_ms = now;
        WiFi.begin(g_ard_ssid, g_ard_pass);
    }
    return WiFi.status() == WL_CONNECTED;
}

typedef struct {
    WiFiClient client;
} HalTcpSocket;

static inline void hal_tcp_init(HalTcpSocket *s) { (void)s; }

static inline void hal_tcp_close(HalTcpSocket *s) {
    s->client.stop();
}

static inline bool hal_tcp_is_open(HalTcpSocket *s) {
    return s->client.connected();
}

static inline int hal_tcp_connect_step(HalTcpSocket *s, const char *ip, uint16_t port) {
    if (s->client.connected()) return 1;
    IPAddress addr;
    if (addr.fromString(ip)) {
        return s->client.connect(addr, port) ? 1 : -1;
    }
    return s->client.connect(ip, port) ? 1 : -1;
}

static inline int hal_tcp_write(HalTcpSocket *s, const uint8_t *buf, size_t len) {
    if (!s->client.connected()) return -1;
    size_t n = s->client.write(buf, len);
    return (n > 0) ? (int)n : -1;
}

static inline int hal_tcp_read(HalTcpSocket *s, uint8_t *buf, size_t max_len) {
    if (!s->client.connected()) return -1;
    int avail = s->client.available();
    if (avail <= 0) return 0;
    if ((size_t)avail > max_len) avail = (int)max_len;
    return s->client.read(buf, avail);
}

// =============================================================================
// TARGET 3: Desktop Host C/C++ Unit-Test Harness (HOST_TEST)
// =============================================================================
#elif defined(HOST_TEST)

extern uint32_t g_host_ms;
extern uint32_t g_host_us;
extern int g_host_gpio[128];
extern int32_t g_host_adc_mv;
extern bool g_host_wifi_up;

static inline uint32_t hal_millis(void) { return g_host_ms; }
static inline uint32_t hal_micros(void) { return g_host_us; }
static inline void hal_delay_ms(uint32_t ms) { g_host_ms += ms; g_host_us += ms * 1000U; }
static inline void hal_delay_us(uint32_t us) { g_host_us += us; g_host_ms += us / 1000U; }

static inline void hal_gpio_out(int pin, int initial_val) {
    if (pin >= 0 && pin < 128) g_host_gpio[pin] = initial_val ? 1 : 0;
}
static inline void hal_gpio_in(int pin, bool pullup) { (void)pin; (void)pullup; }
static inline void hal_gpio_write(int pin, int val) {
    if (pin >= 0 && pin < 128) g_host_gpio[pin] = val ? 1 : 0;
}
static inline int hal_gpio_read(int pin) {
    return (pin >= 0 && pin < 128) ? g_host_gpio[pin] : 0;
}

typedef struct { int pin; float duty; bool initialized; } HalPwmChannel;
static inline void hal_pwm_init(HalPwmChannel *ch, int pin, int idx, int period_us) {
    (void)idx; (void)period_us;
    ch->pin = pin; ch->duty = 0.0f; ch->initialized = true;
}
static inline void hal_pwm_write_duty(HalPwmChannel *ch, float d, int period_us) {
    (void)period_us;
    if (ch) ch->duty = d;
}

typedef struct { int pin; bool initialized; } HalAdcChannel;
static inline void hal_adc_init(HalAdcChannel *ch, int pin) { ch->pin = pin; ch->initialized = true; }
static inline int32_t hal_adc_read_mv(HalAdcChannel *ch) { (void)ch; return g_host_adc_mv; }

static inline void hal_log(const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    vprintf(fmt, ap);
    va_end(ap);
}

static inline void hal_wifi_start_bg(const char *ssid, const char *pass) { (void)ssid; (void)pass; }
static inline bool hal_wifi_is_connected(void) { return g_host_wifi_up; }

typedef struct {
    bool open;
    uint8_t rx_buf[4096];
    size_t rx_head;
    size_t rx_len;
    uint8_t tx_buf[8192];
    size_t tx_len;
} HalTcpSocket;

extern HalTcpSocket *g_host_active_sock;

static inline void hal_tcp_init(HalTcpSocket *s) {
    memset(s, 0, sizeof(*s));
    g_host_active_sock = s;
}
static inline void hal_tcp_close(HalTcpSocket *s) { s->open = false; }
static inline bool hal_tcp_is_open(HalTcpSocket *s) { return s->open; }
static inline int hal_tcp_connect_step(HalTcpSocket *s, const char *ip, uint16_t port) {
    (void)ip; (void)port;
    if (!g_host_wifi_up) return -1;
    s->open = true;
    return 1;
}
static inline int hal_tcp_write(HalTcpSocket *s, const uint8_t *buf, size_t len) {
    if (!s->open) return -1;
    if (s->tx_len + len <= sizeof(s->tx_buf)) {
        memcpy(s->tx_buf + s->tx_len, buf, len);
        s->tx_len += len;
    }
    return (int)len;
}
static inline int hal_tcp_read(HalTcpSocket *s, uint8_t *buf, size_t max_len) {
    if (!s->open) return -1;
    if (s->rx_head >= s->rx_len) return 0;
    size_t avail = s->rx_len - s->rx_head;
    if (avail > max_len) avail = max_len;
    memcpy(buf, s->rx_buf + s->rx_head, avail);
    s->rx_head += avail;
    if (s->rx_head >= s->rx_len) { s->rx_head = 0; s->rx_len = 0; }
    return (int)avail;
}

#else
  #error "Define AMEBA_RTOS_SDK, ARDUINO, or HOST_TEST before including hal_platform.h"
#endif