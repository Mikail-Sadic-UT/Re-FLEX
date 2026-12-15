# ESP32 Firmware Setup

Firmware for the Re;FLEX EMG dashboard. Sketch: `emg_ws/emg_ws.ino`

Target board: AITRIP ESP32-DevKitC-32 (ESP-WROOM-32, CP210x USB-C, 30-pin).

## 1. Install the Arduino IDE

Download Arduino IDE 2.x from https://www.arduino.cc/en/software

## 2. Add ESP32 board support

1. File → Preferences → **Additional boards manager URLs**, add:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
2. Tools → Board → Boards Manager → search `esp32` → install **esp32 by Espressif Systems**.

## 3. Install the USB driver

The board uses a Silicon Labs CP210x USB chip. If no COM port appears under Tools → Port, install the
"CP210x Universal Windows Driver" from Silicon Labs, then replug the board.
(Use a USB cable that carries data, not a charge-only cable.)

## 4. Install libraries

The sketch needs two libraries (the **ESP32Async** versions):

| Library | Library Manager name | GitHub |
|---|---|---|
| ESP Async WebServer | `ESP Async WebServer` | https://github.com/ESP32Async/ESPAsyncWebServer |
| Async TCP | `Async TCP` | https://github.com/ESP32Async/AsyncTCP |

Install via Sketch → Include Library → Manage Libraries.

**If the Library Manager search shows nothing:** wait for "Downloading index" at the bottom of the IDE to
finish, restart the IDE, and make sure the filter is set to "All". Otherwise install from ZIP:
download each repo (green **Code** button → **Download ZIP**), then Sketch → Include Library →
**Add .ZIP Library**, and restart the IDE.

## 5. Board settings

Tools menu:

| Setting | Value |
|---|---|
| Board | **ESP32 Dev Module** (esp32 → ESP32 Dev Module) |
| Port | the COM port that appears for the board |
| Upload Speed | 921600 (use **115200** if uploads fail) |
| Everything else | default |

## 6. Wiring (EMG inputs)

Analog inputs use ADC1 pins only (ADC2 does not work while WiFi is on). Pins are labeled by GPIO number
on the board (`D34` = GPIO34, `VP` = GPIO36, `VN` = GPIO39). They sit together on one edge, right after `EN`.

| Channel | Board label | GPIO |
|---|---|---|
| CH1 | `VP` | 36 |
| CH2 | `VN` | 39 |
| CH3 | `D34` | 34 |
| CH4 | `D35` | 35 |
| CH5 | `D32` | 32 |
| CH6 | `D33` | 33 |
| CH7, CH8 | not available | sent as 0 |

The WROOM-32 only exposes six ADC1 channels (GPIO37/38 aren't broken out). CH7/CH8 need an external ADC
(e.g. MCP3208) if you want all 8.

Avoid `RX0`/`TX0` (USB serial), `EN` (reset), and GPIO 6–11 (flash).

## 7. Upload and run

1. Copy `emg_ws/secrets.example.h` to `emg_ws/secrets.h`. Set `AP_SSID` and `AP_PASS` in your local copy. Use a password of at least 8 characters.
2. Open `emg_ws/emg_ws.ino`, select the board and port, click **Upload**.
3. If the IDE shows "Connecting…" and fails, **hold the BOOT button** on the board until writing starts.
4. Open Serial Monitor at 115200 baud. The board creates the Wi-Fi network you configured at `192.168.4.1`.
5. Join that WiFi network from your computer (you'll lose normal internet while connected).
6. Start the dashboard (`npm run dev` in the project root), open http://localhost:3000, and click
   **Connect** with the URL `ws://192.168.4.1/ws`.

## Message format sent to the dashboard

JSON text frames over WebSocket, batched:

```json
{"hz":500,"samples":[[a0,a1,a2,a3,a4,a5,a6,a7],[a0,a1,a2,a3,a4,a5,a6,a7]]}
```

`hz` is the sample rate per channel; the dashboard uses it to keep the time axis steady (optional, it
falls back to a smoothed measurement). A single sample `{"adc":[a0,...,a7]}` also works. Values are raw
12-bit ADC counts (0–4095).

## Troubleshooting a choppy stream

- Try `WIFI_CHANNEL` 1, 6 or 11 in the sketch; campus/dorm 2.4 GHz is crowded.
- Keep the laptop close to the board.
- Turn off WiFi power saving on the laptop adapter (Device Manager → adapter → Power Management).
- Compare against **Simulate data** in the dashboard: if that's smooth, the issue is the radio link, not the chart.
