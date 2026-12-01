#pragma once
/**
 * @file config.h
 * @brief User-editable settings for Carkroo Station Load-Cell Node (S1 .. S4)
 *
 * Target Hardware: Ai-Thinker BW20-12F-Kit + 1 or 2 HX711 Load Cell Amplifiers
 *   - Copy this station's 16-char key from:
 *       http://localhost:8050  ->  Setup  ->  Devices  ->  S1 / S2 / S3 / S4
 *   - Calibrate TARE_RAW, SCALE_PER_G, and UNIT_WEIGHT_G using `station tare` and
 *     `station cal` over USB Serial (see docs/calibration.md Section 1).
 */

// 1. Wi-Fi & Laptop Broker Settings
#ifndef WIFI_SSID
  #define WIFI_SSID               "Carkroo-Hotspot"
#endif
#ifndef WIFI_PASSWORD
  #define WIFI_PASSWORD           "12345678"
#endif
#ifndef MQTT_BROKER_IP
  #define MQTT_BROKER_IP          "192.168.137.1"
#endif
#ifndef MQTT_BROKER_PORT
  #define MQTT_BROKER_PORT        1883
#endif

// 2. Station Identity & Key (Must match Setup -> Devices -> S1..S4)
#ifndef STATION_ID
  #define STATION_ID              "S3"
#endif
// Unique MQTT Client ID (if two boards share one station login, set e.g. "S3-B" and "S3-C")
#ifndef MQTT_CLIENT_ID
  #define MQTT_CLIENT_ID          STATION_ID
#endif
#ifndef MQTT_DEVICE_KEY
  #define MQTT_DEVICE_KEY         "PASTE_STATION_KEY_HERE"
#endif

#define STOCK_PUBLISH_PERIOD_MS   5000U   // Publish stock every 5.0 s (docs/protocol.md)
#define DELIVERY_SETTLE_MS        800U    // Delay after car LOWER "done" before re-weighing
#define MQTT_KEEPALIVE_SEC        30U
#define MQTT_RECONNECT_MS         3000U

// 3. Load-Cell Bins at This Station (1 or 2 HX711 channels per BW20-12F-Kit)
// Example from config/materials.yaml:
//   S1 uses A & B | S2 uses A & C | S3 uses B & C | S4 uses C
#ifndef NUM_STATION_BINS
  #define NUM_STATION_BINS        1
#endif

// Safe BW20-12F-Kit GPIO encoding: PB20=Kit Pin 5, PB21=Kit Pin 6, PA8=Kit Pin 9, PA12=Kit Pin 10
#ifndef BW20_ENCODE_PIN
  #define BW20_ENCODE_PIN(port, bit) (((port) << 5) | (bit))
#endif

// --- Bin 0 Configuration ---
#define BIN0_MATERIAL             "B"
#define PIN_HX711_0_DOUT          BW20_ENCODE_PIN(1, 20)  // PB20 (Kit Pin 5, 3.3V VCC!)
#define PIN_HX711_0_SCK           BW20_ENCODE_PIN(1, 21)  // PB21 (Kit Pin 6)
#define BIN0_TARE_RAW             8388608L                // Empty bin 20-sample average
#define BIN0_SCALE_PER_G          420.0f                  // Raw counts per gram (slope)
#define BIN0_UNIT_WEIGHT_G        15.0f                   // Mean weight of 1 part in grams

// --- Bin 1 Configuration (used only when NUM_STATION_BINS == 2) ---
#define BIN1_MATERIAL             "C"
#define PIN_HX711_1_DOUT          BW20_ENCODE_PIN(0, 8)   // PA8  (Kit Pin 9)
#define PIN_HX711_1_SCK           BW20_ENCODE_PIN(0, 12)  // PA12 (Kit Pin 10)
#define BIN1_TARE_RAW             8388608L
#define BIN1_SCALE_PER_G          420.0f
#define BIN1_UNIT_WEIGHT_G        20.0f
