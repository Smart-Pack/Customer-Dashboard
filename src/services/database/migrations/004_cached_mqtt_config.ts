import type { SQLiteDBConnection } from '@capacitor-community/sqlite'

/**
 * Creates the cached MQTT configuration table.
 *
 * Stores the MQTT broker configuration locally so the application
 * can establish MQTT connections without fetching the configuration
 * from the API on every connection.
 *
 * @param database - Active SQLite database connection.
 */
export async function up(database: SQLiteDBConnection): Promise<void> {
  await database.execute(
    `
      CREATE TABLE IF NOT EXISTS cached_mqtt_config (
        id INTEGER PRIMARY KEY NOT NULL DEFAULT 1,

        host TEXT NOT NULL,

        port INTEGER NOT NULL,

        use_tls INTEGER NOT NULL DEFAULT 1 CHECK (
          use_tls IN (0, 1)
        ),

        username TEXT NOT NULL,

        password TEXT NOT NULL,

        cached_at TEXT NOT NULL,

        CHECK (id = 1)
      );
    `,
    false,
  )
}

/**
 * Removes the cached MQTT configuration table.
 *
 * @param database - Active SQLite database connection.
 */
export async function down(database: SQLiteDBConnection): Promise<void> {
  await database.execute(`DROP TABLE IF EXISTS cached_mqtt_config;`, false)
}
