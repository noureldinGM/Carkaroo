#pragma once
/**
 * @file line_pid.h
 * @brief 3-Sensor / 5-Sensor IR Line Follower PID + Debounced Straight Black Line Detector
 *
 * Features:
 *  - Supports Roo's 3-sensor MH-B array (PB17, PA27, PB18) AND 5-sensor TCRT5000 arrays.
 *  - Detects straight perpendicular black stop/junction lines ([B B B] on 3 sensors,
 *    or cross/T/stop-bar on 5 sensors) with a 3-stage state machine (Confirm -> WaitClear
 *    -> Cooldown) so a single black cross-line is NEVER counted twice!
 *  - Computes PID differential motor speeds with 4WD full-torque corner pivot assist.
 *  - Tracks continuous off-line duration to enforce LINE_LOST_TIMEOUT_MS safety stop.
 */

#include "hal_platform.h"

typedef enum {
    JUNC_ARMED = 0,
    JUNC_WAIT_CLEAR = 1,
    JUNC_COOLDOWN = 2
} JunctionDetectState;

typedef enum {
    IR_RECOVER_AUTO    = 0,
    IR_RECOVER_ON_NODE = 1,
    IR_RECOVER_ON_LINE = 2,
    IR_RECOVER_LEFT    = 3,
    IR_RECOVER_RIGHT   = 4,
    IR_RECOVER_LOST    = 5
} IrRecoveryMode;

typedef struct {
    int      black_level;           // 1 = HIGH on black tape, 0 = LOW on black tape
    uint8_t  b[5];                  // Normalized sensor flags (1 = on BLACK, 0 = on WHITE)
    uint8_t  active_count;          // How many sensors currently see BLACK

    // PID state
    float    kp;
    float    ki;
    float    kd;
    float    error;                 // Weighted position error (-2.0 = far left .. +2.0 = far right)
    float    prev_error;
    float    integral;
    int8_t   last_dir;              // -1 = line last seen left, +1 = right, 0 = center
    uint32_t last_pid_ms;

    // Straight black cross-line ([B B B]) junction/stop-marker state machine
    JunctionDetectState junc_state;
    uint32_t junc_timer_ms;
    uint32_t junc_cooldown_until_ms;
    bool     raw_junction;

    // Line-lost tracking
    bool     line_visible;
    uint32_t line_lost_since_ms;
} LinePidTracker;

static inline void line_pid_init(LinePidTracker *t) {
    memset(t, 0, sizeof(*t));
    t->black_level = IR_BLACK_LEVEL;
    t->kp = PID_KP;
    t->ki = PID_KI;
    t->kd = PID_KD;
    t->junc_state = JUNC_ARMED;

#if IR_SENSOR_COUNT == 5
    hal_gpio_in(PIN_IR_S1_FAR_LEFT, false);
    hal_gpio_in(PIN_IR_S5_FAR_RIGHT, false);
#endif
    hal_gpio_in(PIN_IR_S2_LEFT, false);
    hal_gpio_in(PIN_IR_S3_CENTER, false);
    hal_gpio_in(PIN_IR_S4_RIGHT, false);
}

static inline void line_pid_reset_control(LinePidTracker *t, uint32_t now_ms) {
    t->error = 0.0f;
    t->prev_error = 0.0f;
    t->integral = 0.0f;
    t->last_dir = 0;
    t->last_pid_ms = now_ms;
    t->line_visible = true;
    t->line_lost_since_ms = now_ms;
}

// Disarm junction detector right after departing a stop bar or finishing a turn
// so the black cross-line currently under the sensors is not double-counted.
static inline void line_pid_disarm_junction(LinePidTracker *t, uint32_t now_ms, uint32_t cooldown_ms) {
    t->junc_state = JUNC_WAIT_CLEAR;
    t->junc_timer_ms = 0;
    t->junc_cooldown_until_ms = now_ms + cooldown_ms;
}

