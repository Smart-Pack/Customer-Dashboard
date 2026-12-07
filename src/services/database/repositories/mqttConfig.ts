import { getDatabase } from '../database'
import type { MQTTConfig } from '@/api/modules/mqtt'

/**
 * SQLite representation of the cached MQTT configuration.
 *
 * SQLite stores booleans as INTEGER (0 or 1).
 */
interface CachedMQTTConfigRow extends Omit<MQTTConfig, 'use_tls'> {
  use_tls: number
  cached_at: string
}

/**
 * Save or replace the cached MQTT broker configuration.
 *
 * The application uses one MQTT configuration per installation,
 * so an existing configuration is replaced atomically.
 */
export async function save(config: MQTTConfig): Promise<void> {
  const database = await getDatabase()

  let transactionStarted = false

  try {
    await database.beginTransaction()
    transactionStarted = true

    // Remove any previously cached configuration.
    await database.run('DELETE FROM cached_mqtt_config', [], false)

    await database.run(
      `
      INSERT INTO cached_mqtt_config (
        id,
        host,
        port,
        use_tls,
        username,
        password,
        cached_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      [
        1,
        config.host,
        config.port,
        config.use_tls ? 1 : 0,
        config.username,
        config.password,
        new Date().toISOString(),
      ],
      false,
    )

    await database.commitTransaction()
    transactionStarted = false
  } catch (error) {
    if (transactionStarted) {
      try {
        await database.rollbackTransaction()
      } catch (rollbackError) {
        console.error('[MQTTConfigRepository] Failed to rollback transaction:', rollbackError)
      }
    }

    console.error('[MQTTConfigRepository] Failed to save MQTT configuration:', error)
    throw error
  }
}

/**
 * Retrieve the cached MQTT broker configuration.
 *
 * Returns null when no configuration has been cached.
 */
export async function get(): Promise<MQTTConfig | null> {
  const database = await getDatabase()

  const result = await database.query('SELECT * FROM cached_mqtt_config LIMIT 1')

  const row = result.values?.[0] as CachedMQTTConfigRow | undefined

  if (!row) {
    return null
  }

  return {
    host: row.host,
    port: row.port,
    use_tls: row.use_tls === 1,
    username: row.username,
    password: row.password,
  }
}

/**
 * Clear the cached MQTT broker configuration.
 *
 * Call this when the cached configuration should no longer be used.
 */
export async function clear(): Promise<void> {
  const database = await getDatabase()

  await database.run('DELETE FROM cached_mqtt_config', [], false)
}
