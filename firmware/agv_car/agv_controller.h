#pragma once
/**
 * @file agv_controller.h
 * @brief Complete Non-Blocking AGV Car State Machine (100% Parity with sim_devices.py)
 *
 * State machine states (docs/protocol.md):
 *   IDLE, DRIVING, LIFTING, LOWERING, BLOCKED, CHARGING, ERROR
 *
 * Exact execution flow:
 *  1. Receives `task` (Leg 0 -> LIFT, Leg 1 -> LOWER) or `charge` (Leg 0 -> CHARGE).
 *     Deduplicates repeated QoS 1 deliveries by `task_id`.
 *  2. Executes `commands[0]` immediately to depart current node/spur:
 *       - STRAIGHT : disarms junction detector so current black stop bar is skipped, follows line
 *       - LEFT/RIGHT: pivots 90 deg at full 4WD torque until center IR sensor captures branch
 *       - UTURN    : spins 180 deg around itself until center IR sensor locks back onto track!
 *       - STOP     : already at destination -> immediately runs leg action
 *  3. Follows line with PID + 4WD corner assist while sampling ultrasonic at 20 Hz.
 *  4. Each confirmed perpendicular straight black line ([B B B]):
 *       - Increments `node_index` (1, 2, ...), publishes QoS 1 `{"type":"node", ...}`,
 *         and runs `commands[node_index]`.
 *       - When `commands[node_index] == "STOP"`: brakes immediately on the [B B B] line,
 *         runs LIFT / LOWER / CHARGE, publishes QoS 1 `{"type":"done", ...}` so the Carkroo
 *         website records arrival, then immediately starts Leg 1 ("UTURN" back onto track)
 *         or returns to IDLE ready for the next task!
 *  5. Obstacle (< 15 cm): brakes -> `BLOCKED` -> publishes `obstacle`.
 *     - If cleared (>= 18 cm for 500 ms): publishes `clear` once, waits for `resume`.
 *     - If `reroute` arrives: replaces leg commands, executes `commands[0]` (`UTURN` on
 *       the blocked line), drives back to previous junction (`node_index = 1`), and continues!
 *  6. Critical 3000 ms Failsafe: if `DRIVING` and Wi-Fi/MQTT stays disconnected > 3000 ms,
 *     immediately brakes motors!
 */

#include "motors.h"
#include "line_pid.h"
#include "fork_servo.h"
#include "ultrasonic.h"
#include "battery.h"
#include "mqtt_protocol.h"

typedef enum {
    AGV_STATE_IDLE     = 0,
    AGV_STATE_DRIVING  = 1,
    AGV_STATE_LIFTING  = 2,
    AGV_STATE_LOWERING = 3,
    AGV_STATE_BLOCKED  = 4,
    AGV_STATE_CHARGING = 5,
    AGV_STATE_ERROR    = 6
} AgvState;

typedef enum {
    DRV_FOLLOW_LINE  = 0,
    DRV_TURN_CREEP   = 1,
    DRV_TURN_SPIN    = 2,
    DRV_TURN_SETTLE  = 3
} DrivingSubPhase;

typedef enum {
    LOWER_SUB_SERVO  = 0,
    LOWER_SUB_BACKUP = 1,
    LOWER_SUB_SETTLE = 2
} LowerSubPhase;

typedef void (*AgvConfigCallback)(const ParsedCarCommand *cmd, void *ctx);

typedef struct {
    MotorController  motors;
    LinePidTracker   line;
    ForkServo        fork;
    UltrasonicSensor sonar;
    BatteryMonitor   battery;
    MqttAgvClient    mqtt;

    AgvState         state;
    DrivingSubPhase  drv_phase;
    LowerSubPhase    lower_phase;

    // Active job state
    bool             is_charge_job;
    int32_t          task_id;               // -1 when none (serialized as JSON null)
    int32_t          last_accepted_task_id; // QoS 1 duplicate task suppression
    uint32_t         last_accepted_task_ms;
    int32_t          leg;                   // -1 when none (serialized as JSON null)
    uint8_t          num_legs;
    TaskLegSpec      legs[MAX_TASK_LEGS];
    char             material[8];
    int32_t          node_index;
    uint8_t          cmd_idx;

    // Turn execution tracking
    DriveTurnCmd     active_turn_cmd;
    uint32_t         phase_start_ms;
    uint32_t         turn_creep_dur_ms;
    uint32_t         turn_blind_dur_ms;
    uint32_t         white_since_ms;
    bool             left_old_line;

    // Obstacle / clear / resume tracking
    bool             clear_event_sent;
    bool             resume_granted;

    // Status & safety timers
    uint32_t         last_status_pub_ms;
    uint32_t         broker_lost_since_ms;
    bool             broker_was_connected;
    bool             local_manual_mode;     // True during `car go` / `car uturn` bench tests
    char             last_error_reason[64];

    // Optional wireless config callback (MQTT {"type":"config", ...})
    AgvConfigCallback on_config;
    void             *on_config_ctx;
} AgvCar;

