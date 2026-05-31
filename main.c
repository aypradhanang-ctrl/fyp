#include <stdio.h>
#include <stdbool.h>
#include <stdint.h>
#include <math.h>
#include <string.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/event_groups.h"

#include "esp_log.h"
#include "esp_err.h"
#include "esp_event.h"
#include "esp_netif.h"
#include "esp_wifi.h"
#include "nvs_flash.h"
#include "esp_http_client.h"
#include "esp_crt_bundle.h"

#include "driver/gpio.h"
#include "driver/i2c.h"
#include "driver/ledc.h"

#include "esp_adc/adc_oneshot.h"
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"

#include "onewire_bus.h"
#include "ds18b20.h"
#include "cJSON.h"

// ======================================================
// Pin configuration
// ======================================================

#define DS18B20_GPIO        GPIO_NUM_5

#define SERVO_GPIO          GPIO_NUM_19

#define I2C_MASTER_SDA      GPIO_NUM_21
#define I2C_MASTER_SCL      GPIO_NUM_22
#define I2C_MASTER_PORT     I2C_NUM_0
#define I2C_MASTER_FREQ_HZ  100000

#define BH1750_ADDR         0x23
#define BH1750_ADDR_ALT     0x5C

#define WIFI_SSID           "rajeevsinghal"
#define WIFI_PASSWORD       "Singhal5256"
#define WIFI_MAX_RETRY      10

#define SUPABASE_URL        "https://ivhkidcawcairokpfmmv.supabase.co"
#define SUPABASE_ANON_KEY   "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml2aGtpZGNhd2NhaXJva3BmbW12Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4OTM4MDUsImV4cCI6MjA5MTQ2OTgwNX0.QMcILsqi2SunkW-PYJWQsSBy481hUq3Cvf3I2UcW4B4"
#define SUPABASE_SENSOR_DATA_URL SUPABASE_URL "/rest/v1/sensor_data"
#define SUPABASE_SERVO_COMMANDS_URL SUPABASE_URL "/rest/v1/servo_commands"

#define HTTP_RESPONSE_BUFFER_SIZE 2048
#define HTTP_CLIENT_RX_BUFFER_SIZE 2048
#define HTTP_CLIENT_TX_BUFFER_SIZE 2048

// GPIO34 = ADC1_CHANNEL_6 on classic ESP32
#define PH_ADC_UNIT         ADC_UNIT_1
#define PH_ADC_CHANNEL      ADC_CHANNEL_6
#define PH_ADC_ATTEN        ADC_ATTEN_DB_12

// If you are using the voltage divider I suggested earlier:
// pH SIG ---- 10k ---- ADC GPIO34 ---- 20k ---- GND
// ADC voltage = original signal * 2/3
// original signal = ADC voltage * 1.5
//
// If you connect directly after confirming signal is always below 3.3V,
// change this to 1.0f.
#define PH_VOLTAGE_MULTIPLIER  1.5f

// Replace these with your real calibration voltages.
#define PH7_VOLTAGE        2.50f
#define PH4_VOLTAGE        3.04f

// ======================================================
// Servo configuration
// ======================================================

#define SERVO_LEDC_MODE       LEDC_HIGH_SPEED_MODE
#define SERVO_LEDC_TIMER      LEDC_TIMER_0
#define SERVO_LEDC_CHANNEL    LEDC_CHANNEL_0
#define SERVO_LEDC_RES        LEDC_TIMER_16_BIT
#define SERVO_FREQ_HZ         50

#define SERVO_MIN_US          500
#define SERVO_MAX_US          2500
#define SERVO_PERIOD_US       20000
#define SERVO_HOME_ANGLE      0
#define SERVO_FEED_ANGLE      180
#define SERVO_MOVE_DELAY_MS   1500

// ======================================================
// Globals
// ======================================================

static const char *TAG = "MAIN";

static onewire_bus_handle_t s_onewire_bus = NULL;
static ds18b20_device_handle_t s_ds18b20 = NULL;
static bool s_ds18b20_found = false;

static adc_oneshot_unit_handle_t s_adc_handle = NULL;
static adc_cali_handle_t s_adc_cali_handle = NULL;
static bool s_adc_calibrated = false;
static bool s_bh1750_found = false;
static uint8_t s_bh1750_addr = BH1750_ADDR;
static EventGroupHandle_t s_wifi_event_group = NULL;
static int s_wifi_retry_count = 0;

