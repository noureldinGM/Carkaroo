#pragma once
/**
 * @file ultrasonic.h
 * @brief 20 Hz HC-SR04 Ultrasonic Obstacle Sensor with Median Filter & Debounce
 *
 * Electrical note:
 *  - Power HC-SR04 VCC from 5V.
 *  - Wire HC-SR04 ECHO through a 1 kOhm (series) + 2 kOhm (to GND) voltage
 *    divider before PIN_US_ECHO (PA26) so the 3.3V BW20-12F input is protected!
 *  - If HC-SR04 is unplugged during early track bring-up, ECHO never rises within
 *    600 us, returning 999.0 cm ("clear") in < 0.6 ms so line following is unaffected.
 */

#include "hal_platform.h"

#define US_NO_ECHO_CM  999.0f

typedef struct {
    float    samples[3];
    uint8_t  sample_idx;
    float    distance_cm;           // Filtered calibrated distance (cm)
    uint32_t last_sample_ms;
    uint8_t  below_stop_count;      // Consecutive samples < STOP_DIST_CM
    uint32_t clear_since_ms;        // Timestamp when distance first stayed >= CLEAR_DIST_CM
    bool     clear_timer_active;
} UltrasonicSensor;

static inline void ultrasonic_init(UltrasonicSensor *u) {
    memset(u, 0, sizeof(*u));
    u->samples[0]  = US_NO_ECHO_CM;
    u->samples[1]  = US_NO_ECHO_CM;
    u->samples[2]  = US_NO_ECHO_CM;
    u->distance_cm = US_NO_ECHO_CM;

    hal_gpio_out(PIN_US_TRIG, 0);
    hal_gpio_in(PIN_US_ECHO, false);
}

static inline float ultrasonic_median3(float a, float b, float c) {
    if (a > b) { float t = a; a = b; b = t; }
    if (b > c) { float t = b; b = c; c = t; }
    if (a > b) { float t = a; a = b; b = t; }
    return b;
}

// Perform a single bounded HC-SR04 measurement
static inline float ultrasonic_measure_once_cm(void) {
    if (PIN_US_TRIG < 0 || PIN_US_ECHO < 0) return US_NO_ECHO_CM;

#if defined(HOST_TEST)
    extern float g_host_ultrasonic_cm;
    return g_host_ultrasonic_cm;
#else
    hal_gpio_write(PIN_US_TRIG, 0);
    hal_delay_us(3);
    hal_gpio_write(PIN_US_TRIG, 1);
    hal_delay_us(10);
    hal_gpio_write(PIN_US_TRIG, 0);

    // Wait up to 650 us for ECHO rising edge (HC-SR04 starts ECHO ~460 us after TRIG;
    // if unplugged, exits in 0.65 ms without stalling motors)
    uint32_t t0 = hal_micros();
    uint32_t guard = 0;
    while (!hal_gpio_read(PIN_US_ECHO)) {
        if ((uint32_t)(hal_micros() - t0) > 650U || ++guard > 50000U) {
            return US_NO_ECHO_CM;
        }
    }

    // Measure HIGH pulse width up to US_ECHO_TIMEOUT_US (6000 us ~= 103 cm)
    uint32_t rise_us = hal_micros();
    guard = 0;
    while (hal_gpio_read(PIN_US_ECHO)) {
        if ((uint32_t)(hal_micros() - rise_us) > US_ECHO_TIMEOUT_US || ++guard > 400000U) {
            return US_NO_ECHO_CM;
        }
    }
    uint32_t pulse_us = (uint32_t)(hal_micros() - rise_us);

    // Speed of sound round-trip: distance_cm = pulse_us / 58.2
    float raw_cm = (float)pulse_us / 58.2f;
    float cal_cm = US_CAL_SLOPE_A * raw_cm + US_CAL_OFFSET_B;
    return (cal_cm < 1.0f) ? 1.0f : cal_cm;
#endif
}

// Periodic 20 Hz (50 ms) non-blocking update; returns true when a new reading was taken
static inline bool ultrasonic_tick(UltrasonicSensor *u, uint32_t now_ms) {
    if ((uint32_t)(now_ms - u->last_sample_ms) < US_SAMPLE_PERIOD_MS) {
        return false;
    }
    u->last_sample_ms = now_ms;

    float cm = ultrasonic_measure_once_cm();
    u->samples[u->sample_idx] = cm;
    u->sample_idx = (uint8_t)((u->sample_idx + 1U) % 3U);
    u->distance_cm = ultrasonic_median3(u->samples[0], u->samples[1], u->samples[2]);

    if (u->distance_cm < STOP_DIST_CM) {
        if (u->below_stop_count < 250U) u->below_stop_count++;
        u->clear_timer_active = false;
    } else {
        u->below_stop_count = 0;
        if (u->distance_cm >= CLEAR_DIST_CM) {
            if (!u->clear_timer_active) {
                u->clear_timer_active = true;
                u->clear_since_ms = now_ms;
            }
        } else {
            u->clear_timer_active = false;
        }
    }
    return true;
}

static inline bool ultrasonic_obstacle_detected(const UltrasonicSensor *u) {
    return u->below_stop_count >= OBSTACLE_CONFIRM_COUNT;
}

static inline bool ultrasonic_obstacle_cleared(const UltrasonicSensor *u, uint32_t now_ms) {
    if (!u->clear_timer_active) return false;
    return (uint32_t)(now_ms - u->clear_since_ms) >= CLEAR_DEBOUNCE_MS;
}
