// ESP32 -> dashboard test firmware: ADC1 channels streamed over WebSocket.
// Libraries: ESP Async WebServer + Async TCP (ESP32Async versions). See firmware/README.md.
//
// Message sent to the dashboard (JSON text frame, batched):
//   {"hz":500,"samples":[[a0,a1,a2,a3,a4,a5,a6,a7], ...]}
//
// ESP32-WROOM-32 module, left-hand side, module pins 4-9 (all ADC1, all WiFi-safe):
//   CH1 GPIO36 (VP)   CH2 GPIO39 (VN)   CH3 GPIO34   CH4 GPIO35   CH5 GPIO32   CH6 GPIO33
// GPIO37/38 (the other two ADC1 channels) are not exposed on the WROOM-32, so CH7/CH8
// are sent as 0 until an external ADC is added.
// NOTE: use ADC1 pins only. ADC2 (GPIO 0,2,4,12-15,25-27) does not work while WiFi is on.
#include <WiFi.h>
#include <AsyncTCP.h>
#include <ESPAsyncWebServer.h>

const int NUM_ADC = 6;
const int PINS[NUM_ADC] = {36, 39, 34, 35, 32, 33};
const uint32_t SAMPLE_HZ = 500;
const int BATCH = 20;  // samples per websocket message (500/20 = 25 msg/s)

// SoftAP: connect your laptop to this network, dashboard URL = ws://192.168.4.1/ws
#include "secrets.h"
// 2.4 GHz channel. If the stream stutters, try 1, 6 or 11 (pick the least crowded one).
const int WIFI_CHANNEL = 6;

AsyncWebServer server(80);
AsyncWebSocket ws("/ws");

uint16_t buf[BATCH][8];
char msg[1024];  // reused every message: no heap allocation / fragmentation
int n = 0;
uint32_t nextTick = 0;
const uint32_t PERIOD_US = 1000000UL / SAMPLE_HZ;

static inline int appendU16(char* p, uint16_t v) {
  char tmp[5];
  int k = 0;
  do {
    tmp[k++] = '0' + (v % 10);
    v /= 10;
  } while (v);
  for (int i = 0; i < k; i++) p[i] = tmp[k - 1 - i];
  return k;
}

void onWsEvent(AsyncWebSocket*, AsyncWebSocketClient*, AwsEventType type, void*, uint8_t* data, size_t len) {
  if (type == WS_EVT_DATA) {
    // commands from the dashboard arrive here (motors/servos later)
    Serial.printf("rx: %.*s\n", (int)len, (const char*)data);
  }
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID, AP_PASS, WIFI_CHANNEL);
  WiFi.setSleep(false);  // no radio power-save latency
  Serial.println(WiFi.softAPIP());
  ws.onEvent(onWsEvent);
  server.addHandler(&ws);
  server.begin();
  nextTick = micros();
}

void loop() {
  uint32_t now = micros();
  if ((int32_t)(now - nextTick) < 0) return;
  nextTick += PERIOD_US;
  if ((int32_t)(now - nextTick) > (int32_t)(5 * PERIOD_US)) nextTick = now + PERIOD_US;  // fell behind: resync

  for (int c = 0; c < 8; c++) buf[n][c] = (c < NUM_ADC) ? analogRead(PINS[c]) : 0;

  if (++n == BATCH) {
    n = 0;
    if (ws.count() > 0 && ws.availableForWriteAll()) {
      int len = snprintf(msg, sizeof(msg), "{\"hz\":%u,\"samples\":[", (unsigned)SAMPLE_HZ);
      for (int i = 0; i < BATCH; i++) {
        msg[len++] = '[';
        for (int c = 0; c < 8; c++) {
          len += appendU16(msg + len, buf[i][c]);
          if (c < 7) msg[len++] = ',';
        }
        msg[len++] = ']';
        if (i < BATCH - 1) msg[len++] = ',';
      }
      msg[len++] = ']';
      msg[len++] = '}';
      msg[len] = 0;
      ws.textAll(msg);
    }
    ws.cleanupClients();
  }
}