#define WIFI_CONNECTED_BIT BIT0
#define WIFI_FAIL_BIT      BIT1

// ======================================================
// Wi-Fi
// ======================================================

static void wifi_event_handler(void *arg,
                               esp_event_base_t event_base,
                               int32_t event_id,
                               void *event_data)
{
    (void)arg;
    (void)event_data;

    if (event_base == WIFI_EVENT && event_id == WIFI_EVENT_STA_START) {
        esp_wifi_connect();
    } else if (event_base == WIFI_EVENT && event_id == WIFI_EVENT_STA_DISCONNECTED) {
        if (s_wifi_retry_count < WIFI_MAX_RETRY) {
            esp_wifi_connect();
            s_wifi_retry_count++;
            ESP_LOGW(TAG, "Retrying Wi-Fi connection (%d/%d)",
                     s_wifi_retry_count,
                     WIFI_MAX_RETRY);
        } else {
            xEventGroupSetBits(s_wifi_event_group, WIFI_FAIL_BIT);
        }
    } else if (event_base == IP_EVENT && event_id == IP_EVENT_STA_GOT_IP) {
        ip_event_got_ip_t *event = (ip_event_got_ip_t *)event_data;
        ESP_LOGI(TAG, "Wi-Fi connected. IP: " IPSTR, IP2STR(&event->ip_info.ip));
        s_wifi_retry_count = 0;
        xEventGroupSetBits(s_wifi_event_group, WIFI_CONNECTED_BIT);
    }
}

static void wifi_init_sta(void)
{
    s_wifi_event_group = xEventGroupCreate();

    ESP_ERROR_CHECK(nvs_flash_init());
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    esp_netif_create_default_wifi_sta();

    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));

    esp_event_handler_instance_t instance_any_id;
    esp_event_handler_instance_t instance_got_ip;

    ESP_ERROR_CHECK(esp_event_handler_instance_register(
        WIFI_EVENT,
        ESP_EVENT_ANY_ID,
        &wifi_event_handler,
        NULL,
        &instance_any_id
    ));

    ESP_ERROR_CHECK(esp_event_handler_instance_register(
        IP_EVENT,
        IP_EVENT_STA_GOT_IP,
        &wifi_event_handler,
        NULL,
        &instance_got_ip
    ));

    wifi_config_t wifi_config = {
        .sta = {
            .ssid = WIFI_SSID,
            .password = WIFI_PASSWORD,
            .threshold.authmode = WIFI_AUTH_WPA2_PSK,
            .sae_pwe_h2e = WPA3_SAE_PWE_BOTH,
        },
    };

    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wifi_config));
    ESP_ERROR_CHECK(esp_wifi_start());

    ESP_LOGI(TAG, "Connecting to Wi-Fi SSID: %s", WIFI_SSID);

    EventBits_t bits = xEventGroupWaitBits(
        s_wifi_event_group,
        WIFI_CONNECTED_BIT | WIFI_FAIL_BIT,
        pdFALSE,
        pdFALSE,
        portMAX_DELAY
    );

    if (bits & WIFI_CONNECTED_BIT) {
        ESP_LOGI(TAG, "Connected to Wi-Fi");
    } else if (bits & WIFI_FAIL_BIT) {
        ESP_LOGE(TAG, "Failed to connect to Wi-Fi");
    }
}

// ======================================================
// Supabase REST
// ======================================================

typedef struct {
    char data[HTTP_RESPONSE_BUFFER_SIZE];
    int length;
} http_response_t;

typedef struct {
    char id[37];
    int cycles;
} servo_command_t;

static esp_err_t http_event_handler(esp_http_client_event_t *evt)
{
    http_response_t *response = (http_response_t *)evt->user_data;

    if (evt->event_id == HTTP_EVENT_ON_DATA && response != NULL) {
        int copy_len = evt->data_len;
        int remaining = HTTP_RESPONSE_BUFFER_SIZE - response->length - 1;

        if (copy_len > remaining) {
            copy_len = remaining;
        }

        if (copy_len > 0) {
            memcpy(response->data + response->length, evt->data, copy_len);
            response->length += copy_len;
            response->data[response->length] = '\0';
        }
    }

    return ESP_OK;
}

