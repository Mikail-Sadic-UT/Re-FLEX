/**
 * @file main.c
 * @brief Sleeve board bring-up with startup diagnostics and periodic FreeRTOS tasks.
 */

#include <inttypes.h>

#include "esp_chip_info.h"
#include "esp_flash.h"
#include "esp_idf_version.h"
#include "esp_log.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "led_strip.h"
#include "sdkconfig.h"

/** @brief Timing, color, and task settings for board bring-up. */
enum {
    HEARTBEAT_PERIOD_MS = 1000,       /**< Time between heartbeat messages. */
    RGB_UPDATE_PERIOD_MS = 30,        /**< Time between color updates. */
    RGB_HUE_STEP_DEG = 3,             /**< Hue advance per update, in degrees. */
    RGB_SATURATION = 255,             /**< HSV saturation (0-255). */
    RGB_BRIGHTNESS = 1,               /**< HSV brightness (0-255). */
    RGB_RMT_RESOLUTION_HZ = 10000000, /**< RMT clock for the WS2812 signal. */
    TASK_STACK_BYTES = 3072,          /**< Stack allocation per task, in bytes. */
    TASK_PRIORITY = 1,                /**< FreeRTOS priority for both tasks. */
};

static const char *const TAG = "reflex_sleeve";

/** @brief Log chip, SDK, free heap, and flash information once at startup. */
static void log_startup_info(void)
{
    esp_chip_info_t chip;
    esp_chip_info(&chip);

    ESP_LOGI(TAG, "ReFLEX sleeve | %s | %u core(s) | silicon revision %u.%u",
             CONFIG_IDF_TARGET, (unsigned)chip.cores,
             (unsigned)(chip.revision / 100), (unsigned)(chip.revision % 100));
    ESP_LOGI(TAG, "ESP-IDF %s | free heap %" PRIu32 " bytes",
             esp_get_idf_version(), esp_get_free_heap_size());

    uint32_t flash_size;
    const esp_err_t result = esp_flash_get_size(NULL, &flash_size);
    if (result == ESP_OK) {
        ESP_LOGI(TAG, "Flash: %" PRIu32 " MiB", flash_size / (1024U * 1024U));
    } else {
        ESP_LOGW(TAG, "Could not read flash size: %s", esp_err_to_name(result));
    }
}

/**
 * @brief Log uptime at fixed intervals using the FreeRTOS tick clock.
 * @param[in] arg Unused task argument.
 */
static void heartbeat_task(void *arg)
{
    (void)arg;
    const TickType_t period = pdMS_TO_TICKS(HEARTBEAT_PERIOD_MS);
    TickType_t last_wake = xTaskGetTickCount();

    for (;;) {
        xTaskDelayUntil(&last_wake, period);
        const int64_t uptime_seconds = esp_timer_get_time() / INT64_C(1000000);
        ESP_LOGI(TAG, "Heartbeat | uptime %" PRId64 " s", uptime_seconds);
    }
}

/**
 * @brief Cycle the onboard addressable LED through the HSV hue wheel.
 *
 * The LED GPIO is configured in the ReFLEX board bring-up menu. If the
 * driver fails, the task releases the LED and exits so the heartbeat can continue.
 *
 * @param[in] arg Unused task argument.
 */
static void color_wheel_task(void *arg)
{
    (void)arg;
    const led_strip_config_t strip_config = {
        .strip_gpio_num = CONFIG_REFLEX_RGB_LED_GPIO,
        .max_leds = 1,
        .led_model = LED_MODEL_WS2812,
        .color_component_format = LED_STRIP_COLOR_COMPONENT_FMT_GRB,
    };
    const led_strip_rmt_config_t rmt_config = {
        .resolution_hz = RGB_RMT_RESOLUTION_HZ,
    };

    led_strip_handle_t strip;
    esp_err_t result = led_strip_new_rmt_device(&strip_config, &rmt_config, &strip);
    if (result == ESP_OK) {
        ESP_LOGI(TAG, "RGB color wheel on GPIO %d", CONFIG_REFLEX_RGB_LED_GPIO);
        const TickType_t period = pdMS_TO_TICKS(RGB_UPDATE_PERIOD_MS);
        TickType_t last_wake = xTaskGetTickCount();
        uint16_t hue = 0;

        for (;;) {
            result = led_strip_set_pixel_hsv(strip, 0, hue, RGB_SATURATION, RGB_BRIGHTNESS);
            if (result != ESP_OK) {
                break;
            }
            result = led_strip_refresh(strip);
            if (result != ESP_OK) {
                break;
            }

            hue = (hue + RGB_HUE_STEP_DEG) % 360;
            xTaskDelayUntil(&last_wake, period);
        }

        led_strip_del(strip);
    }

    ESP_LOGW(TAG, "RGB color wheel stopped: %s", esp_err_to_name(result));
    vTaskDelete(NULL);
}

/** @brief Print startup diagnostics and launch the periodic tasks. */
void app_main(void)
{
    log_startup_info();

    if (xTaskCreate(heartbeat_task, "heartbeat", TASK_STACK_BYTES, NULL, TASK_PRIORITY, NULL) != pdPASS) {
        ESP_LOGE(TAG, "Could not start heartbeat task");
    }

    if (CONFIG_REFLEX_RGB_LED_GPIO < 0) {
        ESP_LOGI(TAG, "RGB LED disabled for this board");
    } else if (xTaskCreate(color_wheel_task, "color_wheel", TASK_STACK_BYTES, NULL, TASK_PRIORITY, NULL) != pdPASS) {
        ESP_LOGE(TAG, "Could not start RGB color wheel task");
    }
}
