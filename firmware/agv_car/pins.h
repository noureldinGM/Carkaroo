#pragma once
/**
 * @file pins.h
 * @brief Verified Pinout for Ai-Thinker BW20-12F-Kit (Realtek RTL8711Dx / RTL8721Dx)
 *
 * Matches the real wired 4WD Carkroo car ("Roo") out of the box (zero rewiring needed
 * for existing IR sensors or motor driver!) while assigning safe header pins for the
 * ultrasonic sensor, fork servo, battery divider, and optional 5-sensor / PWM upgrades.
 *
 * Pin budget: up to 15 pins used out of 17 usable module IOs, leaving 2 pins
 * (PB4/LOG_RX and PB5/LOG_TX) free for USB-C flashing and live `car ...` serial commands.
 *
 * CRITICAL BW20-12F-KIT HARDWARE RULES (verified from official datasheet):
 *  1. DO NOT USE Pin 24 (PA16) or Pin 25 (PA13): occupied internally by SPI Flash!
 *  2. DO NOT pull Pin 17 (PB30) or Pin 16 (PB31) LOW during power-on reset:
 *       - PB30 LOW at boot -> Load OTP mode
 *       - PB31 LOW at boot -> Chip Test mode
 *     Keep voltage dividers to GND (HC-SR04 ECHO, Battery ADC) and active-low sensors
 *     OFF PB30/PB31.
 *  3. Normal SAR ADC pins (0-3.3V MAX!) on the header are ONLY:
 *       - PB19 = AD_0 (Pin 4) -> Battery voltage divider
 *       - PB18 = AD_1 (Pin 3)
 *       - PB17 = AD_2 (Pin 2)
 *  4. HC-SR04 ECHO outputs 5V: MUST pass through a 1 kOhm (series) + 2 kOhm (to GND)
 *     voltage divider before entering PA26 (3.3V max).
 *  5. PA28/PA29 are the USB DM/DP pads and CONFIG_SUPPORT_USB=y in the default build,
 *     so they are left unused by default.
 */

#include <stdint.h>

#ifndef BW20_ENCODE_PIN
  #define BW20_ENCODE_PIN(port, bit) (((port) << 5) | (bit))
#endif

#if defined(AMEBA_RTOS_SDK)
  #include "ameba_soc.h"
  #include "PinNames.h"
  #define BW20_PIN_PA8   _PA_8
  #define BW20_PIN_PA12  _PA_12
  #define BW20_PIN_PA26  _PA_26
  #define BW20_PIN_PA27  _PA_27
  #define BW20_PIN_PA28  _PA_28
  #define BW20_PIN_PA29  _PA_29
  #define BW20_PIN_PA30  _PA_30
  #define BW20_PIN_PA31  _PA_31
  #define BW20_PIN_PB17  _PB_17
  #define BW20_PIN_PB18  _PB_18
  #define BW20_PIN_PB19  _PB_19
  #define BW20_PIN_PB20  _PB_20
  #define BW20_PIN_PB21  _PB_21
  #define BW20_PIN_PB30  _PB_30
  #define BW20_PIN_PB31  _PB_31
#elif defined(ARDUINO)
  #include <Arduino.h>
  #ifdef PA8
    #define BW20_PIN_PA8   PA8
  #else
    #define BW20_PIN_PA8   BW20_ENCODE_PIN(0, 8)
  #endif
  #ifdef PA12
    #define BW20_PIN_PA12  PA12
  #else
    #define BW20_PIN_PA12  BW20_ENCODE_PIN(0, 12)
  #endif
  #ifdef PA26
    #define BW20_PIN_PA26  PA26
  #else
    #define BW20_PIN_PA26  BW20_ENCODE_PIN(0, 26)
  #endif
  #ifdef PA27
    #define BW20_PIN_PA27  PA27
  #else
    #define BW20_PIN_PA27  BW20_ENCODE_PIN(0, 27)
  #endif
  #ifdef PA28
    #define BW20_PIN_PA28  PA28
  #else
    #define BW20_PIN_PA28  BW20_ENCODE_PIN(0, 28)
  #endif
  #ifdef PA29
    #define BW20_PIN_PA29  PA29
  #else
    #define BW20_PIN_PA29  BW20_ENCODE_PIN(0, 29)
  #endif
  #ifdef PA30
    #define BW20_PIN_PA30  PA30
  #else
    #define BW20_PIN_PA30  BW20_ENCODE_PIN(0, 30)
  #endif
  #ifdef PA31
    #define BW20_PIN_PA31  PA31
  #else
    #define BW20_PIN_PA31  BW20_ENCODE_PIN(0, 31)
  #endif
  #ifdef PB17
    #define BW20_PIN_PB17  PB17
  #else
    #define BW20_PIN_PB17  BW20_ENCODE_PIN(1, 17)
  #endif
  #ifdef PB18
    #define BW20_PIN_PB18  PB18
  #else
    #define BW20_PIN_PB18  BW20_ENCODE_PIN(1, 18)
  #endif
  #ifdef PB19
    #define BW20_PIN_PB19  PB19
  #elif defined(A0)
    #define BW20_PIN_PB19  A0
  #else
    #define BW20_PIN_PB19  BW20_ENCODE_PIN(1, 19)
  #endif
  #ifdef PB20
    #define BW20_PIN_PB20  PB20
  #else
    #define BW20_PIN_PB20  BW20_ENCODE_PIN(1, 20)
  #endif
  #ifdef PB21
    #define BW20_PIN_PB21  PB21
  #else
    #define BW20_PIN_PB21  BW20_ENCODE_PIN(1, 21)
  #endif
  #ifdef PB30
    #define BW20_PIN_PB30  PB30
  #else
    #define BW20_PIN_PB30  BW20_ENCODE_PIN(1, 30)
  #endif
  #ifdef PB31
    #define BW20_PIN_PB31  PB31
  #else
    #define BW20_PIN_PB31  BW20_ENCODE_PIN(1, 31)
  #endif