static void supabase_set_headers(esp_http_client_handle_t client)
{
    ESP_ERROR_CHECK(esp_http_client_set_header(client, "apikey", SUPABASE_ANON_KEY));
    ESP_ERROR_CHECK(esp_http_client_set_header(client, "Authorization", "Bearer " SUPABASE_ANON_KEY));
    ESP_ERROR_CHECK(esp_http_client_set_header(client, "Content-Type", "application/json"));
}

static bool supabase_post_sensor_data(float ph, float temperature, float light_intensity)
{
    char json[160];
    snprintf(
        json,
        sizeof(json),
        "{\"ph\":%.2f,\"temperature\":%.2f,\"light_intensity\":%.2f}",
        ph,
        temperature,
        light_intensity
    );

    esp_http_client_config_t config = {
        .url = SUPABASE_SENSOR_DATA_URL,
        .method = HTTP_METHOD_POST,
        .crt_bundle_attach = esp_crt_bundle_attach,
        .buffer_size = HTTP_CLIENT_RX_BUFFER_SIZE,
        .buffer_size_tx = HTTP_CLIENT_TX_BUFFER_SIZE,
        .timeout_ms = 10000,
    };

    esp_http_client_handle_t client = esp_http_client_init(&config);
    if (client == NULL) {
        ESP_LOGE(TAG, "Failed to create sensor_data HTTP client");
        return false;
    }

    supabase_set_headers(client);
    ESP_ERROR_CHECK(esp_http_client_set_header(client, "Prefer", "return=minimal"));
    ESP_ERROR_CHECK(esp_http_client_set_post_field(client, json, strlen(json)));

    esp_err_t err = esp_http_client_perform(client);
    int status = esp_http_client_get_status_code(client);
    esp_http_client_cleanup(client);

    if (err != ESP_OK || status < 200 || status >= 300) {
        ESP_LOGW(TAG, "sensor_data insert failed: err=%s status=%d",
                 esp_err_to_name(err),
                 status);
        return false;
    }

    ESP_LOGI(TAG, "Inserted sensor_data row");
    return true;
}

static bool supabase_fetch_servo_command(servo_command_t *command)
{
    http_response_t response = {0};
    const char *url = SUPABASE_SERVO_COMMANDS_URL
        "?select=id,cycles"
        "&command=eq.feed"
        "&processed=eq.false"
        "&order=created_at.asc"
        "&limit=1";

    esp_http_client_config_t config = {
        .url = url,
        .method = HTTP_METHOD_GET,
        .event_handler = http_event_handler,
        .user_data = &response,
        .crt_bundle_attach = esp_crt_bundle_attach,
        .buffer_size = HTTP_CLIENT_RX_BUFFER_SIZE,
        .buffer_size_tx = HTTP_CLIENT_TX_BUFFER_SIZE,
        .timeout_ms = 10000,
    };

    esp_http_client_handle_t client = esp_http_client_init(&config);
    if (client == NULL) {
        ESP_LOGE(TAG, "Failed to create servo_commands HTTP client");
        return false;
    }

    supabase_set_headers(client);

    esp_err_t err = esp_http_client_perform(client);
    int status = esp_http_client_get_status_code(client);
    esp_http_client_cleanup(client);

    if (err != ESP_OK || status < 200 || status >= 300) {
        ESP_LOGW(TAG, "servo_commands poll failed: err=%s status=%d",
                 esp_err_to_name(err),
                 status);
        return false;
    }

    cJSON *root = cJSON_Parse(response.data);
    if (root == NULL) {
        ESP_LOGW(TAG, "Failed to parse servo_commands response: %s", response.data);
        return false;
    }

    cJSON *item = cJSON_GetArrayItem(root, 0);
    if (item == NULL) {
        cJSON_Delete(root);
        return false;
    }

    cJSON *id = cJSON_GetObjectItemCaseSensitive(item, "id");
    cJSON *cycles = cJSON_GetObjectItemCaseSensitive(item, "cycles");

    if (!cJSON_IsString(id) || id->valuestring == NULL) {
        cJSON_Delete(root);
        return false;
    }

    strlcpy(command->id, id->valuestring, sizeof(command->id));
    command->cycles = cJSON_IsNumber(cycles) ? cycles->valueint : 1;

    if (command->cycles < 1) {
        command->cycles = 1;
    }

    cJSON_Delete(root);
    return true;
}

