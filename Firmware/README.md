# Firmware

- [Arm firmware](arm/) is the ESP-IDF project for the arm controller.
- [Sleeve firmware](sleeve/) is the ESP-IDF project for sleeve EMG acquisition and gesture recognition.

Both projects default to **ESP32-S3**. The current bring-up apps print startup diagnostics and a once-per-second heartbeat while cycling the onboard RGB LED.

## Set up VS Code

1. Install **ESP-IDF v6.1.1** and its tools using the Espressif Installation Manager. [Installation guide](https://docs.espressif.com/projects/esp-idf/en/v6.1.1/esp32s3/get-started/windows-setup.html)
2. Install Espressif’s **ESP-IDF** extension for VS Code. Open [ReFLEX.code-workspace](../ReFLEX.code-workspace) using **File → Open Workspace from File**. [Extension setup guide](https://docs.espressif.com/projects/vscode-esp-idf-extension/en/latest/installation.html)
3. Run **ESP-IDF: Pick a Workspace Folder** and choose **Arm Firmware** or **Sleeve Firmware**. If prompted to select an ESP-IDF version, choose **v6.1.1**.

## Build, flash, and monitor

1. Connect the board with a USB data cable to its USB-to-UART port. In VS Code, select the board’s serial port and use **ESP-IDF: Select Flash Method** to choose **UART**.
2. Click **Build, Flash and Start a Monitor on Your Device** in the ESP-IDF status bar, or run the same command from the Command Palette. The monitor shows the startup messages and heartbeat. [ESP-IDF command reference](https://docs.espressif.com/projects/vscode-esp-idf-extension/en/latest/commands.html)
