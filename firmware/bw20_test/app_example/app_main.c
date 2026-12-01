#include "ameba_soc.h"
#include "os_wrapper.h"
#include "shell.h"
#include <stdio.h>
#include <string.h>

/* =========================================================================
 * 3-SENSOR IR LINE FOLLOWER TEST FIRMWARE (3x MH-B / FC-51 3-pin IR Sensors)
 *
 * Sensor placement:
 *   [ Left: PB17 ]   [ Center: PA27 (ON black tape) ]   [ Right: PB18 ]
 *
 * MH-B (LM393) output logic:
 *   - Over WHITE floor : reflection detected -> output LED ON  -> OUT = 0 (LOW)
 *   - Over BLACK tape  : no reflection       -> output LED OFF -> OUT = 1 (HIGH)
 *
 * Driving logic (4WD tuned):
 *   [. B .]          -> Centered on line   -> Smooth 70% speed FORWARD
 *   [B B .]          -> Slight drift right -> Curve LEFT
 *   [B . .]          -> Sharp left corner  -> 100% full-torque PIVOT LEFT
 *   [. B B]          -> Slight drift left  -> Curve RIGHT
 *   [. . B]          -> Sharp right corner -> 100% full-torque PIVOT RIGHT
 *   [. . .]          -> Overshot corner    -> Recover in last_turn direction (bounded)
 *   [B B B]          -> Intersection       -> Drive straight through (auto-stop if lifted >1.2s)
 * ========================================================================= */

/* L298N Motor Driver Pins */
#define IN1 _PB_20
#define IN2 _PB_21
#define IN3 _PA_8
#define IN4 _PA_12

/* 3-Sensor IR Pins (MH-B OUT pins — safe non-bootstrap GPIOs) */
#define SENS_L  _PB_17
#define SENS_C  _PA_27
#define SENS_R  _PB_18

/* Value the MH-B IR sensor outputs over BLACK tape (1 = HIGH on black, 0 = LOW on black) */
#define LINE_LEVEL_DEFAULT      1

/* 4WD Speed & Turn Timings:
 * - Forward: 50 Hz software PWM (14 ms ON / 6 ms OFF = 70% speed — smooth & controllable)
 * - Gentle curve: 18 ms ON / 4 ms OFF (~82% speed)
 * - Sharp turn / corner recovery: 100% torque (18 ms ON / 0 ms OFF) to overcome 4WD tire scrub */
#define PULSE_FWD_ON_MS         14
#define PULSE_FWD_OFF_MS        6
#define PULSE_CURVE_ON_MS       18
#define PULSE_CURVE_OFF_MS      4
#define PULSE_PIVOT_ON_MS       18
#define LOST_LINE_MAX_STEPS     45   /* ~0.8 s recovery max before stopping if off-track */
#define LIFT_STOP_TICKS         60   /* 60 * 20 ms = 1.2 s continuous all-black -> stop */

static const char *const TAG = "LINE3IR";

static volatile int g_running    = 1;   /* Auto-start line following after boot delay */
static volatile int g_line_level = LINE_LEVEL_DEFAULT;

/* =========================================================================
 * GPIO & MOTOR HELPERS (with explicit Pinmux + zero-initialized GPIO struct)
 * ========================================================================= */
static void pin_out(uint32_t pin)
{
    GPIO_InitTypeDef gpio;
    memset(&gpio, 0, sizeof(gpio));
    Pinmux_Config(pin, PINMUX_FUNCTION_GPIO);
    gpio.GPIO_Pin  = pin;
    gpio.GPIO_Mode = GPIO_Mode_OUT;
    gpio.GPIO_PuPd = GPIO_PuPd_NOPULL;
    GPIO_Init(&gpio);
    GPIO_WriteBit(pin, 0);
}

static void pin_in(uint32_t pin)
{
    GPIO_InitTypeDef gpio;
    memset(&gpio, 0, sizeof(gpio));
    Pinmux_Config(pin, PINMUX_FUNCTION_GPIO);
    gpio.GPIO_Pin  = pin;
    gpio.GPIO_Mode = GPIO_Mode_IN;
    gpio.GPIO_PuPd = GPIO_PuPd_NOPULL;
    GPIO_Init(&gpio);
}

