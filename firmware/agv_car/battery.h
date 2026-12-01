#pragma once
/**
 * @file battery.h
 * @brief 2S Li-ion Battery Monitor (PB19 / AD_0) with 16-Sample Moving Average
 *
 * Maps 6.40 V .. 8.40 V -> 0.0% .. 100.0% through a 22 kOhm / 10 kOhm divider.
 * Uses Realtek RTL8721Dx factory-calibrated eFuse millivolt conversion on Ameba-RTOS.
 * If ADC reads < 300 mV (voltage divider not soldered yet during bench bring-up),
 * reports VBAT_UNWIRED_FALLBACK_PCT (90.0%) so the AI does not falsely force charging.
 */

#include "hal_platform.h"

#define VBAT_AVG_WINDOW  16U

typedef struct {
    HalAdcChannel adc;
    float    ring[VBAT_AVG_WINDOW];
    uint8_t  head;
    uint8_t  count;
    int32_t  last_adc_mv;
    float    voltage_v;
    float    percent;
    uint32_t last_sample_ms;
    bool     divider_detected;
} BatteryMonitor;

static inline float battery_voltage_to_pct(float v) {
    float pct = ((v - VBAT_EMPTY_V) / (VBAT_FULL_V - VBAT_EMPTY_V)) * 100.0f;
    if (pct < 0.0f)   pct = 0.0f;
    if (pct > 100.0f) pct = 100.0f;
    return pct;
}

static inline void battery_sample_now(BatteryMonitor *b) {
    b->last_adc_mv = hal_adc_read_mv(&b->adc);
    if (b->last_adc_mv < 300) {
        b->divider_detected = false;
        b->voltage_v = 0.0f;
        b->percent   = VBAT_UNWIRED_FALLBACK_PCT;
        return;
    }

    b->divider_detected = true;
    float v_pin = (float)b->last_adc_mv * 0.001f;
    float v_bat = v_pin * VBAT_DIVIDER_RATIO * VBAT_CAL_MULTIPLIER;

    b->ring[b->head] = v_bat;
    b->head = (uint8_t)((b->head + 1U) % VBAT_AVG_WINDOW);
    if (b->count < VBAT_AVG_WINDOW) b->count++;

    float sum = 0.0f;
    for (uint8_t i = 0; i < b->count; ++i) {
        sum += b->ring[i];
    }
    b->voltage_v = sum / (float)b->count;
    b->percent   = battery_voltage_to_pct(b->voltage_v);
}

static inline void battery_init(BatteryMonitor *b) {
    memset(b, 0, sizeof(*b));
    b->percent = VBAT_UNWIRED_FALLBACK_PCT;
    hal_adc_init(&b->adc, PIN_VBAT_ADC);
    battery_sample_now(b);
}

static inline void battery_tick(BatteryMonitor *b, uint32_t now_ms) {
    if ((uint32_t)(now_ms - b->last_sample_ms) >= VBAT_SAMPLE_PERIOD_MS) {
        b->last_sample_ms = now_ms;
        battery_sample_now(b);
    }
}
