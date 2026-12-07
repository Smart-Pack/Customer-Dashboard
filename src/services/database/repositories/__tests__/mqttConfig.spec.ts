import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MQTTConfig } from '@/api/modules/mqtt'

import { getDatabase } from '../../database'
import { clear, get, save } from '../mqttConfig'

vi.mock('../../database', () => ({
  getDatabase: vi.fn<typeof import('../../database').getDatabase>(),
}))

/**
 * Mock SQLite database connection.
 */
const mockDatabase = {
  beginTransaction: vi.fn<() => Promise<void>>(),
  commitTransaction: vi.fn<() => Promise<void>>(),
  rollbackTransaction: vi.fn<() => Promise<void>>(),

  run: vi.fn<(statement: string, values?: unknown[], transaction?: boolean) => Promise<unknown>>(),

  query: vi.fn<
    (
      statement: string,
      values?: unknown[],
    ) => Promise<{
      values?: Record<string, unknown>[]
    }>
  >(),
}

/**
 * Sample MQTT configuration.
 */
const mockMQTTConfig: MQTTConfig = {
  host: '5848ed9496c8462bba6696c8aec939ea.s1.eu.hivemq.cloud',
  port: 8884,
  use_tls: true,
  username: 'smartpack-user',
  password: 'test-password',
}

/**
 * Sample SQLite MQTT configuration row.
 */
const mockCachedMQTTConfigRow = {
  ...mockMQTTConfig,
  use_tls: 1,
  cached_at: '2026-11-11T10:00:00.000Z',
}

describe('MQTTConfigRepository', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    mockDatabase.beginTransaction.mockResolvedValue(undefined)
    mockDatabase.commitTransaction.mockResolvedValue(undefined)
    mockDatabase.rollbackTransaction.mockResolvedValue(undefined)
    mockDatabase.run.mockResolvedValue(undefined)
    mockDatabase.query.mockResolvedValue({ values: [] })

    vi.mocked(getDatabase).mockResolvedValue(mockDatabase as never)
  })

  // ---------------------------------------------------------
  // save()
  // ---------------------------------------------------------

  describe('save()', () => {
    it('should save the MQTT configuration inside a transaction', async () => {
      await save(mockMQTTConfig)

      expect(getDatabase).toHaveBeenCalledOnce()
      expect(mockDatabase.beginTransaction).toHaveBeenCalledOnce()
      expect(mockDatabase.run).toHaveBeenCalledTimes(2)
      expect(mockDatabase.commitTransaction).toHaveBeenCalledOnce()
      expect(mockDatabase.rollbackTransaction).not.toHaveBeenCalled()
    })

    it('should delete the previous cached configuration before inserting', async () => {
      await save(mockMQTTConfig)

      expect(mockDatabase.run).toHaveBeenNthCalledWith(
        1,
        'DELETE FROM cached_mqtt_config',
        [],
        false,
      )

      expect(mockDatabase.run).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('INSERT INTO cached_mqtt_config'),
        expect.any(Array),
        false,
      )
    })

    it('should insert the correct MQTT configuration fields', async () => {
      await save(mockMQTTConfig)

      const insertValues = mockDatabase.run.mock.calls[1]?.[1] as unknown[]

      expect(insertValues).toEqual([
        1,
        mockMQTTConfig.host,
        mockMQTTConfig.port,
        1,
        mockMQTTConfig.username,
        mockMQTTConfig.password,
        expect.any(String),
      ])
    })

    it('should convert use_tls into a SQLite integer', async () => {
      const config = {
        ...mockMQTTConfig,
        use_tls: false,
      }

      await save(config)

      const insertValues = mockDatabase.run.mock.calls[1]?.[1] as unknown[]

      expect(insertValues?.[3]).toBe(0)
    })

    it('should generate a cached_at timestamp', async () => {
      await save(mockMQTTConfig)

      const insertValues = mockDatabase.run.mock.calls[1]?.[1] as unknown[]
      const cachedAt = insertValues?.[6] as string

      expect(cachedAt).toEqual(expect.any(String))
      expect(new Date(cachedAt).toISOString()).toBe(cachedAt)
    })

    it('should rollback the transaction when saving fails', async () => {
      const error = new Error('Failed to insert MQTT configuration')

      mockDatabase.run.mockResolvedValueOnce(undefined).mockRejectedValueOnce(error)

      await expect(save(mockMQTTConfig)).rejects.toThrow(error)

      expect(mockDatabase.beginTransaction).toHaveBeenCalledOnce()
      expect(mockDatabase.rollbackTransaction).toHaveBeenCalledOnce()
      expect(mockDatabase.commitTransaction).not.toHaveBeenCalled()
    })

    it('should preserve the original error if rollback also fails', async () => {
      const saveError = new Error('Failed to insert MQTT configuration')
      const rollbackError = new Error('Rollback failed')

      mockDatabase.run.mockResolvedValueOnce(undefined).mockRejectedValueOnce(saveError)

      mockDatabase.rollbackTransaction.mockRejectedValueOnce(rollbackError)

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

      await expect(save(mockMQTTConfig)).rejects.toThrow(saveError)

      expect(mockDatabase.rollbackTransaction).toHaveBeenCalledOnce()

      consoleSpy.mockRestore()
    })
  })

  // ---------------------------------------------------------
  // get()
  // ---------------------------------------------------------

  describe('get()', () => {
    it('should return the cached MQTT configuration', async () => {
      mockDatabase.query.mockResolvedValueOnce({
        values: [mockCachedMQTTConfigRow],
      })

      const result = await get()

      expect(result).toEqual(mockMQTTConfig)
    })

    it('should return null when no cached MQTT configuration exists', async () => {
      mockDatabase.query.mockResolvedValueOnce({
        values: [],
      })

      const result = await get()

      expect(result).toBeNull()
    })

    it('should retrieve the configuration from cached_mqtt_config', async () => {
      await get()

      expect(mockDatabase.query).toHaveBeenCalledWith('SELECT * FROM cached_mqtt_config LIMIT 1')
    })

    it('should convert SQLite integer values into booleans', async () => {
      mockDatabase.query.mockResolvedValueOnce({
        values: [
          {
            ...mockCachedMQTTConfigRow,
            use_tls: 0,
          },
        ],
      })

      const result = await get()

      expect(result?.use_tls).toBe(false)
    })
  })

  // ---------------------------------------------------------
  // clear()
  // ---------------------------------------------------------

  describe('clear()', () => {
    it('should delete the cached MQTT configuration', async () => {
      await clear()

      expect(getDatabase).toHaveBeenCalledOnce()

      expect(mockDatabase.run).toHaveBeenCalledWith('DELETE FROM cached_mqtt_config', [], false)
    })

    it('should not start a transaction when clearing the configuration', async () => {
      await clear()

      expect(mockDatabase.beginTransaction).not.toHaveBeenCalled()
      expect(mockDatabase.commitTransaction).not.toHaveBeenCalled()
    })
  })
})