static void drive(int a, int b, int c, int d)
{
    GPIO_WriteBit(IN1, a);
    GPIO_WriteBit(IN2, b);
    GPIO_WriteBit(IN3, c);
    GPIO_WriteBit(IN4, d);
}

static void pulse_drive(int a, int b, int c, int d, int on_ms, int off_ms)
{
    drive(a, b, c, d);
    rtos_time_delay_ms((uint32_t)on_ms);
    if (off_ms > 0) {
        drive(0, 0, 0, 0);
        rtos_time_delay_ms((uint32_t)off_ms);
    }
}

static int ir_is_black(uint32_t pin)
{
    int raw = GPIO_ReadDataBit(pin) ? 1 : 0;
    return (raw == g_line_level) ? 1 : 0;
}

/* =========================================================================
 * 3-SENSOR LINE FOLLOWING TASK
 * ========================================================================= */
static void line_follow_task(void *param)
{
    int last_turn = 0;      /* -1 = left, +1 = right, 0 = straight */
    int lost_steps = 0;
    int all_black_ticks = 0;
    (void)param;

    RTK_LOGI(TAG, "3-Sensor IR Line Follower ready. Starting in 2 seconds...\n");
    RTK_LOGI(TAG, "Pins: L=PB17, C=PA27, R=PB18 | Motors: PB20,PB21,PA8,PA12 | LINE_LEVEL=%d\n", g_line_level);
    RTK_LOGI(TAG, "Serial commands: car ir | car stop | car go | car invert | car F/B/L/R/S\n");

    rtos_time_delay_ms(2000);

    while (1) {
        int l, c, r;

        if (!g_running) {
            rtos_time_delay_ms(50);
            continue;
        }

        l = ir_is_black(SENS_L);
        c = ir_is_black(SENS_C);
        r = ir_is_black(SENS_R);

        if (l && c && r) {
            /* All 3 sensors on BLACK:
             * - Short (< 1.2s): intersection -> drive smoothly straight through
             * - Long (>= 1.2s): car lifted off floor -> stop safely */
            lost_steps = 0;
            all_black_ticks++;
            if (all_black_ticks < LIFT_STOP_TICKS) {
                pulse_drive(1, 0, 1, 0, PULSE_FWD_ON_MS, PULSE_FWD_OFF_MS);
            } else {
                drive(0, 0, 0, 0);
                rtos_time_delay_ms(20);
            }
        } else if (!l && c && !r) {
            /* [. B .] Centered on black line -> smooth 70% forward */
            all_black_ticks = 0;
            lost_steps = 0;
            last_turn = 0;
            pulse_drive(1, 0, 1, 0, PULSE_FWD_ON_MS, PULSE_FWD_OFF_MS);
        } else if (l && c && !r) {
            /* [B B .] Slight drift / gentle left curve -> pivot left smoothly */
            all_black_ticks = 0;
            lost_steps = 0;
            last_turn = -1;
            pulse_drive(0, 1, 1, 0, PULSE_CURVE_ON_MS, PULSE_CURVE_OFF_MS);
        } else if (l && !c && !r) {
            /* [B . .] Sharp left turn -> 100% full-torque pivot left */
            all_black_ticks = 0;
            lost_steps = 0;
            last_turn = -1;
            drive(0, 1, 1, 0);
            rtos_time_delay_ms(PULSE_PIVOT_ON_MS);
        } else if (!l && c && r) {
            /* [. B B] Slight drift / gentle right curve -> pivot right smoothly */
            all_black_ticks = 0;
            lost_steps = 0;
            last_turn = 1;
            pulse_drive(1, 0, 0, 1, PULSE_CURVE_ON_MS, PULSE_CURVE_OFF_MS);
        } else if (!l && !c && r) {
            /* [. . B] Sharp right turn -> 100% full-torque pivot right */
            all_black_ticks = 0;
            lost_steps = 0;
            last_turn = 1;
            drive(1, 0, 0, 1);
            rtos_time_delay_ms(PULSE_PIVOT_ON_MS);
        } else if (l && !c && r) {
            /* [B . B] Split/Y-branch -> go forward */
            all_black_ticks = 0;
            lost_steps = 0;
            pulse_drive(1, 0, 1, 0, PULSE_FWD_ON_MS, PULSE_FWD_OFF_MS);
        } else {
            /* [. . .] All white (overshot a sharp 90-deg corner) -> keep turning in last_turn */
            all_black_ticks = 0;
            lost_steps++;
            if (lost_steps > LOST_LINE_MAX_STEPS) {
                drive(0, 0, 0, 0);
                rtos_time_delay_ms(20);
            } else if (last_turn < 0) {
                drive(0, 1, 1, 0);
                rtos_time_delay_ms(PULSE_PIVOT_ON_MS);
            } else if (last_turn > 0) {
                drive(1, 0, 0, 1);
                rtos_time_delay_ms(PULSE_PIVOT_ON_MS);
            } else {
                pulse_drive(1, 0, 1, 0, PULSE_FWD_ON_MS, PULSE_FWD_OFF_MS);
            }
        }
    }
}

