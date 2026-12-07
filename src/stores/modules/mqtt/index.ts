// @/stores/modules/mqtt/index.ts
import { defineStore } from 'pinia'
import { mqtt } from '@/api/modules'
import type { MQTTConfig } from '@/api/modules/mqtt'
import { repositories } from '@/services/database'
import { Capacitor } from '@capacitor/core'
import { isAxiosError } from 'axios'

/**
 * MQTT store.
 *
 * Manages MQTT broker configuration, loading state, and errors
 * for frontend MQTT connections.
 */
export const useMqttStore = defineStore('mqtt', {
  state: () => ({
    /**
     * MQTT broker configuration retrieved from the backend.
     */
    config: null as MQTTConfig | null,

    /**
     * Indicates whether the MQTT configuration is being fetched.
     */
    isLoading: false,

    /**
     * Stores the configuration loading error, if any.
     */
    error: null as string | null,
  }),

  getters: {
    /**
     * Get the current MQTT broker configuration.
     */
    getConfig: (state): MQTTConfig | null => state.config,

    /**
     * Check whether MQTT configuration has been loaded.
     */
    hasConfig: (state): boolean => state.config !== null,

    /**
     * Get the MQTT configuration loading state.
     */
    getIsLoading: (state): boolean => state.isLoading,

    /**
     * Get the current MQTT configuration error.
     */
    getError: (state): string | null => state.error,
  },

  actions: {
    /**
     * Fetches the MQTT broker configuration from the API.
     *
     * On success, updates the store and asynchronously caches the
     * configuration on native platforms.
     *
     * If the API request fails due to a network error, preserves the
     * existing configuration or falls back to the locally cached
     * configuration on native platforms.
     *
     * @param force - Whether to fetch the configuration again.
     * @returns A promise resolving with the MQTT configuration.
     */
    async fetchConfig(force = false): Promise<MQTTConfig> {
      if (this.config && !force) {
        return this.config
      }

      this.isLoading = true
      this.error = null

      try {
        const config = await mqtt.getConfig()

        this.config = config

        // Cache the configuration on native platforms without blocking the API response.
        if (Capacitor.isNativePlatform()) {
          void repositories.mqttConfig.save(config).catch(() => {})
        }

        return config
      } catch (error: unknown) {
        // Only fall back to cached data for network errors.
        if (isAxiosError(error) && !error.response) {
          // Preserve the existing configuration if already loaded.
          if (this.config) {
            return this.config
          }

          // Fall back to SQLite only on native platforms.
          if (Capacitor.isNativePlatform()) {
            try {
              const cachedConfig = await repositories.mqttConfig.get()

              if (cachedConfig) {
                this.config = cachedConfig
                return cachedConfig
              }
            } catch {
              // Continue with the original API error.
            }
          }
        }

        this.config = null
        this.error = 'Failed to load MQTT configuration.'

        throw error
      } finally {
        this.isLoading = false
      }
    },

    /**
     * Clear the cached MQTT configuration and any associated error.
     *
     * Useful when the user logs out.
     */
    clearConfig(): void {
      this.config = null
      this.error = null
      this.isLoading = false
    },
  },
})

export type MqttStore = ReturnType<typeof useMqttStore>
