#pragma once
/**
 * @file motors.h
 * @brief Non-blocking Dual Motor Driver (4-pin L298N 4WD mode + 6-pin TB6612FNG PWM mode)
 *
 * Supports:
 *  - MOTOR_USE_PWM_PINS == 0 (default): 4-pin L298N mode (IN1..IN4 on PB20, PB21, PA8, PA12)
 *    with non-blocking 50 Hz (20 ms period) software PWM updated every tick, matching
 *    the exact proven 4WD pulse profile from BW20_Test (70% cruise, 82% curve, 100% pivot).
 *  - MOTOR_USE_PWM_PINS == 1: 6-pin TB6612FNG (or L298N ENA/ENB) with 5 kHz hardware PWM
 *    on PWMA (PA28) and PWMB (PA29) [USB disabled]; STBY tied high to 3.3V.
 */

#include "hal_platform.h"

#define MOTOR_HW_PWM_PERIOD_US  200     // 5 kHz hardware PWM when MOTOR_USE_PWM_PINS == 1
#define MOTOR_SW_PWM_FRAME_MS   20U     // 50 Hz (20 ms) frame when MOTOR_USE_PWM_PINS == 0

typedef struct {
    int16_t cmd_left;     // -255 .. +255
    int16_t cmd_right;    // -255 .. +255
    bool    braked;
    HalPwmChannel pwm_a;
    HalPwmChannel pwm_b;
} MotorController;

static inline int16_t motors_clamp255(int32_t v) {
    if (v > 255) return 255;
    if (v < -255) return -255;
    return (int16_t)v;
}

static inline void motors_write_dir_raw(int a1, int a2, int b1, int b2) {
    hal_gpio_write(PIN_MOTOR_AIN1, a1);
    hal_gpio_write(PIN_MOTOR_AIN2, a2);
    hal_gpio_write(PIN_MOTOR_BIN1, b1);
    hal_gpio_write(PIN_MOTOR_BIN2, b2);
}

static inline void motors_init(MotorController *m) {
    memset(m, 0, sizeof(*m));
    m->braked = true;

    hal_gpio_out(PIN_MOTOR_AIN1, 0);
    hal_gpio_out(PIN_MOTOR_AIN2, 0);
    hal_gpio_out(PIN_MOTOR_BIN1, 0);
    hal_gpio_out(PIN_MOTOR_BIN2, 0);

#if MOTOR_USE_PWM_PINS
    hal_pwm_init(&m->pwm_a, PIN_MOTOR_PWMA, 0, MOTOR_HW_PWM_PERIOD_US);
    hal_pwm_init(&m->pwm_b, PIN_MOTOR_PWMB, 1, MOTOR_HW_PWM_PERIOD_US);
#endif
}

static inline void motors_brake(MotorController *m) {
    m->cmd_left  = 0;
    m->cmd_right = 0;
    m->braked    = true;
#if MOTOR_USE_PWM_PINS
    // TB6612FNG truth table: AIN1=1, AIN2=1 (or PWMA=0) = Short Brake
    motors_write_dir_raw(1, 1, 1, 1);
    hal_pwm_write_duty(&m->pwm_a, 0.0f, MOTOR_HW_PWM_PERIOD_US);
    hal_pwm_write_duty(&m->pwm_b, 0.0f, MOTOR_HW_PWM_PERIOD_US);
#else
    // L298N with ENA/ENB jumpers ON: IN1=0, IN2=0 = Fast Motor Stop (active brake)
    motors_write_dir_raw(0, 0, 0, 0);
#endif
}

static inline void motors_set(MotorController *m, int16_t left_pwm, int16_t right_pwm) {
    int32_t l = (int32_t)((float)left_pwm  * LEFT_MOTOR_TRIM);
    int32_t r = (int32_t)((float)right_pwm * RIGHT_MOTOR_TRIM);
#if INVERT_LEFT_MOTOR
    l = -l;
#endif
#if INVERT_RIGHT_MOTOR
    r = -r;
#endif
    m->cmd_left  = motors_clamp255(l);
    m->cmd_right = motors_clamp255(r);
    m->braked    = (m->cmd_left == 0 && m->cmd_right == 0);

#if MOTOR_USE_PWM_PINS
    int a1 = (m->cmd_left > 0)  ? 1 : 0;
    int a2 = (m->cmd_left < 0)  ? 1 : 0;
    int b1 = (m->cmd_right > 0) ? 1 : 0;
    int b2 = (m->cmd_right < 0) ? 1 : 0;
    motors_write_dir_raw(a1, a2, b1, b2);

    float da = (float)(m->cmd_left  < 0 ? -m->cmd_left  : m->cmd_left)  / 255.0f;
    float db = (float)(m->cmd_right < 0 ? -m->cmd_right : m->cmd_right) / 255.0f;
    hal_pwm_write_duty(&m->pwm_a, da, MOTOR_HW_PWM_PERIOD_US);
    hal_pwm_write_duty(&m->pwm_b, db, MOTOR_HW_PWM_PERIOD_US);
#endif
}

// Non-blocking 1 ms tick: modulates IN1..IN4 over a 20 ms (50 Hz) frame in 4-pin L298N mode
static inline void motors_tick(MotorController *m, uint32_t now_ms) {
#if MOTOR_USE_PWM_PINS
    (void)m;
    (void)now_ms;
#else
    if (m->braked) {
        motors_write_dir_raw(0, 0, 0, 0);
        return;
    }
    uint32_t phase_ms = now_ms % MOTOR_SW_PWM_FRAME_MS; // 0 .. 19 ms

    uint32_t mag_l = (uint32_t)(m->cmd_left  < 0 ? -m->cmd_left  : m->cmd_left);
    uint32_t mag_r = (uint32_t)(m->cmd_right < 0 ? -m->cmd_right : m->cmd_right);
    uint32_t on_l_ms = (mag_l * MOTOR_SW_PWM_FRAME_MS + 127U) / 255U;
    uint32_t on_r_ms = (mag_r * MOTOR_SW_PWM_FRAME_MS + 127U) / 255U;

    int a1 = 0, a2 = 0, b1 = 0, b2 = 0;
    if (phase_ms < on_l_ms) {
        a1 = (m->cmd_left > 0) ? 1 : 0;
        a2 = (m->cmd_left < 0) ? 1 : 0;
    }
    if (phase_ms < on_r_ms) {
        b1 = (m->cmd_right > 0) ? 1 : 0;
        b2 = (m->cmd_right < 0) ? 1 : 0;
    }
    motors_write_dir_raw(a1, a2, b1, b2);
#endif
}

// Convenience helpers for turns & bench tests
static inline void motors_pivot_left(MotorController *m, int16_t pwm) {
    motors_set(m, -pwm, pwm);
}

static inline void motors_pivot_right(MotorController *m, int16_t pwm) {
    motors_set(m, pwm, -pwm);
}