static inline uint8_t line_pid_read_bit(int pin, int black_level);
static inline bool line_pid_sample(LinePidTracker *t, uint32_t now_ms);

// Apply operator-reported IR state & optional polarity override during mid-lap recovery
static inline void line_pid_apply_recovery(
    LinePidTracker *t, uint32_t now_ms, IrRecoveryMode mode, int black_level_override)
{
    if (black_level_override == 0 || black_level_override == 1) {
        t->black_level = black_level_override;
    }
    line_pid_reset_control(t, now_ms);

    if (mode == IR_RECOVER_LEFT) {
        t->last_dir = -1;
        t->error = -1.0f;
    } else if (mode == IR_RECOVER_RIGHT) {
        t->last_dir = +1;
        t->error = +1.0f;
    } else {
        t->last_dir = 0;
    }

    if (mode == IR_RECOVER_ON_NODE) {
        line_pid_disarm_junction(t, now_ms, JUNCTION_COOLDOWN_MS);
    } else if (mode == IR_RECOVER_ON_LINE || mode == IR_RECOVER_LEFT ||
               mode == IR_RECOVER_RIGHT || mode == IR_RECOVER_LOST) {
        // Between nodes on the line: arm immediately so a nearby upcoming junction isn't skipped
        t->junc_state = JUNC_ARMED;
        t->junc_timer_ms = 0;
        t->junc_cooldown_until_ms = 0;
    } else {
        // IR_RECOVER_AUTO: inspect live hardware sensors
        t->junc_state = JUNC_ARMED;
        t->junc_timer_ms = 0;
        t->junc_cooldown_until_ms = 0;
        line_pid_sample(t, now_ms);
        if (t->raw_junction) {
            line_pid_disarm_junction(t, now_ms, JUNCTION_COOLDOWN_MS);
        }
    }
}

static inline uint8_t line_pid_read_bit(int pin, int black_level) {
    int raw = hal_gpio_read(pin) ? 1 : 0;
    return (raw == black_level) ? 1U : 0U;
}

