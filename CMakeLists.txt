idf_component_register(
    SRCS "main.c"
    INCLUDE_DIRS "."
    REQUIRES
        driver
        esp_adc
        esp_event
        esp_http_client
        esp_netif
        esp_driver_ledc
        esp_driver_gpio
        esp-tls
        esp_wifi
        json
        nvs_flash
        ds18b20
        espressif__onewire_bus
)