static inline const char *agv_state_str(AgvState s) {
    switch (s) {
    case AGV_STATE_IDLE:     return "IDLE";
    case AGV_STATE_DRIVING:  return "DRIVING";
    case AGV_STATE_LIFTING:  return "LIFTING";
    case AGV_STATE_LOWERING: return "LOWERING";
    case AGV_STATE_BLOCKED:  return "BLOCKED";
    case AGV_STATE_CHARGING: return "CHARGING";
    case AGV_STATE_ERROR:    return "ERROR";
    default:                 return "ERROR";
    }
}

static inline void agv_publish_status_now(AgvCar *car, uint32_t now_ms) {
    if (!mqtt_client_is_ready(&car->mqtt)) return;

    char tid_buf[16];
    char leg_buf[16];
    if (car->task_id >= 0) snprintf(tid_buf, sizeof(tid_buf), "%ld", (long)car->task_id);
    else                   strcpy(tid_buf, "null");

    if (car->leg >= 0)     snprintf(leg_buf, sizeof(leg_buf), "%ld", (long)car->leg);
    else                   strcpy(leg_buf, "null");

    int bat_x10 = (int)(car->battery.percent * 10.0f + 0.5f);
    char json[256];
    snprintf(json, sizeof(json),
             "{\"state\":\"%s\",\"battery\":%d.%d,\"task_id\":%s,"
             "\"leg\":%s,\"node_index\":%ld,\"fork\":\"%s\","
             "\"ir\":[%u,%u,%u],\"black_level\":%d}",
             agv_state_str(car->state),
             bat_x10 / 10, bat_x10 % 10,
             tid_buf,
             leg_buf,
             (long)car->node_index,
             fork_servo_state_str(&car->fork),
             (unsigned)(car->line.b[1] ? 1U : 0U),
             (unsigned)(car->line.b[2] ? 1U : 0U),
             (unsigned)(car->line.b[3] ? 1U : 0U),
             car->line.black_level ? 1 : 0);

    if (mqtt_publish_status(&car->mqtt, json)) {
        car->last_status_pub_ms = now_ms;
    }
}

static inline void agv_emit_node_event(AgvCar *car) {
    char json[128];
    snprintf(json, sizeof(json),
             "{\"type\":\"node\",\"task_id\":%ld,\"leg\":%ld,\"node_index\":%ld}",
             (long)car->task_id, (long)car->leg, (long)car->node_index);
    mqtt_enqueue_event_qos1(&car->mqtt, json);
    hal_log("[AGV] Node reached -> %s\r\n", json);
}

static inline void agv_emit_done_event(AgvCar *car, const TaskLegSpec *ls) {
    char json[192];
    if (ls->action == LEG_ACTION_CHARGE) {
        snprintf(json, sizeof(json),
                 "{\"type\":\"done\",\"task_id\":%ld,\"leg\":0,\"node\":\"%s\",\"action\":\"CHARGE\"}",
                 (long)car->task_id, ls->to_node);
    } else {
        snprintf(json, sizeof(json),
                 "{\"type\":\"done\",\"task_id\":%ld,\"leg\":%ld,\"node\":\"%s\","
                 "\"action\":\"%s\",\"material\":\"%s\"}",
                 (long)car->task_id, (long)car->leg, ls->to_node,
                 leg_action_name(ls->action), car->material);
    }
    mqtt_enqueue_event_qos1(&car->mqtt, json);
    hal_log("[AGV] Leg done -> %s\r\n", json);
}