#else
  #define BW20_PIN_PA8   BW20_ENCODE_PIN(0, 8)
  #define BW20_PIN_PA12  BW20_ENCODE_PIN(0, 12)
  #define BW20_PIN_PA26  BW20_ENCODE_PIN(0, 26)
  #define BW20_PIN_PA27  BW20_ENCODE_PIN(0, 27)
  #define BW20_PIN_PA28  BW20_ENCODE_PIN(0, 28)
  #define BW20_PIN_PA29  BW20_ENCODE_PIN(0, 29)
  #define BW20_PIN_PA30  BW20_ENCODE_PIN(0, 30)
  #define BW20_PIN_PA31  BW20_ENCODE_PIN(0, 31)
  #define BW20_PIN_PB17  BW20_ENCODE_PIN(1, 17)
  #define BW20_PIN_PB18  BW20_ENCODE_PIN(1, 18)
  #define BW20_PIN_PB19  BW20_ENCODE_PIN(1, 19)
  #define BW20_PIN_PB20  BW20_ENCODE_PIN(1, 20)
  #define BW20_PIN_PB21  BW20_ENCODE_PIN(1, 21)
  #define BW20_PIN_PB30  BW20_ENCODE_PIN(1, 30)
  #define BW20_PIN_PB31  BW20_ENCODE_PIN(1, 31)
#endif

// 1. IR Line Sensor Pins (Default 3-Sensor MH-B car wiring + optional 5-Sensor)
#ifndef PIN_IR_S1_FAR_LEFT
  #define PIN_IR_S1_FAR_LEFT   BW20_PIN_PA31   // Kit Pin 18 (SWD_DAT; only when IR_SENSOR_COUNT == 5)
#endif
#ifndef PIN_IR_S2_LEFT
  #define PIN_IR_S2_LEFT       BW20_PIN_PB17   // Kit Pin 2  (SENS_L on current car!)
#endif
#ifndef PIN_IR_S3_CENTER
  #define PIN_IR_S3_CENTER     BW20_PIN_PA27   // Kit Pin 20 (SENS_C on current car!)
#endif
#ifndef PIN_IR_S4_RIGHT
  #define PIN_IR_S4_RIGHT      BW20_PIN_PB18   // Kit Pin 3  (SENS_R on current car!)
#endif
#ifndef PIN_IR_S5_FAR_RIGHT
  #define PIN_IR_S5_FAR_RIGHT  BW20_PIN_PA30   // Kit Pin 19 (SWD_CLK; only when IR_SENSOR_COUNT == 5)
#endif

// 2. Motor Driver Pins (Matches wired L298N IN1..IN4 + optional TB6612 PWMA/B)
#ifndef PIN_MOTOR_AIN1
  #define PIN_MOTOR_AIN1       BW20_PIN_PB20   // Kit Pin 5  (IN1 / AIN1 - Left Fwd)
#endif
#ifndef PIN_MOTOR_AIN2
  #define PIN_MOTOR_AIN2       BW20_PIN_PB21   // Kit Pin 6  (IN2 / AIN2 - Left Rev)
#endif
#ifndef PIN_MOTOR_BIN1
  #define PIN_MOTOR_BIN1       BW20_PIN_PA8    // Kit Pin 9  (IN3 / BIN1 - Right Fwd)
#endif
#ifndef PIN_MOTOR_BIN2
  #define PIN_MOTOR_BIN2       BW20_PIN_PA12   // Kit Pin 10 (IN4 / BIN2 - Right Rev)
#endif
// Optional TB6612 PWMA/PWMB (MOTOR_USE_PWM_PINS = 1 only). These are the USB DM/DP pads:
// only use them if the USB device stack is disabled in menuconfig.
#ifndef PIN_MOTOR_PWMA
  #define PIN_MOTOR_PWMA       BW20_PIN_PA28   // Kit Pin 22 (DM)
#endif
#ifndef PIN_MOTOR_PWMB
  #define PIN_MOTOR_PWMB       BW20_PIN_PA29   // Kit Pin 23 (DP)
#endif

// 3. HC-SR04 Ultrasonic Obstacle Sensor (5V VCC; ECHO via 1k/2k divider -> 3.3V)
//    TRIG on PB31 is fine (HC-SR04 TRIG input never pulls the pin LOW at boot).
//    ECHO's divider pulls to GND, so it must NOT go on PB30/PB31 -> uses PA26.
#ifndef PIN_US_TRIG
  #define PIN_US_TRIG          BW20_PIN_PB31   // Kit Pin 16 (TXD - Digital Out)
#endif
#ifndef PIN_US_ECHO
  #define PIN_US_ECHO          BW20_PIN_PA26   // Kit Pin 21 (Digital In, 3.3V via divider)
#endif

// 4. SG90 / MG90S Fork Servo (5V buck power; 3.3V 50 Hz signal; high-impedance input)
#ifndef PIN_FORK_SERVO
  #define PIN_FORK_SERVO       BW20_PIN_PB30   // Kit Pin 17 (RXD - 50 Hz Servo Pulse)
#endif

// 5. 2S Li-ion Battery Sense (6.4V-8.4V via 22k/10k divider -> <= 2.63V)
#ifndef PIN_VBAT_ADC
  #define PIN_VBAT_ADC         BW20_PIN_PB19   // Kit Pin 4  (Hardware SAR AD_0, 0-3.3V max)
#endif

// Optional manual start/reset button (-1 = disabled)
#ifndef PIN_OPTIONAL_BTN
  #define PIN_OPTIONAL_BTN     (-1)
#endif