static bool supabase_mark_servo_command_processed(const char *id)
{
    char url[160];
    snprintf(
        url,
        sizeof(url),
        SUPABASE_SERVO_COMMANDS_URL "?id=eq.%s",
        id
    );

    const char *json = "{\"processed\":true}";

    esp_http_client_config_t config = {
        .url = url,
        .method = HTTP_METHOD_PATCH,
        .crt_bundle_attach = esp_crt_bundle_attach,
        .buffer_size = HTTP_CLIENT_RX_BUFFER_SIZE,
        .buffer_size_tx = HTTP_CLIENT_TX_BUFFER_SIZE,
        .timeout_ms = 10000,
    };

    esp_http_client_handle_t client = esp_http_client_init(&config);
    if (client == NULL) {
        ESP_LOGE(TAG, "Failed to create servo_commands update HTTP client");
        return false;
    }

    supabase_set_headers(client);
    ESP_ERROR_CHECK(esp_http_client_set_header(client, "Prefer", "return=minimal"));
    ESP_ERROR_CHECK(esp_http_client_set_post_field(client, json, strlen(json)));

    esp_err_t err = esp_http_client_perform(client);
    int status = esp_http_client_get_status_code(client);
    esp_http_client_cleanup(client);

    if (err != ESP_OK || status < 200 || status >= 300) {
        ESP_LOGW(TAG, "servo_commands update failed: err=%s status=%d",
                 esp_err_to_name(err),
                 status);
        return false;
    }

    ESP_LOGI(TAG, "Marked servo command %s processed", id);
    return true;
}

// ======================================================
// I2C / BH1750
// ======================================================

static esp_err_t i2c_master_init(void)
{
    i2c_config_t conf = {
        .mode = I2C_MODE_MASTER,
        .sda_io_num = I2C_MASTER_SDA,
        .scl_io_num = I2C_MASTER_SCL,
        .sda_pullup_en = GPIO_PULLUP_ENABLE,
        .scl_pullup_en = GPIO_PULLUP_ENABLE,
        .master.clk_speed = I2C_MASTER_FREQ_HZ,
        .clk_flags = 0,
    };

    ESP_ERROR_CHECK(i2c_param_config(I2C_MASTER_PORT, &conf));

    return i2c_driver_install(
        I2C_MASTER_PORT,
        conf.mode,
        0,
        0,
        0
    );
}

static esp_err_t bh1750_write_cmd(uint8_t cmd)
{
    return i2c_master_write_to_device(
        I2C_MASTER_PORT,
        s_bh1750_addr,
        &cmd,
        1,
        pdMS_TO_TICKS(100)
    );
}

static bool i2c_device_present(uint8_t addr)
{
    i2c_cmd_handle_t probe = i2c_cmd_link_create();
    i2c_master_start(probe);
    i2c_master_write_byte(probe, (addr << 1) | I2C_MASTER_WRITE, true);
    i2c_master_stop(probe);

    esp_err_t err = i2c_master_cmd_begin(
        I2C_MASTER_PORT,
        probe,
        pdMS_TO_TICKS(100)
    );

    i2c_cmd_link_delete(probe);

    return err == ESP_OK;
}

static esp_err_t bh1750_init(void)
{
    if (i2c_device_present(BH1750_ADDR)) {
        s_bh1750_addr = BH1750_ADDR;
    } else if (i2c_device_present(BH1750_ADDR_ALT)) {
        s_bh1750_addr = BH1750_ADDR_ALT;
    } else {
        s_bh1750_found = false;
        ESP_LOGW(TAG, "BH1750 not found at 0x%02X or 0x%02X. Check SDA/SCL, power, GND, and ADDR pin.",
                 BH1750_ADDR,
                 BH1750_ADDR_ALT);
        return ESP_ERR_NOT_FOUND;
    }

    // Power on
    esp_err_t err = bh1750_write_cmd(0x01);
    if (err != ESP_OK) {
        s_bh1750_found = false;
        ESP_LOGW(TAG, "BH1750 power on failed at 0x%02X: %s",
                 s_bh1750_addr,
                 esp_err_to_name(err));
        return err;
    }
    vTaskDelay(pdMS_TO_TICKS(10));

    // Reset
    err = bh1750_write_cmd(0x07);
    if (err != ESP_OK) {
        s_bh1750_found = false;
        ESP_LOGW(TAG, "BH1750 reset failed at 0x%02X: %s",
                 s_bh1750_addr,
                 esp_err_to_name(err));
        return err;
    }
    vTaskDelay(pdMS_TO_TICKS(10));

    // Continuous high resolution mode
    err = bh1750_write_cmd(0x10);
    if (err != ESP_OK) {
        s_bh1750_found = false;
        ESP_LOGW(TAG, "BH1750 mode setup failed at 0x%02X: %s",
                 s_bh1750_addr,
                 esp_err_to_name(err));
        return err;
    }
    vTaskDelay(pdMS_TO_TICKS(180));

    s_bh1750_found = true;
    ESP_LOGI(TAG, "BH1750 initialized at 0x%02X", s_bh1750_addr);
    return ESP_OK;
}