static inline void agv_emit_obstacle_event(AgvCar *car, float dist_cm) {
    int d_int = (int)(dist_cm + 0.5f);
    char json[160];
    snprintf(json, sizeof(json),
             "{\"type\":\"obstacle\",\"task_id\":%ld,\"leg\":%ld,"
             "\"distance_cm\":%d,\"after_node_index\":%ld}",
             (long)car->task_id, (long)car->leg, d_int, (long)car->node_index);
    mqtt_enqueue_event_qos1(&car->mqtt, json);
    hal_log("[AGV] Obstacle -> %s\r\n", json);
}

static inline void agv_emit_clear_event(AgvCar *car) {
    char json[96];
    snprintf(json, sizeof(json),
             "{\"type\":\"clear\",\"task_id\":%ld}", (long)car->task_id);
    mqtt_enqueue_event_qos1(&car->mqtt, json);
    hal_log("[AGV] Obstacle cleared -> %s\r\n", json);
}

static inline void agv_enter_error(AgvCar *car, uint32_t now_ms, const char *reason) {
    motors_brake(&car->motors);
    car->local_manual_mode = false;
    car->state = AGV_STATE_ERROR;
    strncpy(car->last_error_reason, reason ? reason : "unknown", sizeof(car->last_error_reason) - 1);
    car->last_error_reason[sizeof(car->last_error_reason) - 1] = '\0';

    char tid_buf[16];
    if (car->task_id >= 0) snprintf(tid_buf, sizeof(tid_buf), "%ld", (long)car->task_id);
    else                   strcpy(tid_buf, "null");

    char json[200];
    snprintf(json, sizeof(json),
             "{\"type\":\"error\",\"task_id\":%s,\"reason\":\"%s\"}",
             tid_buf, reason);
    mqtt_enqueue_event_qos1(&car->mqtt, json);
    agv_publish_status_now(car, now_ms);
    hal_log("[AGV] ERROR: %s\r\n", reason);
}

// Begin arrival action at a "STOP" command ([B B B] destination reached!)
static inline void agv_begin_stop_action(AgvCar *car, uint32_t now_ms) {
    motors_brake(&car->motors);
    const TaskLegSpec *ls = &car->legs[car->leg];

    if (ls->action == LEG_ACTION_CHARGE) {
        agv_emit_done_event(car, ls);
        car->task_id = -1;
        car->leg = -1;
        car->state = AGV_STATE_CHARGING;
        car->phase_start_ms = now_ms;
        agv_publish_status_now(car, now_ms);
        return;
    }

    if (ls->action == LEG_ACTION_LIFT) {
        car->state = AGV_STATE_LIFTING;
        car->phase_start_ms = now_ms;
        fork_servo_lift(&car->fork);
        agv_publish_status_now(car, now_ms);
        return;
    }

    // LEG_ACTION_LOWER (station drop-off)
    car->state = AGV_STATE_LOWERING;
    car->lower_phase = LOWER_SUB_SERVO;
    car->phase_start_ms = now_ms;
    fork_servo_lower(&car->fork);
    agv_publish_status_now(car, now_ms);
}

// Execute a single navigation command (either at leg start `commands[0]` or at a junction)
static inline void agv_execute_drive_cmd(
    AgvCar *car, DriveTurnCmd cmd, bool at_junction, uint32_t now_ms)
{
    if (cmd == DRIVE_CMD_STOP) {
        agv_begin_stop_action(car, now_ms);
        return;
    }

    car->state = AGV_STATE_DRIVING;

    if (cmd == DRIVE_CMD_STRAIGHT) {
        car->drv_phase = DRV_FOLLOW_LINE;
        line_pid_reset_control(&car->line, now_ms);
        line_pid_disarm_junction(&car->line, now_ms, JUNCTION_COOLDOWN_MS);
        return;
    }

    // LEFT, RIGHT, or UTURN (180-deg spin around itself until back on track!)
    car->active_turn_cmd   = cmd;
    car->turn_creep_dur_ms = (at_junction && cmd != DRIVE_CMD_UTURN) ? JUNCTION_CREEP_MS : DEPART_CREEP_MS;
    car->turn_blind_dur_ms = (cmd == DRIVE_CMD_UTURN) ? UTURN_BLIND_MS : TURN_90_BLIND_MS;
    car->white_since_ms    = 0;
    car->left_old_line     = false;
    car->phase_start_ms    = now_ms;

    if (car->turn_creep_dur_ms > 0) {
        car->drv_phase = DRV_TURN_CREEP;
        motors_set(&car->motors, SPEED_BASE_PWM, SPEED_BASE_PWM);
    } else {
        car->drv_phase = DRV_TURN_SPIN;
        int16_t sp = (cmd == DRIVE_CMD_UTURN) ? SPEED_UTURN_PWM : SPEED_TURN_90_PWM;
        if (cmd == DRIVE_CMD_LEFT) motors_pivot_left(&car->motors, sp);
        else                       motors_pivot_right(&car->motors, sp);
    }
}

