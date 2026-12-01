#pragma once
/**
 * @file fork_servo.h
 * @brief Conflict-free 50 Hz SG90 / MG90S Fork Servo Controller
 *
 * Why dedicated 50 Hz frame pulsing instead of AmebaServo / analogWrite?
 * On Realtek AmebaD / AmebaDplus, hardware PWM channels share a single timer
 * auto-reload period. Changing a shared channel to 50 Hz (20,000 us) alters
 * motor PWM channels on the same timer group. By generating exact microsecond
 * 500-2400 us pulses once every 20 ms during fork actuation (when the car is
 * stopped at a rack/station), the servo gets jitter-free 1 us resolution with
 * zero timer conflict, and optionally detaches afterward to prevent servo buzz.
 */

#include "hal_platform.h"

typedef struct {
    int      angle_deg;
    int      pulse_us;
    bool     is_up;
    bool     pulsing_active;
    uint32_t last_frame_ms;
    uint32_t detach_at_ms;
} ForkServo;

static inline int fork_angle_to_pulse_us(int angle_deg) {
    if (angle_deg < 0)   angle_deg = 0;
    if (angle_deg > 180) angle_deg = 180;
    return SERVO_MIN_PULSE_US +
           ((SERVO_MAX_PULSE_US - SERVO_MIN_PULSE_US) * angle_deg) / 180;
}

static inline void fork_servo_set_angle(ForkServo *s, int angle_deg, uint32_t hold_ms) {
    s->angle_deg      = angle_deg;
    s->pulse_us       = fork_angle_to_pulse_us(angle_deg);
    s->pulsing_active = true;
    s->detach_at_ms   = hal_millis() + hold_ms;
}

static inline void fork_servo_init(ForkServo *s) {
    memset(s, 0, sizeof(*s));
    hal_gpio_out(PIN_FORK_SERVO, 0);
    s->is_up = false;
    fork_servo_set_angle(s, SERVO_DOWN_ANGLE_DEG, 600U);
}

static inline void fork_servo_lift(ForkServo *s) {
    s->is_up = true;
    fork_servo_set_angle(s, SERVO_UP_ANGLE_DEG, LIFT_SETTLE_MS + 200U);
}

static inline void fork_servo_lower(ForkServo *s) {
    s->is_up = false;
    fork_servo_set_angle(s, SERVO_DOWN_ANGLE_DEG, LOWER_SERVO_MS + 200U);
}

static inline const char *fork_servo_state_str(const ForkServo *s) {
    return s->is_up ? "UP" : "DOWN";
}

// Call every loop tick; emits one 500-2400 us pulse every 20 ms (50 Hz) while active
static inline void fork_servo_tick(ForkServo *s, uint32_t now_ms) {
    if (!s->pulsing_active || PIN_FORK_SERVO < 0) return;

#if SERVO_IDLE_DETACH
    if ((int32_t)(now_ms - s->detach_at_ms) >= 0) {
        hal_gpio_write(PIN_FORK_SERVO, 0);
        s->pulsing_active = false;
        return;
    }
#endif

    if ((uint32_t)(now_ms - s->last_frame_ms) >= 20U) {
        s->last_frame_ms = now_ms;
        hal_gpio_write(PIN_FORK_SERVO, 1);
        hal_delay_us((uint32_t)s->pulse_us);
        hal_gpio_write(PIN_FORK_SERVO, 0);
    }
}
