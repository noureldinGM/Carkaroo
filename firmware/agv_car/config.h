#pragma once
/**
 * @file config.h
 * @brief All user-editable settings for AGV Car "Roo" (Ai-Thinker BW20-12F-Kit)
 *
 * Edit WIFI_SSID, WIFI_PASSWORD, MQTT_BROKER_IP, and MQTT_DEVICE_KEY below to
 * match your Windows Laptop Mobile Hotspot and the 16-char key shown at:
 *   http://localhost:8050  ->  Setup  ->  Devices  ->  AGV-1
 *
 * (Tip: In Realtek ameba-rtos serial console, you can also change Wi-Fi/MQTT
 *  on the fly with `car wifi <ssid> <pass>` and `car broker <ip> <key>`!)
 */

// =============================================================================
// 1. Wi-Fi & Laptop Edge MQTT Broker Settings (docs/protocol.md)
// =============================================================================
#ifndef WIFI_SSID
  #define WIFI_SSID               "DESKTOP-TQP8INB 6995"    // Windows Mobile Hotspot name
#endif
#ifndef WIFI_PASSWORD
  #define WIFI_PASSWORD           "12345678"           // Hotspot password (>= 8 chars)
#endif

// Windows 10/11 Mobile Hotspot always assigns 192.168.137.1 to the laptop!
// If both laptop and Roo join a home/lab router instead, put the laptop's Wi-Fi IP here.
#ifndef MQTT_BROKER_IP
  #define MQTT_BROKER_IP          "192.168.137.1"
#endif
#ifndef MQTT_BROKER_PORT
  #define MQTT_BROKER_PORT        1883
#endif

// Device identity & secret key (must match Setup -> Devices -> AGV-1)
#ifndef CAR_ID
  #define CAR_ID                  "AGV-1"
#endif
#ifndef MQTT_DEVICE_KEY
  #define MQTT_DEVICE_KEY         "ZJsnoRiUBhderbrJ"
#endif

// Protocol intervals & safety timeouts
#ifndef STATUS_PUBLISH_PERIOD_MS
  #define STATUS_PUBLISH_PERIOD_MS  1000U   // Publish retained status every 1.0 s (QoS 0)
#endif
#ifndef MQTT_KEEPALIVE_SEC
  #define MQTT_KEEPALIVE_SEC        15U     // Broker LWT triggers quickly if power/Wi-Fi drops
#endif
#ifndef MQTT_RECONNECT_MS
  #define MQTT_RECONNECT_MS         2500U   // Non-blocking reconnect retry interval
#endif
#ifndef BROKER_FAILSAFE_MS
  #define BROKER_FAILSAFE_MS        3000U   // CRITICAL: stop motors if disconnected > 3.0 s while DRIVING!
#endif

// =============================================================================
// 2. IR Line Sensor & Straight Black Line ([B B B]) Detection Settings
// =============================================================================
// Default = 3 (matches Roo's 3x MH-B IR sensors on PB17, PA27, PB18).
// Set to 5 if upgraded to a 5-channel TCRT5000 array (adds PA31 & PA30).
#ifndef IR_SENSOR_COUNT
  #define IR_SENSOR_COUNT         3
#endif

// Digital logic output when sensor sees BLACK tape:
//   1 = HIGH on BLACK, LOW on WHITE (matches MH-B / FC-51 LM393 sensors on Roo)
//   0 = LOW on BLACK, HIGH on WHITE
#ifndef IR_BLACK_LEVEL
  #define IR_BLACK_LEVEL          1
#endif

// Documented analog calibration thresholds (docs/calibration.md, 0..4095 scale)
// Used if analog sensor mode is enabled; recorded from (white_avg + black_avg)/2.
#define IR_CAL_THRESH_S1          2048
#define IR_CAL_THRESH_S2          2048
#define IR_CAL_THRESH_S3          2048
#define IR_CAL_THRESH_S4          2048
#define IR_CAL_THRESH_S5          2048

