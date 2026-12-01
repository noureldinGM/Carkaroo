#pragma once
/**
 * @file hx711_scale.h
 * @brief Non-blocking 24-bit HX711 Load-Cell Driver with Median-of-5 & Calibration Helpers
 *
 * Electrical note:
 *   Power the HX711 VCC (or VDD digital supply) from 3.3V on the BW20-12F-Kit so DOUT
 *   never exceeds 3.3V! Keep SCK LOW during idle (SCK HIGH > 60 us enters power-down).
 *
 * Implements docs/calibration.md Section 1:
 *   weight_g = (raw - tare) / scale
 *   stock    = max(0, round(weight_g / unit_weight_g))
 */

#include "../agv_car/hal_platform.h"

typedef struct {
    const char *material;
    int         pin_dout;
    int         pin_sck;
    int32_t     tare_raw;
    float       scale_per_g;
    float       unit_weight_g;

    int32_t     med_buf[5];
    uint8_t     med_idx;
    uint8_t     med_count;
    int32_t     last_raw;
    float       weight_g;
    int32_t     stock_units;
    bool        sensor_online;
} Hx711Bin;

static inline void hx711_bin_init(
    Hx711Bin *b, const char *mat, int dout, int sck,
    int32_t tare, float scale, float unit_w)
{
    memset(b, 0, sizeof(*b));
    b->material      = mat;
    b->pin_dout      = dout;
    b->pin_sck       = sck;
    b->tare_raw      = tare;
    b->scale_per_g   = (scale != 0.0f) ? scale : 1.0f;
    b->unit_weight_g = (unit_w > 0.01f) ? unit_w : 1.0f;

    hal_gpio_out(b->pin_sck, 0);
    hal_gpio_in(b->pin_dout, true);
}

static inline bool hx711_is_ready(const Hx711Bin *b) {
    // HX711 pulls DOUT LOW when a 24-bit conversion is ready (10 Hz or 80 Hz)
    return hal_gpio_read(b->pin_dout) == 0;
}

// Read single 24-bit signed two's-complement sample (Channel A, Gain 128 = 25 clocks)
static inline bool hx711_read_raw_once(Hx711Bin *b, int32_t *out_raw) {
    if (!hx711_is_ready(b)) return false;

    uint32_t val = 0;
    for (int i = 0; i < 24; ++i) {
        hal_gpio_write(b->pin_sck, 1);
        hal_delay_us(1);
        val = (val << 1) | (uint32_t)(hal_gpio_read(b->pin_dout) ? 1U : 0U);
        hal_gpio_write(b->pin_sck, 0);
        hal_delay_us(1);
    }
    // 25th pulse selects Channel A, Gain 128 for next conversion
    hal_gpio_write(b->pin_sck, 1);
    hal_delay_us(1);
    hal_gpio_write(b->pin_sck, 0);
    hal_delay_us(1);

    // Sign-extend 24-bit two's complement to 32-bit int32_t
    if (val & 0x800000UL) {
        val |= 0xFF000000UL;
    }
    *out_raw = (int32_t)val;
    return true;
}

static inline int32_t hx711_median5(const int32_t *v, uint8_t n) {
    int32_t tmp[5];
    for (uint8_t i = 0; i < n; ++i) tmp[i] = v[i];
    for (uint8_t i = 0; i < n; ++i) {
        for (uint8_t j = (uint8_t)(i + 1U); j < n; ++j) {
            if (tmp[j] < tmp[i]) {
                int32_t s = tmp[i];
                tmp[i] = tmp[j];
                tmp[j] = s;
            }
        }
    }
    return tmp[n / 2U];
}

// Non-blocking poll: updates filtered weight_g and whole stock_units whenever DOUT is ready
static inline bool hx711_poll(Hx711Bin *b) {
    int32_t raw = 0;
    if (!hx711_read_raw_once(b, &raw)) {
        return false;
    }
    b->sensor_online = true;
    b->last_raw = raw;
    b->med_buf[b->med_idx] = raw;
    b->med_idx = (uint8_t)((b->med_idx + 1U) % 5U);
    if (b->med_count < 5U) b->med_count++;

    int32_t filt_raw = hx711_median5(b->med_buf, b->med_count);
    float g = (float)(filt_raw - b->tare_raw) / b->scale_per_g;
    if (g < 0.0f && g > -2.0f * b->unit_weight_g) {
        g = 0.0f; // Clamp small zero drift to 0.0 g
    }
    b->weight_g = g;

    int32_t units = (int32_t)((g >= 0.0f) ? ((g / b->unit_weight_g) + 0.5f) : 0.0f);
    if (units < 0) units = 0;
    b->stock_units = units;
    return true;
}

// Blocking 20-sample average helper for `station tare` and `station cal` (docs/calibration.md)
static inline bool hx711_read_avg20(Hx711Bin *b, int32_t *out_avg) {
    int64_t sum = 0;
    int got = 0;
    uint32_t start_ms = hal_millis();
    while (got < 20 && (uint32_t)(hal_millis() - start_ms) < 4000U) {
        int32_t raw = 0;
        if (hx711_read_raw_once(b, &raw)) {
            sum += raw;
            got++;
        } else {
            hal_delay_ms(5);
        }
    }
    if (got == 0) return false;
    *out_avg = (int32_t)(sum / got);
    return true;
}