static inline void agv_start_leg(AgvCar *car, uint8_t leg_idx, uint32_t now_ms) {
    car->leg = (int32_t)leg_idx;
    car->node_index = 0;
    car->cmd_idx = 0;
    car->clear_event_sent = false;
    car->resume_granted = false;

    DriveTurnCmd first = car->legs[leg_idx].commands[0];
    hal_log("[AGV] Starting task %ld leg %u -> %s (cmd[0]=%s, total=%u cmds)\r\n",
            (long)car->task_id, (unsigned)leg_idx, car->legs[leg_idx].to_node,
            drive_cmd_name(first), (unsigned)car->legs[leg_idx].num_commands);

    agv_execute_drive_cmd(car, first, false, now_ms);
    agv_publish_status_now(car, now_ms);
}

static inline IrRecoveryMode agv_parse_ir_recover_mode(const char *s) {
    if (!s || !s[0]) return IR_RECOVER_AUTO;
    if (strcmp(s, "on_node") == 0) return IR_RECOVER_ON_NODE;
    if (strcmp(s, "on_line") == 0) return IR_RECOVER_ON_LINE;
    if (strcmp(s, "left") == 0)    return IR_RECOVER_LEFT;
    if (strcmp(s, "right") == 0)   return IR_RECOVER_RIGHT;
    if (strcmp(s, "lost") == 0)    return IR_RECOVER_LOST;
    return IR_RECOVER_AUTO;
}