static float bh1750_read_lux(void)
{
    if (!s_bh1750_found) {
        return NAN;
    }

    uint8_t data[2] = {0};

    esp_err_t err = i2c_master_read_from_device(
        I2C_MASTER_PORT,
        s_bh1750_addr,
        data,
        2,
        pdMS_TO_TICKS(100)
    );

    if (err != ESP_OK) {
        ESP_LOGW(TAG, "BH1750 read failed: %s", esp_err_to_name(err));
        return NAN;
    }

    uint16_t raw = ((uint16_t)data[0] << 8) | data[1];

    // BH1750 standard conversion
    float lux = raw / 1.2f;

    return lux;
}

// ======================================================
// Servo
// ======================================================

static uint32_t servo_angle_to_duty(int angle)
{
    if (angle < 0) {
        angle = 0;
    }

    if (angle > 180) {
        angle = 180;
    }

    int pulse_us = SERVO_MIN_US +
                   ((SERVO_MAX_US - SERVO_MIN_US) * angle) / 180;

    uint32_t max_duty = (1U << SERVO_LEDC_RES) - 1;
    return (pulse_us * max_duty) / SERVO_PERIOD_US;
}

static void servo_init(void)
{
    ledc_timer_config_t timer_conf = {
        .speed_mode = SERVO_LEDC_MODE,
        .timer_num = SERVO_LEDC_TIMER,
        .duty_resolution = SERVO_LEDC_RES,
        .freq_hz = SERVO_FREQ_HZ,
        .clk_cfg = LEDC_AUTO_CLK,
    };

    ESP_ERROR_CHECK(ledc_timer_config(&timer_conf));

    ledc_channel_config_t channel_conf = {
        .gpio_num = SERVO_GPIO,
        .speed_mode = SERVO_LEDC_MODE,
        .channel = SERVO_LEDC_CHANNEL,
        .timer_sel = SERVO_LEDC_TIMER,
        .duty = 0,
        .hpoint = 0,
    };

    ESP_ERROR_CHECK(ledc_channel_config(&channel_conf));

    ESP_LOGI(TAG, "Servo initialized on GPIO%d. PWM is off until a feed command arrives.",
             SERVO_GPIO);
}

static void servo_set_angle(int angle)
{
    if (angle < 0) {
        angle = 0;
    }

    if (angle > 180) {
        angle = 180;
    }

    uint32_t duty = servo_angle_to_duty(angle);

    ESP_ERROR_CHECK(ledc_set_duty(
        SERVO_LEDC_MODE,
        SERVO_LEDC_CHANNEL,
        duty
    ));

    ESP_ERROR_CHECK(ledc_update_duty(
        SERVO_LEDC_MODE,
        SERVO_LEDC_CHANNEL
    ));

    ESP_LOGI(TAG, "Servo angle set to %d degrees", angle);
}

static void servo_disable_pwm(void)
{
    ESP_ERROR_CHECK(ledc_stop(
        SERVO_LEDC_MODE,
        SERVO_LEDC_CHANNEL,
        0
    ));

    ESP_LOGI(TAG, "Servo PWM disabled");
}

