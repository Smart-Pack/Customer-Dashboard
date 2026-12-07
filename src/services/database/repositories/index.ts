/**
 * @module database/repositories
 * @description Barrel export for SQLite repositories used by the dashboard.
 */

import * as users from './users'
import * as syncMetadata from './syncMetadata'
import * as groups from './groups'
import * as groupMembers from './groupMembers'
import * as smartpacks from './smartpacks'
import * as bluetoothSensorMeasurements from './bluetoothSensorMeasurements'
import * as smartpackSensorMeasurements from './smartpackSensorMeasurements'
import * as notifications from './notifications'
import * as notificationPreferences from './notificationPreferences'
import * as mqttConfig from './mqttConfig'

/**
 * Clears all account-specific cached data.
 *
 * Register each new account-specific repository here
 * when adding its clear operation.
 */
async function clearAll(): Promise<void> {
  await users.clear()
  await syncMetadata.clear()
  await notificationPreferences.clear()
  await notifications.clear()
  await smartpackSensorMeasurements.clear()
  await bluetoothSensorMeasurements.clear()
  await smartpacks.clear()
  await groupMembers.clear()
  await groups.clear()
  await mqttConfig.clear()
}

const repositories = {
  users,
  syncMetadata,
  notificationPreferences,
  notifications,
  groups,
  groupMembers,
  smartpackSensorMeasurements,
  bluetoothSensorMeasurements,
  smartpacks,
  mqttConfig,
  clearAll,
}

export {
  users,
  syncMetadata,
  notificationPreferences,
  notifications,
  groupMembers,
  groups,
  smartpackSensorMeasurements,
  bluetoothSensorMeasurements,
  smartpacks,
  mqttConfig,
  clearAll,
}

export default repositories
