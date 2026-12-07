# MQTT Store

## Overview

The MQTT store manages the MQTT broker configuration used by the SmartPack Customer Dashboard.

It provides a centralized way for components and services to access MQTT connection configuration using Pinia. It also supports caching the configuration in SQLite on native platforms to allow MQTT connections when the backend API is unavailable.

## Responsibilities

The MQTT store is responsible for:

* Managing the MQTT broker configuration.
* Tracking configuration loading state and errors.
* Fetching MQTT configuration from the backend API.
* Caching successfully retrieved configuration in SQLite on native platforms.
* Falling back to the locally cached configuration when a network request fails.
* Providing getters for accessing MQTT configuration and loading state.
* Providing actions for fetching and clearing MQTT configuration.

## State

The store maintains state for:

* MQTT broker configuration, including host, port, TLS settings, username, and password.
* Configuration loading state.
* Configuration loading error.

## Getters

The store provides getters for accessing MQTT state, including:

* Current MQTT configuration.
* Whether MQTT configuration has been loaded.
* Configuration loading state.
* Current configuration error.

## Actions

The store provides actions for:

* Fetching MQTT configuration from the backend API.
* Returning the existing configuration when already loaded.
* Forcing a fresh configuration request.
* Saving successfully retrieved configuration to SQLite on native platforms.
* Loading cached configuration when the API request fails due to a network error.
* Preserving the existing configuration when a forced refresh fails due to a network error.
* Clearing MQTT configuration and associated error state.

## Usage

Components and services should access MQTT configuration through the Pinia store rather than fetching or maintaining duplicate broker configuration locally.

```ts
import { useMqttStore } from '@/stores'

const mqttStore = useMqttStore()

await mqttStore.fetchConfig()

const config = mqttStore.getConfig
```

To force a fresh configuration request:

```ts
await mqttStore.fetchConfig(true)
```

## SQLite Caching

On native platforms, successfully retrieved MQTT configuration is saved using the MQTT configuration repository.

When the backend API is unavailable due to a network error, the store attempts to retrieve the previously cached configuration from SQLite.

SQLite caching is not used on web platforms.

## Testing

The MQTT store has unit tests covering its default state, getters, configuration fetching, forced refresh, SQLite caching, network-error fallback, error handling, and configuration clearing.

Tests are located under:

```text
src/stores/modules/mqtt/__tests__/
```

Run the store tests with:

```bash
pnpm vitest run src/stores/modules/mqtt/__tests__/index.spec.ts
```