static inline void agv_on_mqtt_command(const ParsedCarCommand *cmd, void *ctx) {
    AgvCar *car = (AgvCar *)ctx;
    uint32_t now_ms = hal_millis();

    if (cmd->type == IN_MSG_RECOVER) {
        motors_brake(&car->motors);
        car->local_manual_mode = false;
        car->last_error_reason[0] = '\0';

        IrRecoveryMode ir_mode = agv_parse_ir_recover_mode(cmd->recover_ir_state);
        int blk_ov = cmd->has_black_level ? (int)cmd->recover_black_level : -1;

        if (cmd->recover_idle) {
            car->task_id = -1;
            car->leg = -1;
            car->node_index = 0;
            car->cmd_idx = 0;
            car->state = AGV_STATE_IDLE;
            line_pid_apply_recovery(&car->line, now_ms, ir_mode, blk_ov);
            agv_publish_status_now(car, now_ms);
            hal_log("[AGV] Recovered -> IDLE (ir=%s, black_lvl=%d)\r\n",
                    cmd->recover_ir_state[0] ? cmd->recover_ir_state : "auto",
                    car->line.black_level);
            return;
        }

        if (cmd->num_legs == 0) return;
        car->task_id               = cmd->task_id;
        car->last_accepted_task_id = cmd->task_id;
        car->last_accepted_task_ms = now_ms;
        if (cmd->material[0]) {
            strncpy(car->material, cmd->material, sizeof(car->material) - 1);
            car->material[sizeof(car->material) - 1] = '\0';
        }

        uint8_t active_leg = 0;
        if (cmd->num_legs >= 2) {
            car->num_legs = MAX_TASK_LEGS;
            memcpy(car->legs, cmd->legs, sizeof(car->legs));
            active_leg = (cmd->leg >= 0 && cmd->leg < (int32_t)MAX_TASK_LEGS) ? (uint8_t)cmd->leg : 0U;
        } else {
            uint8_t slot = (cmd->leg >= 0 && cmd->leg < (int32_t)MAX_TASK_LEGS) ? (uint8_t)cmd->leg : 0U;
            car->legs[slot] = cmd->legs[0];
            if (car->num_legs <= slot) {
                car->num_legs = (uint8_t)(slot + 1U);
            } else if (cmd->legs[0].action == LEG_ACTION_LOWER || cmd->legs[0].action == LEG_ACTION_CHARGE) {
                car->num_legs = (uint8_t)(slot + 1U);
            }
            active_leg = slot;
        }
        car->is_charge_job = (car->legs[active_leg].action == LEG_ACTION_CHARGE);
        car->leg = (int32_t)active_leg;
        car->node_index = 0;
        car->cmd_idx = 0;
        car->clear_event_sent = false;
        car->resume_granted = false;

        // Apply polarity before starting any turn/drive, then re-apply IR recovery state
        // after DRIVE_CMD_STRAIGHT so JUNC_ARMED & last_dir are preserved.
        if (blk_ov == 0 || blk_ov == 1) {
            car->line.black_level = blk_ov;
        }
        DriveTurnCmd first = car->legs[active_leg].commands[0];
        hal_log("[AGV] Recovering task %ld leg %u -> %s (cmd[0]=%s, ir=%s, black_lvl=%d)\r\n",
                (long)car->task_id, (unsigned)active_leg, car->legs[active_leg].to_node,
                drive_cmd_name(first),
                cmd->recover_ir_state[0] ? cmd->recover_ir_state : "auto",
                car->line.black_level);
        agv_execute_drive_cmd(car, first, false, now_ms);
        if (first == DRIVE_CMD_STRAIGHT) {
            line_pid_apply_recovery(&car->line, now_ms, ir_mode, blk_ov);
        }
        agv_publish_status_now(car, now_ms);
        return;
    }

    if (cmd->type == IN_MSG_CONFIG) {
        hal_log("[AGV] Received wireless CONFIG update via MQTT\r\n");
        if (car->state == AGV_STATE_DRIVING || car->state == AGV_STATE_LIFTING ||
            car->state == AGV_STATE_LOWERING) {
            motors_brake(&car->motors);
            car->local_manual_mode = false;
            car->task_id = -1;
            car->leg = -1;
            car->node_index = 0;
            car->state = AGV_STATE_IDLE;
        }
        if (car->on_config) {
            car->on_config(cmd, car->on_config_ctx);
        }
        return;
    }

    if (cmd->type == IN_MSG_STOP) {
        hal_log("[AGV] Received STOP -> braking and returning to IDLE\r\n");
        motors_brake(&car->motors);
        car->local_manual_mode = false;
        car->task_id = -1;
        car->last_accepted_task_id = -1;
        car->leg = -1;
        car->node_index = 0;
        car->state = AGV_STATE_IDLE;
        agv_publish_status_now(car, now_ms);
        return;
    }

    if (cmd->type == IN_MSG_TASK || cmd->type == IN_MSG_CHARGE) {
        // QoS 1 duplicate protection within redelivery window (reset across IDLE/reconnect
        // so restarting run_app.py with task_id=1 again never gets ignored)
        if (cmd->task_id == car->last_accepted_task_id &&
            (uint32_t)(now_ms - car->last_accepted_task_ms) < 10000U) {
            hal_log("[AGV] Ignored duplicate QoS 1 job task_id=%ld\r\n", (long)cmd->task_id);
            return;
        }
        if (car->state != AGV_STATE_IDLE) {
            hal_log("[AGV] Busy in state %s; ignoring new task_id=%ld\r\n",
                    agv_state_str(car->state), (long)cmd->task_id);
            return;
        }

        car->local_manual_mode     = false;
        car->last_accepted_task_id = cmd->task_id;
        car->last_accepted_task_ms = now_ms;
        car->task_id               = cmd->task_id;
        car->is_charge_job         = (cmd->type == IN_MSG_CHARGE);
        car->num_legs              = cmd->num_legs;
        memcpy(car->legs, cmd->legs, sizeof(car->legs));
        strncpy(car->material, cmd->material, sizeof(car->material) - 1);

        agv_start_leg(car, 0, now_ms);
        return;
    }

    if (cmd->type == IN_MSG_RESUME) {
        if (car->state == AGV_STATE_BLOCKED && cmd->task_id == car->task_id) {
            hal_log("[AGV] Received RESUME for task %ld -> continuing leg %ld\r\n",
                    (long)car->task_id, (long)car->leg);
            car->state = AGV_STATE_DRIVING;
            car->drv_phase = DRV_FOLLOW_LINE;
            line_pid_reset_control(&car->line, now_ms);
            agv_publish_status_now(car, now_ms);
        }
        return;
    }

    if (cmd->type == IN_MSG_REROUTE) {
        // Match sim_devices.py lines 137-147:
        // Replace current leg's commands with reroute commands, reset node_index = 0,
        // execute commands[0] ("UTURN" on the blocked edge), drive back to last junction
        // (which triggers node_index = 1 and runs commands[1]!), and continue to goal!
        if (car->state == AGV_STATE_BLOCKED && cmd->task_id == car->task_id &&
            car->leg >= 0 && (cmd->leg < 0 || cmd->leg == car->leg)) {
            uint8_t leg_u = (uint8_t)car->leg;
            car->legs[leg_u].num_commands = cmd->legs[0].num_commands;
            memcpy(car->legs[leg_u].commands, cmd->legs[0].commands,
                   sizeof(car->legs[leg_u].commands));

            car->node_index = 0;
            car->cmd_idx = 0;
            car->clear_event_sent = false;
            car->resume_granted = false;

            hal_log("[AGV] Received REROUTE for task %ld leg %u (%u cmds, cmd[0]=%s)\r\n",
                    (long)car->task_id, (unsigned)leg_u,
                    (unsigned)car->legs[leg_u].num_commands,
                    drive_cmd_name(car->legs[leg_u].commands[0]));

            agv_execute_drive_cmd(car, car->legs[leg_u].commands[0], false, now_ms);
            agv_publish_status_now(car, now_ms);
        }
        return;
    }
}