// Debounce for straight perpendicular black line ([B B B] on 3 sensors, or cross/T on 5):
//   - Must stay active continuously for JUNCTION_CONFIRM_MS to trigger (rejects noise)
//   - Must see non-junction track + wait JUNCTION_COOLDOWN_MS before counting next line
//     so one black line is NEVER counted twice!
#define JUNCTION_CONFIRM_MS       25U     // Consecutive ms on black cross-line to confirm node
#define JUNCTION_CLEAR_MS         35U     // Consecutive ms off cross-line required to re-arm
#define JUNCTION_COOLDOWN_MS      320U    // Minimum ms after clearing a node before next node
#define DETECT_SIDE_T_5CH         1       // In 5-sensor mode, also detect 3-sensor side T-branches

// Line-lost safety: if all sensors stay off the black line longer than this while
// following a straight segment, brake motors and publish {"type":"error", ...}
#define LINE_LOST_TIMEOUT_MS      1200U

// =============================================================================
// 3. Motor Driver & 4WD Speed / PID Tuning (Matched to Roo's 4WD L298N Chassis)
// =============================================================================
// MOTOR_USE_PWM_PINS:
//   0 = 4-pin L298N mode (IN1..IN4 on PB20, PB21, PA8, PA12; ENA/ENB jumpers ON).
//       Uses non-blocking 50 Hz (20 ms frame) duty-cycle modulation right on IN1..IN4,
//       matching Roo's proven 4WD tuning (70% cruise, 82% curve, 100% sharp pivot)!
//   1 = 6-pin TB6612FNG (or L298N with ENA/ENB wired to PWMA=PA28, PWMB=PA29, with
//       CONFIG_SUPPORT_USB disabled in menuconfig) using hardware PWM at 5 kHz.
#ifndef MOTOR_USE_PWM_PINS
  #define MOTOR_USE_PWM_PINS      0
#endif

// Motor polarity flip switches (set to 1 if a side spins backward)
#define INVERT_LEFT_MOTOR         0
#define INVERT_RIGHT_MOTOR        0

// Speed settings on 0..255 scale (tuned for 12V adapter supply ~10.2V at L298N output):
//   102/255 = 40% duty (8ms/20ms)  -> calm straight cruise (~4.1V effective)
//   128/255 = 50% duty (10ms/20ms) -> gentle curve outer wheel (~5.1V)
//   153/255 = 60% duty (12ms/20ms) -> controlled 90-deg junction pivot
//   166/255 = 65% duty (13ms/20ms) -> 4WD sharp corner pivot & 180-deg U-turn
#define SPEED_BASE_PWM            102     // 40% straight line-following base speed (12V tuned)
#define SPEED_MAX_PWM             153     // 60% upper clamp during PID correction
#define SPEED_CURVE_PWM           128     // 50% gentle curve speed ([B B .] / [. B B])
#define SPEED_SHARP_PIVOT_PWM     166     // 65% pivot on sharp [B . .] / [. . B]
#define SPEED_TURN_90_PWM         153     // 60% controlled 90-deg junction LEFT / RIGHT spin
#define SPEED_UTURN_PWM           166     // 65% controlled 180-deg UTURN spin around itself
#define SPEED_BACKUP_PWM          102     // 40% reverse-clear speed if LOWER_BACKUP_MS > 0

// Per-side trim multiplier (1.00 = neutral; adjust 0.92..1.00 if car drifts slightly)
#define LEFT_MOTOR_TRIM           1.00f
#define RIGHT_MOTOR_TRIM          1.00f

// PID gains for weighted sensor error (-2.0 .. +2.0) -> motor differential (-255 .. +255)
#define PID_KP                    58.0f
#define PID_KI                    0.0f
#define PID_KD                    18.0f
#define PID_INTEGRAL_LIMIT        50.0f

// Use proven 4WD high-torque tank-pivot assist when only an outer sensor sees black
// ([B . .] or [. . B]), guaranteeing 4WD tires never stall on sharp corners:
#define ENABLE_4WD_CORNER_ASSIST  1

// =============================================================================
// 4. Junction Turn & 180-Deg Turn-Around (UTURN) Timings
// =============================================================================
// When arriving at a [B B B] junction to turn LEFT or RIGHT, creep forward briefly
// so the 4WD rotation center sits over the crossing line before pivoting:
#define DEPART_CREEP_MS           0U      // At leg start (already parked at node)
#define JUNCTION_CREEP_MS         140U    // Arriving at a junction (12V tuned)