static bool servo_run_feed_cycles(int cycles)
{
    if (cycles < 1) {
        ESP_LOGW(TAG, "Ignoring servo command with invalid cycle count: %d", cycles);
        return false;
    }

    ESP_LOGI(TAG, "Running servo feed command for %d cycle(s)", cycles);

    for (int i = 0; i < cycles; i++) {
        ESP_LOGI(TAG, "Servo feed cycle %d/%d", i + 1, cycles);

        servo_set_angle(SERVO_HOME_ANGLE);
        vTaskDelay(pdMS_TO_TICKS(SERVO_MOVE_DELAY_MS));
        servo_set_angle(SERVO_FEED_ANGLE);
        vTaskDelay(pdMS_TO_TICKS(SERVO_MOVE_DELAY_MS));
        servo_set_angle(SERVO_HOME_ANGLE);
        vTaskDelay(pdMS_TO_TICKS(SERVO_MOVE_DELAY_MS));
    }

    servo_disable_pwm();

    return true;
}

// ======================================================
// pH Sensor ADC
// ======================================================

static void ph_adc_init(void)
{
    adc_oneshot_unit_init_cfg_t init_config = {
        .unit_id = PH_ADC_UNIT,
        .ulp_mode = ADC_ULP_MODE_DISABLE,
    };

    ESP_ERROR_CHECK(adc_oneshot_new_unit(&init_config, &s_adc_handle));

    adc_oneshot_chan_cfg_t channel_config = {
        .bitwidth = ADC_BITWIDTH_DEFAULT,
        .atten = PH_ADC_ATTEN,
    };

    ESP_ERROR_CHECK(adc_oneshot_config_channel(
        s_adc_handle,
        PH_ADC_CHANNEL,
        &channel_config
    ));

#if ADC_CALI_SCHEME_LINE_FITTING_SUPPORTED
    adc_cali_line_fitting_config_t cali_config = {
        .unit_id = PH_ADC_UNIT,
        .atten = PH_ADC_ATTEN,
        .bitwidth = ADC_BITWIDTH_DEFAULT,
    };

    esp_err_t ret = adc_cali_create_scheme_line_fitting(
        &cali_config,
        &s_adc_cali_handle
    );

    if (ret == ESP_OK) {
        s_adc_calibrated = true;
        ESP_LOGI(TAG, "ADC calibration enabled");
    } else {
        s_adc_calibrated = false;
        ESP_LOGW(TAG, "ADC calibration not available");
    }
#else
    s_adc_calibrated = false;
    ESP_LOGW(TAG, "ADC calibration scheme not supported");
#endif

    ESP_LOGI(TAG, "pH ADC initialized on GPIO34 / ADC1_CHANNEL_6");
}

static float ph_read_adc_voltage(void)
{
    const int samples = 20;
    int raw_sum = 0;

    for (int i = 0; i < samples; i++) {
        int raw = 0;

        esp_err_t err = adc_oneshot_read(
            s_adc_handle,
            PH_ADC_CHANNEL,
            &raw
        );

        if (err == ESP_OK) {
            raw_sum += raw;
        } else {
            ESP_LOGW(TAG, "ADC read failed: %s", esp_err_to_name(err));
        }

        vTaskDelay(pdMS_TO_TICKS(10));
    }

    int raw_avg = raw_sum / samples;
    int voltage_mv = 0;

    if (s_adc_calibrated) {
        ESP_ERROR_CHECK(adc_cali_raw_to_voltage(
            s_adc_cali_handle,
            raw_avg,
            &voltage_mv
        ));

        return voltage_mv / 1000.0f;
    }

    // Fallback rough conversion if calibration is unavailable.
    // ESP32 ADC is not perfectly linear, so calibrated mode is better.
    return (raw_avg / 4095.0f) * 3.3f;
}

static float ph_read_sensor_voltage(void)
{
    float adc_voltage = ph_read_adc_voltage();

    // Convert the divided ADC voltage back to the original pH module signal voltage.
    float sensor_voltage = adc_voltage * PH_VOLTAGE_MULTIPLIER;

    return sensor_voltage;
}

static float ph_voltage_to_ph(float voltage)
{
    // Two-point calibration.
    // Replace PH7_VOLTAGE and PH4_VOLTAGE with your actual readings.
    float slope = (7.0f - 4.0f) / (PH7_VOLTAGE - PH4_VOLTAGE);
    float offset = 7.0f - slope * PH7_VOLTAGE;

    return slope * voltage + offset;
}

// ======================================================
// DS18B20
// ======================================================