// Sample IR array; returns true ONLY on the rising confirmed edge of a [B B B] node marker
static inline bool line_pid_sample(LinePidTracker *t, uint32_t now_ms) {
#if IR_SENSOR_COUNT == 5
    t->b[0] = line_pid_read_bit(PIN_IR_S1_FAR_LEFT,  t->black_level);
    t->b[1] = line_pid_read_bit(PIN_IR_S2_LEFT,      t->black_level);
    t->b[2] = line_pid_read_bit(PIN_IR_S3_CENTER,    t->black_level);
    t->b[3] = line_pid_read_bit(PIN_IR_S4_RIGHT,     t->black_level);
    t->b[4] = line_pid_read_bit(PIN_IR_S5_FAR_RIGHT, t->black_level);
    t->active_count = (uint8_t)(t->b[0] + t->b[1] + t->b[2] + t->b[3] + t->b[4]);

    bool all5   = (t->active_count == 5);
    bool outer2 = (t->b[0] && t->b[4] && (t->b[1] || t->b[2] || t->b[3]));
  #if DETECT_SIDE_T_5CH
    bool leftT  = (t->b[0] && t->b[1] && t->b[2]);
    bool rightT = (t->b[2] && t->b[3] && t->b[4]);
    t->raw_junction = (all5 || outer2 || leftT || rightT);
  #else
    t->raw_junction = (all5 || outer2);
  #endif
#else
    // 3-Sensor MH-B Configuration: b[1]=Left (PB17), b[2]=Center (PA27), b[3]=Right (PB18)
    t->b[0] = 0;
    t->b[1] = line_pid_read_bit(PIN_IR_S2_LEFT,   t->black_level);
    t->b[2] = line_pid_read_bit(PIN_IR_S3_CENTER, t->black_level);
    t->b[3] = line_pid_read_bit(PIN_IR_S4_RIGHT,  t->black_level);
    t->b[4] = 0;
    t->active_count = (uint8_t)(t->b[1] + t->b[2] + t->b[3]);

    // Straight black perpendicular marker across all 3 sensors: [B B B]
    t->raw_junction = (t->b[1] && t->b[2] && t->b[3]);
#endif

    // Track line visibility & lost timer
    if (t->active_count > 0) {
        t->line_visible = true;
        t->line_lost_since_ms = now_ms;

        // Weighted error: negative = line is to the LEFT, positive = line is to the RIGHT
        static const float weights[5] = {-2.0f, -1.0f, 0.0f, +1.0f, +2.0f};
        float sum = 0.0f;
        for (int i = 0; i < 5; ++i) {
            if (t->b[i]) sum += weights[i];
        }
        if (!t->raw_junction) {
            t->error = sum / (float)t->active_count;
            if (t->error < -0.25f)      t->last_dir = -1;
            else if (t->error > 0.25f)  t->last_dir = +1;
            else                        t->last_dir = 0;
        } else {
            // Across a perpendicular [B B B] line, keep straight heading
            t->error = 0.0f;
        }
    } else {
        if (t->line_visible) {
            t->line_visible = false;
            t->line_lost_since_ms = now_ms;
        }
        // Hold error toward last seen side so car recovers from brief corner overshoot
        if (t->last_dir < 0)      t->error = -2.0f;
        else if (t->last_dir > 0) t->error = +2.0f;
        else                      t->error = 0.0f;
    }

    // 3-Stage Junction / Stop-Marker Debounce State Machine
    bool triggered = false;
    switch (t->junc_state) {
    case JUNC_ARMED:
        if (t->raw_junction) {
            if (t->junc_timer_ms == 0) {
                t->junc_timer_ms = now_ms ? now_ms : 1U;
            } else {
                uint32_t start = t->junc_timer_ms;
                if ((uint32_t)(now_ms - start) >= JUNCTION_CONFIRM_MS) {
                    triggered = true;
                    t->junc_state = JUNC_WAIT_CLEAR;
                    t->junc_timer_ms = 0;
                    t->junc_cooldown_until_ms = now_ms + JUNCTION_COOLDOWN_MS;
                }
            }
        } else {
            t->junc_timer_ms = 0;
        }
        break;

    case JUNC_WAIT_CLEAR:
        // Wait until the sensors leave the perpendicular [B B B] line
        if (!t->raw_junction) {
            if (t->junc_timer_ms == 0) {
                t->junc_timer_ms = now_ms ? now_ms : 1U;
            } else if ((uint32_t)(now_ms - t->junc_timer_ms) >= JUNCTION_CLEAR_MS) {
                t->junc_state = JUNC_COOLDOWN;
                t->junc_timer_ms = 0;
                if ((int32_t)(now_ms - t->junc_cooldown_until_ms) > 0) {
                    t->junc_cooldown_until_ms = now_ms + JUNCTION_COOLDOWN_MS;
                }
            }
        } else {
            t->junc_timer_ms = 0;
        }
        break;

    case JUNC_COOLDOWN:
        if (t->raw_junction) {
            // Still touching edge of intersection; extend clear check
            t->junc_state = JUNC_WAIT_CLEAR;
            t->junc_timer_ms = 0;
        } else if ((int32_t)(now_ms - t->junc_cooldown_until_ms) >= 0) {
            t->junc_state = JUNC_ARMED;
            t->junc_timer_ms = 0;
        }
        break;
    }

    return triggered;
}

static inline bool line_pid_is_line_lost(const LinePidTracker *t, uint32_t now_ms) {
    if (t->line_visible) return false;
    return (uint32_t)(now_ms - t->line_lost_since_ms) >= LINE_LOST_TIMEOUT_MS;
}