// Blind spin duration (ms) so the front sensors sweep cleanly OFF the current line
// before looking for the target black track again:
#define TURN_90_BLIND_MS          260U    // Minimum spin time before line-capture on LEFT/RIGHT
#define UTURN_BLIND_MS            450U    // Minimum spin time before line-capture on 180-deg UTURN
#define TURN_WHITE_CONFIRM_MS     40U     // Center sensor must see WHITE before re-capturing BLACK
#define TURN_CAPTURE_TIMEOUT_MS   3500U   // Max ms to spin looking for target line before ERROR
#define TURN_BRAKE_SETTLE_MS      65U     // Brief stop after capturing line to kill spin momentum

// =============================================================================
// 5. Fork Servo Settings (SG90 / MG90S at 50 Hz, config/materials.yaml)
// =============================================================================
#define SERVO_DOWN_ANGLE_DEG      15      // Calibrated angle: fork fully down (slides under box)
#define SERVO_UP_ANGLE_DEG        95      // Calibrated angle: fork fully up (box clear of floor)
#define SERVO_MIN_PULSE_US        500     // 0 deg pulse width (us)
#define SERVO_MAX_PULSE_US        2400    // 180 deg pulse width (us)

// Action durations (ms) when Roo stops at [B B B] rack/station stop line:
#define LIFT_SETTLE_MS            1500U   // Raise fork & settle before sending "done" (LIFT)
#define LOWER_SERVO_MS            1200U   // Lower fork onto station before sending "done" (LOWER)
#define LOWER_BACKUP_MS           0U      // Optional reverse-out ms (set e.g. 250 once fork mounted)
#define LOWER_POST_SETTLE_MS      200U    // Pause after backup before reporting done/IDLE
#define SERVO_IDLE_DETACH         1       // Stop 50 Hz pulses after settle to prevent SG90 buzz

// =============================================================================
// 6. Ultrasonic Obstacle Sensor Settings (HC-SR04, docs/protocol.md & calibration.md)
// =============================================================================
#define US_SAMPLE_PERIOD_MS       50U     // 20 Hz sampling (50 ms)
#define US_ECHO_TIMEOUT_US        6000U   // ~103 cm max range -> non-blocking (< 6 ms max)
#define STOP_DIST_CM              15.0f   // Brake & publish "obstacle" below 15 cm
#define CLEAR_DIST_CM             18.0f   // Hysteresis threshold for obstacle cleared
#define OBSTACLE_CONFIRM_COUNT    2       // Consecutive <15 cm samples (100 ms) to reject noise
#define CLEAR_DEBOUNCE_MS         500U    // Obstacle must stay >= 18 cm for 500 ms before "clear"

// Calibration linear fit (docs/calibration.md: real_cm = A * measured_cm + B)
#define US_CAL_SLOPE_A            1.000f
#define US_CAL_OFFSET_B           0.000f

// =============================================================================
// 7. 2S Li-ion Battery Sense Settings (PB19 / AD_0, 6.4V - 8.4V)
// =============================================================================
// Recommended divider: R_TOP = 22 kOhm (VBAT+ to PB19), R_BOT = 10 kOhm (PB19 to GND)
// Ratio = (22 + 10) / 10 = 3.20  =>  8.4V maps to 2.625V (< 3.3V safe ADC limit)
#define VBAT_DIVIDER_RATIO        3.200f
#define VBAT_CAL_MULTIPLIER       1.000f  // Fine trim against multimeter reading
#define VBAT_EMPTY_V              6.40f   // 0% (3.20V / cell)
#define VBAT_FULL_V               8.40f   // 100% (4.20V / cell)
#define CHARGE_COMPLETE_PCT       98.0f   // Exit CHARGING -> IDLE when battery >= 98%
#define VBAT_SAMPLE_PERIOD_MS     250U    // Read ADC 4x/sec into 16-sample moving average
#define VBAT_UNWIRED_FALLBACK_PCT 90.0f   // Reported if ADC < 0.3V (divider not yet wired on bench)