static inline void agv_car_init(AgvCar *car) {
    memset(car, 0, sizeof(*car));
    car->state = AGV_STATE_IDLE;
    car->task_id = -1;
    car->last_accepted_task_id = -1;
    car->leg = -1;

    motors_init(&car->motors);
    line_pid_init(&car->line);
    fork_servo_init(&car->fork);
    ultrasonic_init(&car->sonar);
    battery_init(&car->battery);
    mqtt_client_init(&car->mqtt, agv_on_mqtt_command, car);

    if (PIN_OPTIONAL_BTN >= 0) {
        hal_gpio_in(PIN_OPTIONAL_BTN, true);
    }
}

static inline void agv_update_driving(AgvCar *car, uint32_t now_ms, bool junction_hit) {
    switch (car->drv_phase) {
    case DRV_TURN_CREEP:
        if ((uint32_t)(now_ms - car->phase_start_ms) >= car->turn_creep_dur_ms) {
            car->drv_phase = DRV_TURN_SPIN;
            car->phase_start_ms = now_ms;
            car->white_since_ms = 0;
            car->left_old_line = false;
            int16_t sp = (car->active_turn_cmd == DRIVE_CMD_UTURN) ? SPEED_UTURN_PWM : SPEED_TURN_90_PWM;
            if (car->active_turn_cmd == DRIVE_CMD_LEFT) motors_pivot_left(&car->motors, sp);
            else                                        motors_pivot_right(&car->motors, sp);
        }
        return;

    case DRV_TURN_SPIN: {
        uint32_t elapsed = (uint32_t)(now_ms - car->phase_start_ms);

        // Confirm center sensor swept off the starting black bar/line
        if (!car->left_old_line) {
            if (!line_pid_center_on_black(&car->line)) {
                if (car->white_since_ms == 0) {
                    car->white_since_ms = now_ms ? now_ms : 1U;
                } else if ((uint32_t)(now_ms - car->white_since_ms) >= TURN_WHITE_CONFIRM_MS) {
                    car->left_old_line = true;
                }
            } else {
                car->white_since_ms = 0;
            }
        }

        // Once blind spin window elapsed AND old line left, stop spinning as soon as
        // center sensor locks onto the target black track!
        if (elapsed >= car->turn_blind_dur_ms &&
            car->left_old_line &&
            line_pid_center_on_black(&car->line))
        {
            motors_brake(&car->motors);
            car->drv_phase = DRV_TURN_SETTLE;
            car->phase_start_ms = now_ms;
            return;
        }

        if (elapsed >= TURN_CAPTURE_TIMEOUT_MS) {
            if (car->local_manual_mode) {
                motors_brake(&car->motors);
                car->local_manual_mode = false;
                car->state = AGV_STATE_IDLE;
            } else {
                agv_enter_error(car, now_ms, "line lost during turn/UTURN capture");
            }
        }
        return;
    }

    case DRV_TURN_SETTLE:
        if ((uint32_t)(now_ms - car->phase_start_ms) >= TURN_BRAKE_SETTLE_MS) {
            if (car->local_manual_mode && car->task_id < 0 && car->active_turn_cmd == DRIVE_CMD_UTURN) {
                // Standalone `car uturn` test completed -> hold stopped or continue if requested
                motors_brake(&car->motors);
                car->local_manual_mode = false;
                car->state = AGV_STATE_IDLE;
                hal_log("[AGV] Standalone U-turn locked back onto track!\r\n");
                return;
            }
            car->drv_phase = DRV_FOLLOW_LINE;
            line_pid_reset_control(&car->line, now_ms);
            line_pid_disarm_junction(&car->line, now_ms, JUNCTION_COOLDOWN_MS);
        }
        return;

    case DRV_FOLLOW_LINE:
        // 1. Check ultrasonic obstacle (< STOP_DIST_CM) while following straight segments
        if (!car->local_manual_mode && ultrasonic_obstacle_detected(&car->sonar)) {
            motors_brake(&car->motors);
            car->state = AGV_STATE_BLOCKED;
            car->clear_event_sent = false;
            agv_emit_obstacle_event(car, car->sonar.distance_cm);
            agv_publish_status_now(car, now_ms);
            return;
        }

        // 2. Check straight perpendicular black line ([B B B]) arrival / junction!
        if (junction_hit) {
            if (car->local_manual_mode) {
                // In local `car go` bench test: stop cleanly on [B B B] line!
                motors_brake(&car->motors);
                car->local_manual_mode = false;
                car->state = AGV_STATE_IDLE;
                hal_log("[AGV] Bench line-follow hit [B B B] stop line -> STOPPED\r\n");
                return;
            }

            TaskLegSpec *ls = &car->legs[car->leg];
            car->node_index++;
            car->cmd_idx++;
            agv_emit_node_event(car);

            if (car->cmd_idx >= ls->num_commands) {
                agv_enter_error(car, now_ms, "passed unexpected extra junction beyond route");
                return;
            }

            DriveTurnCmd next_cmd = ls->commands[car->cmd_idx];
            hal_log("[AGV] Junction %ld -> executing %s\r\n",
                    (long)car->node_index, drive_cmd_name(next_cmd));
            agv_execute_drive_cmd(car, next_cmd, true, now_ms);
            return;
        }

        // 3. Check line-lost timeout
        if (line_pid_is_line_lost(&car->line, now_ms)) {
            if (car->local_manual_mode) {
                motors_brake(&car->motors);
                car->local_manual_mode = false;
                car->state = AGV_STATE_IDLE;
                hal_log("[AGV] Bench line-follow: line lost -> STOPPED\r\n");
            } else {
                agv_enter_error(car, now_ms, "line lost > timeout while driving");
            }
            return;
        }

        // 4. Normal PID + 4WD corner-assist motor drive
        {
            int16_t left_pwm = 0, right_pwm = 0;
            line_pid_compute_motors(&car->line, now_ms, &left_pwm, &right_pwm);
            motors_set(&car->motors, left_pwm, right_pwm);
        }
        return;
    }
}