static void ds18b20_init_sensor(void)
{
    onewire_bus_config_t bus_config = {
        .bus_gpio_num = DS18B20_GPIO,
        .flags = {
            .en_pull_up = true,
        }
    };

    onewire_bus_rmt_config_t rmt_config = {
        .max_rx_bytes = 10,
    };

    ESP_ERROR_CHECK(onewire_new_bus_rmt(
        &bus_config,
        &rmt_config,
        &s_onewire_bus
    ));

    onewire_device_iter_handle_t iter = NULL;
    onewire_device_t next_onewire_device = {0};

    ESP_ERROR_CHECK(onewire_new_device_iter(s_onewire_bus, &iter));

    ESP_LOGI(TAG, "Searching for DS18B20 on GPIO5...");

    esp_err_t search_result = onewire_device_iter_get_next(
        iter,
        &next_onewire_device
    );

    if (search_result == ESP_OK) {
        ds18b20_config_t ds_cfg = {};

        esp_err_t ret = ds18b20_new_device(
            &next_onewire_device,
            &ds_cfg,
            &s_ds18b20
        );

        if (ret == ESP_OK) {
            s_ds18b20_found = true;

            ESP_ERROR_CHECK(ds18b20_set_resolution(
                s_ds18b20,
                DS18B20_RESOLUTION_12B
            ));

            ESP_LOGI(TAG, "DS18B20 found. Address: %016llX",
                     next_onewire_device.address);
        } else {
            s_ds18b20_found = false;
            ESP_LOGW(TAG, "1-Wire device found, but it is not DS18B20");
        }
    } else {
        s_ds18b20_found = false;
        ESP_LOGW(TAG, "No DS18B20 found");
    }

    ESP_ERROR_CHECK(onewire_del_device_iter(iter));
}

static float ds18b20_read_temperature(void)
{
    if (!s_ds18b20_found || s_ds18b20 == NULL) {
        return NAN;
    }

    float temperature = 0.0f;

    ESP_ERROR_CHECK(ds18b20_trigger_temperature_conversion(
        s_ds18b20
    ));

    ESP_ERROR_CHECK(ds18b20_get_temperature(
        s_ds18b20,
        &temperature
    ));

    return temperature;
}

// ======================================================
// Main
// ======================================================

void app_main(void)
{
    ESP_LOGI(TAG, "Starting ESP32 sensor + servo project");

    wifi_init_sta();

    // Initialize devices
    ESP_ERROR_CHECK(i2c_master_init());
    esp_err_t bh1750_err = bh1750_init();
    if (bh1750_err != ESP_OK) {
        ESP_LOGW(TAG, "Continuing without BH1750 light sensor: %s",
                 esp_err_to_name(bh1750_err));
    }

    servo_init();
    ph_adc_init();
    ds18b20_init_sensor();

    while (1) {
        float temp_c = ds18b20_read_temperature();

        float lux = bh1750_read_lux();

        float ph_voltage = ph_read_sensor_voltage();
        float ph_value = ph_voltage_to_ph(ph_voltage);

        if (!isnan(temp_c)) {
            ESP_LOGI(TAG, "DS18B20 Temperature: %.2f C", temp_c);
        } else {
            ESP_LOGW(TAG, "DS18B20 Temperature: not available");
        }

        if (!isnan(lux)) {
            ESP_LOGI(TAG, "BH1750 Light: %.2f lux", lux);
        } else {
            ESP_LOGW(TAG, "BH1750 Light: not available");
        }

        ESP_LOGI(TAG, "pH voltage: %.3f V | pH value: %.2f",
                 ph_voltage,
                 ph_value);

        if (!isnan(temp_c) && !isnan(lux) && !isnan(ph_value)) {
            supabase_post_sensor_data(ph_value, temp_c, lux);
        } else {
            ESP_LOGW(TAG, "Skipping sensor_data insert because one or more readings are unavailable");
        }

        servo_command_t command = {0};
        if (supabase_fetch_servo_command(&command)) {
            ESP_LOGI(TAG, "Received servo command %s with %d cycle(s)",
                     command.id,
                     command.cycles);
            if (servo_run_feed_cycles(command.cycles)) {
                supabase_mark_servo_command_processed(command.id);
            } else {
                ESP_LOGW(TAG, "Servo command %s was not processed because the servo did not run",
                         command.id);
            }
        }

        ESP_LOGI(TAG, "--------------------------------");

        vTaskDelay(pdMS_TO_TICKS(2000));
    }
}