// Compute left/right motor PWM (-255..+255) for smooth PID + 4WD corner torque assist
static inline void line_pid_compute_motors(
    LinePidTracker *t, uint32_t now_ms, int16_t *out_left, int16_t *out_right)
{
    uint32_t dt_ms = (t->last_pid_ms == 0) ? 5U : (now_ms - t->last_pid_ms);
    if (dt_ms == 0) dt_ms = 1U;
    if (dt_ms > 100U) dt_ms = 100U;
    t->last_pid_ms = now_ms;
    float dt_s = (float)dt_ms * 0.001f;

    // All white (brief corner overshoot < LINE_LOST_TIMEOUT_MS): recover in last_dir
    if (!t->line_visible) {
        if (t->last_dir < 0) {
            *out_left  = -SPEED_SHARP_PIVOT_PWM;
            *out_right = +SPEED_SHARP_PIVOT_PWM;
        } else if (t->last_dir > 0) {
            *out_left  = +SPEED_SHARP_PIVOT_PWM;
            *out_right = -SPEED_SHARP_PIVOT_PWM;
        } else {
            *out_left  = SPEED_BASE_PWM;
            *out_right = SPEED_BASE_PWM;
        }
        return;
    }

#if ENABLE_4WD_CORNER_ASSIST
    // 4WD Tire-Scrub Assist (proven on Roo's 4WD chassis):
    // When ONLY an outer sensor sees black ([B . .] or [. . B]), apply full-torque
    // tank pivot so 4WD lateral tire friction never causes the car to miss a corner.
    bool sharp_left  = (!t->b[2] && (t->b[0] || t->b[1]) && !t->b[3] && !t->b[4]);
    bool sharp_right = (!t->b[2] && !t->b[0] && !t->b[1] && (t->b[3] || t->b[4]));
    if (sharp_left) {
        t->prev_error = t->error;
        *out_left  = -SPEED_SHARP_PIVOT_PWM;
        *out_right = +SPEED_SHARP_PIVOT_PWM;
        return;
    }
    if (sharp_right) {
        t->prev_error = t->error;
        *out_left  = +SPEED_SHARP_PIVOT_PWM;
        *out_right = -SPEED_SHARP_PIVOT_PWM;
        return;
    }

    // Gentle drift ([B B .] or [. B B] in 3-sensor mode): smooth curve pivot
    if (IR_SENSOR_COUNT == 3) {
        if (t->b[1] && t->b[2] && !t->b[3]) {
            t->prev_error = t->error;
            *out_left  = -SPEED_CURVE_PWM;
            *out_right = +SPEED_CURVE_PWM;
            return;
        }
        if (!t->b[1] && t->b[2] && t->b[3]) {
            t->prev_error = t->error;
            *out_left  = +SPEED_CURVE_PWM;
            *out_right = -SPEED_CURVE_PWM;
            return;
        }
    }
#endif

    // Standard PID differential steering around SPEED_BASE_PWM
    t->integral += t->error * dt_s;
    if (t->integral >  PID_INTEGRAL_LIMIT) t->integral =  PID_INTEGRAL_LIMIT;
    if (t->integral < -PID_INTEGRAL_LIMIT) t->integral = -PID_INTEGRAL_LIMIT;

    float deriv = (t->error - t->prev_error) / dt_s;
    t->prev_error = t->error;

    // error < 0 means line is LEFT -> slow left wheel, speed up right wheel
    float corr = t->kp * t->error + t->ki * t->integral + t->kd * deriv;
    int32_t left  = (int32_t)((float)SPEED_BASE_PWM + corr);
    int32_t right = (int32_t)((float)SPEED_BASE_PWM - corr);

    if (left  >  SPEED_MAX_PWM) left  =  SPEED_MAX_PWM;
    if (left  < -SPEED_MAX_PWM) left  = -SPEED_MAX_PWM;
    if (right >  SPEED_MAX_PWM) right =  SPEED_MAX_PWM;
    if (right < -SPEED_MAX_PWM) right = -SPEED_MAX_PWM;

    *out_left  = (int16_t)left;
    *out_right = (int16_t)right;
}

static inline bool line_pid_center_on_black(const LinePidTracker *t) {
    return t->b[2] != 0;
}