// Main deterministic non-blocking tick (call every ~1-5 ms)
static inline void agv_car_tick(AgvCar *car) {
    uint32_t now_ms = hal_millis();

    // 1. Sample sensors & run actuator frame schedulers (always non-blocking)
    bool junction_hit = line_pid_sample(&car->line, now_ms);
    ultrasonic_tick(&car->sonar, now_ms);
    battery_tick(&car->battery, now_ms);
    fork_servo_tick(&car->fork, now_ms);

    // 2. Service Wi-Fi / MQTT protocol & publish immediate IDLE status on (re)connect
    mqtt_client_tick(&car->mqtt, now_ms);
    bool mqtt_up = mqtt_client_is_ready(&car->mqtt);

    if (car->mqtt.just_connected) {
        car->mqtt.just_connected = false;
        if (car->state == AGV_STATE_IDLE) {
            car->last_accepted_task_id = -1;
        }
        agv_publish_status_now(car, now_ms);
    }

    // 3. CRITICAL SAFETY RULE: stop motors if DRIVING without broker for > 3000 ms!
    if (mqtt_up) {
        car->broker_was_connected = true;
        car->broker_lost_since_ms = 0;
    } else if (!car->local_manual_mode && car->state == AGV_STATE_DRIVING) {
        if (car->broker_lost_since_ms == 0) {
            car->broker_lost_since_ms = now_ms ? now_ms : 1U;
        } else if ((uint32_t)(now_ms - car->broker_lost_since_ms) > BROKER_FAILSAFE_MS) {
            agv_enter_error(car, now_ms, "Wi-Fi/MQTT disconnected > 3000 ms failsafe");
        }
    }

    // Optional physical button clears ERROR -> IDLE
    if (PIN_OPTIONAL_BTN >= 0 && car->state == AGV_STATE_ERROR) {
        if (hal_gpio_read(PIN_OPTIONAL_BTN) == 0) {
            car->task_id = -1;
            car->leg = -1;
            car->state = AGV_STATE_IDLE;
            agv_publish_status_now(car, now_ms);
        }
    }

    // 4. Advance AGV state machine
    switch (car->state) {
    case AGV_STATE_IDLE:
    case AGV_STATE_ERROR:
        break;

    case AGV_STATE_DRIVING:
        agv_update_driving(car, now_ms, junction_hit);
        break;

    case AGV_STATE_LIFTING:
        if ((uint32_t)(now_ms - car->phase_start_ms) >= LIFT_SETTLE_MS) {
            agv_emit_done_event(car, &car->legs[car->leg]);
            if ((uint8_t)(car->leg + 1) < car->num_legs) {
                // Immediately start Leg 1 (commands[0] = "UTURN" turns around back onto track!)
                agv_start_leg(car, (uint8_t)(car->leg + 1), now_ms);
            } else {
                car->task_id = -1;
                car->leg = -1;
                car->node_index = 0;
                car->state = AGV_STATE_IDLE;
                agv_publish_status_now(car, now_ms);
            }
        }
        break;

    case AGV_STATE_LOWERING:
        if (car->lower_phase == LOWER_SUB_SERVO) {
            if ((uint32_t)(now_ms - car->phase_start_ms) >= LOWER_SERVO_MS) {
                if (LOWER_BACKUP_MS > 0) {
                    car->lower_phase = LOWER_SUB_BACKUP;
                    car->phase_start_ms = now_ms;
                    motors_set(&car->motors, -SPEED_BACKUP_PWM, -SPEED_BACKUP_PWM);
                } else {
                    car->lower_phase = LOWER_SUB_SETTLE;
                    car->phase_start_ms = now_ms;
                }
            }
        } else if (car->lower_phase == LOWER_SUB_BACKUP) {
#if LOWER_BACKUP_MS > 0
            if ((uint32_t)(now_ms - car->phase_start_ms) >= (uint32_t)LOWER_BACKUP_MS) {
                motors_brake(&car->motors);
                car->lower_phase = LOWER_SUB_SETTLE;
                car->phase_start_ms = now_ms;
            }
#else
            motors_brake(&car->motors);
            car->lower_phase = LOWER_SUB_SETTLE;
            car->phase_start_ms = now_ms;
#endif
        } else {
            if ((uint32_t)(now_ms - car->phase_start_ms) >= LOWER_POST_SETTLE_MS) {
                agv_emit_done_event(car, &car->legs[car->leg]);
                if ((uint8_t)(car->leg + 1) < car->num_legs) {
                    agv_start_leg(car, (uint8_t)(car->leg + 1), now_ms);
                } else {
                    car->task_id = -1;
                    car->leg = -1;
                    car->node_index = 0;
                    car->state = AGV_STATE_IDLE;
                    agv_publish_status_now(car, now_ms);
                }
            }
        }
        break;

    case AGV_STATE_BLOCKED:
        if (!car->clear_event_sent && ultrasonic_obstacle_cleared(&car->sonar, now_ms)) {
            car->clear_event_sent = true;
            agv_emit_clear_event(car);
        }
        break;

    case AGV_STATE_CHARGING:
        if (car->battery.percent >= CHARGE_COMPLETE_PCT) {
            hal_log("[AGV] Battery charged (%.1f%%) -> IDLE\r\n", (double)car->battery.percent);
            car->state = AGV_STATE_IDLE;
            agv_publish_status_now(car, now_ms);
        }
        break;
    }

    // 5. Update 50 Hz software PWM frame (when in 4-pin L298N mode)
    motors_tick(&car->motors, now_ms);

    // 6. Periodic 1000 ms retained status heartbeat
    if (mqtt_up && (uint32_t)(now_ms - car->last_status_pub_ms) >= STATUS_PUBLISH_PERIOD_MS) {
        agv_publish_status_now(car, now_ms);
    }
}