/* =========================================================================
 * USB SERIAL CONSOLE COMMANDS ('car ...')
 * ========================================================================= */
static u32 car_cmd(u16 argc, u8 *argv[])
{
    if (argc < 1) {
        g_running = 0;
        drive(0, 0, 0, 0);
        RTK_LOGI(TAG, "Stopped. Commands: car ir | car go | car stop | car invert | car F|B|L|R|S\n");
        return TRUE;
    }

    if (strcmp((const char *)argv[0], "ir") == 0) {
        int raw_l = GPIO_ReadDataBit(SENS_L) ? 1 : 0;
        int raw_c = GPIO_ReadDataBit(SENS_C) ? 1 : 0;
        int raw_r = GPIO_ReadDataBit(SENS_R) ? 1 : 0;
        g_running = 0;
        drive(0, 0, 0, 0);
        RTK_LOGI(TAG, "raw L=%d C=%d R=%d   seen [%c %c %c]   (B=black, .=white, LINE_LEVEL=%d)\n",
                 raw_l, raw_c, raw_r,
                 (raw_l == g_line_level) ? 'B' : '.',
                 (raw_c == g_line_level) ? 'B' : '.',
                 (raw_r == g_line_level) ? 'B' : '.',
                 g_line_level);
        return TRUE;
    }

    if (strcmp((const char *)argv[0], "go") == 0) {
        g_running = 1;
        RTK_LOGI(TAG, "Line following: ON\n");
        return TRUE;
    }

    if (strcmp((const char *)argv[0], "stop") == 0) {
        g_running = 0;
        drive(0, 0, 0, 0);
        RTK_LOGI(TAG, "Line following: OFF\n");
        return TRUE;
    }

    if (strcmp((const char *)argv[0], "invert") == 0) {
        g_line_level = g_line_level ? 0 : 1;
        RTK_LOGI(TAG, "LINE_LEVEL flipped to %d (%s on black)\n",
                 g_line_level, g_line_level ? "HIGH" : "LOW");
        return TRUE;
    }

    /* Manual motor test: car F | B | L | R | S */
    g_running = 0;
    switch ((char)argv[0][0]) {
    case 'F': case 'f': drive(1, 0, 1, 0); break;
    case 'B': case 'b': drive(0, 1, 0, 1); break;
    case 'L': case 'l': drive(0, 1, 1, 0); break;
    case 'R': case 'r': drive(1, 0, 0, 1); break;
    default:            drive(0, 0, 0, 0); break;
    }
    return TRUE;
}

CMD_TABLE_DATA_SECTION
const COMMAND_TABLE car_cmd_table[] = {
    {"car", car_cmd},
};

void app_example(void)
{
    pin_out(IN1);
    pin_out(IN2);
    pin_out(IN3);
    pin_out(IN4);

    pin_in(SENS_L);
    pin_in(SENS_C);
    pin_in(SENS_R);

    rtos_task_create(NULL, "line3ir", line_follow_task, NULL, 1024 * 4, 1);
}
