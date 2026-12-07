import { beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/client'
import { NOTIFICATIONS } from '@/api/endpoints'
import { fetchPaginatedWithCache, repositories } from '@/services/database'
import type { ItemNotFoundError } from '@/api/types'
import { isMobile } from '@/utils/platform'
import {
  edit,
  editWithCache,
  getById,
  list,
  listWithCache,
  markRead,
  markReadUpToIdWithCache,
} from '../modules/notifications'

import type {
  BulkReadNotificationsResponse,
  Notification,
  NotificationListResult,
  NotificationQueryParams,
  UpdateNotificationPayload,
} from '../modules/notifications'

vi.mock('@/api/client', () => ({
  default: {
    get: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
    patch: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
    post: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  },
}))

vi.mock('@/services/database', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/database')>()

  return {
    ...actual,
    fetchPaginatedWithCache: vi.fn<typeof actual.fetchPaginatedWithCache>(),
    repositories: {
      ...actual.repositories,
      notifications: {
        ...actual.repositories.notifications,
        save: vi.fn<typeof actual.repositories.notifications.save>(),
        getById: vi.fn<typeof actual.repositories.notifications.getById>(),
        saveList: vi.fn<typeof actual.repositories.notifications.saveList>(),
        getPaginated: vi.fn<typeof actual.repositories.notifications.getPaginated>(),
        markReadUpToId: vi.fn<typeof actual.repositories.notifications.markReadUpToId>(),
      },
    },
  }
})
vi.mock('@/utils/platform', () => ({
  isMobile: vi.fn<() => boolean>(),
}))

const mockNotification: Notification = {
  id: 1,
  notification_type: 'general',
  title: 'Test notification',
  body: 'This is a test notification.',
  url: '/dashboard',
  data: {},
  read_at: null,
  dismissed_at: null,
  is_read: false,
  is_dismissed: false,
  created: '2026-10-26T10:00:00Z',
  updated: '2026-10-26T10:00:00Z',
}

const mockPaginatedResponse: NotificationListResult = {
  count: 1,
  next: null,
  previous: null,
  results: [mockNotification],
}

const mockBulkReadResponse: BulkReadNotificationsResponse = {
  detail: 'Notifications successfully marked as read.',
  updated_count: 3,
}

const createApiError = (status: number): ItemNotFoundError =>
  Object.assign(new Error('Request failed'), {
    response: { status },
  }) as ItemNotFoundError

describe('notifications API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('list', () => {
    it('fetches notifications without query parameters', async () => {
      vi.mocked(apiClient.get).mockResolvedValueOnce({
        data: mockPaginatedResponse,
      })

      const result = await list()

      expect(apiClient.get).toHaveBeenCalledWith(NOTIFICATIONS.COLLECTION)
      expect(result).toEqual(mockPaginatedResponse)
    })

    it('fetches notifications with query parameters', async () => {
      vi.mocked(apiClient.get).mockResolvedValueOnce({
        data: mockPaginatedResponse,
      })

      const params = {
        page: 2,
        page_size: 10,
        is_read: false,
        is_dismissed: false,
        status: 'unread_not_dismissed' as const,
        notification_type: 'general',
      }

      const result = await list(params)

      const expectedUrl = NOTIFICATIONS.collectionWithQuery(params)

      expect(apiClient.get).toHaveBeenCalledWith(expectedUrl)

      const parsedUrl = new URL(expectedUrl, 'http://localhost')
      expect(parsedUrl.searchParams.get('page')).toBe('2')
      expect(parsedUrl.searchParams.get('page_size')).toBe('10')
      expect(parsedUrl.searchParams.get('is_read')).toBe('false')
      expect(parsedUrl.searchParams.get('is_dismissed')).toBe('false')
      expect(parsedUrl.searchParams.get('status')).toBe('unread_not_dismissed')
      expect(parsedUrl.searchParams.get('notification_type')).toBe('general')
      expect(result).toEqual(mockPaginatedResponse)
    })

    it('propagates errors when the request fails', async () => {
      const error = new Error('Network error')
      vi.mocked(apiClient.get).mockRejectedValueOnce(error)

      await expect(list()).rejects.toThrow('Network error')
    })
  })
  describe('listWithCache', () => {
    const params: NotificationQueryParams = {
      page: 1,
      page_size: 10,
    }

    const result = mockPaginatedResponse

    it('passes the correct options to fetchPaginatedWithCache', async () => {
      vi.mocked(fetchPaginatedWithCache).mockResolvedValueOnce(result)

      await listWithCache(params)

      expect(fetchPaginatedWithCache).toHaveBeenCalledWith({
        fetcher: expect.any(Function),
        params,
        save: expect.any(Function),
        getCached: expect.any(Function),
      })
    })

    it('uses list as the API fetcher', async () => {
      vi.mocked(fetchPaginatedWithCache).mockImplementationOnce(async ({ fetcher }) =>
        fetcher(params),
      )

      vi.mocked(apiClient.get).mockResolvedValueOnce({
        data: result,
      })

      await listWithCache(params)

      expect(apiClient.get).toHaveBeenCalledWith(NOTIFICATIONS.collectionWithQuery(params))
    })

    it('passes fetched notifications to the repository saveList function', async () => {
      vi.mocked(fetchPaginatedWithCache).mockImplementationOnce(async ({ save }) => {
        await save([mockNotification])
        return result
      })

      await listWithCache(params)

      expect(repositories.notifications.saveList).toHaveBeenCalledExactlyOnceWith([
        mockNotification,
      ])
    })

    it('retrieves cached notifications using the repository getPaginated function', async () => {
      vi.mocked(fetchPaginatedWithCache).mockImplementationOnce(async ({ getCached }) => {
        await getCached(params)
        return result
      })

      await listWithCache(params)

      expect(repositories.notifications.getPaginated).toHaveBeenCalledExactlyOnceWith(params)
    })
  })
  describe('getById', () => {
    it('fetches a notification by ID', async () => {
      vi.mocked(apiClient.get).mockResolvedValueOnce({
        data: mockNotification,
      })

      const result = await getById({ id: 1 })

      expect(apiClient.get).toHaveBeenCalledWith(NOTIFICATIONS.detail(1))
      expect(result).toEqual(mockNotification)
    })

    it('supports string IDs', async () => {
      vi.mocked(apiClient.get).mockResolvedValueOnce({
        data: mockNotification,
      })

      await getById({ id: '1' })

      expect(apiClient.get).toHaveBeenCalledWith(NOTIFICATIONS.detail('1'))
    })

    it('sets a helpful message and reload flag when the notification is not found', async () => {
      vi.mocked(apiClient.get).mockRejectedValueOnce(createApiError(404))

      await expect(getById({ id: 99 })).rejects.toMatchObject({
        message: 'Notification with ID 99 not found. It may have been deleted.',
        reload: true,
        response: { status: 404 },
      })
    })

    it('propagates errors other than 404', async () => {
      const error = createApiError(500)
      vi.mocked(apiClient.get).mockRejectedValueOnce(error)

      await expect(getById({ id: 1 })).rejects.toBe(error)
    })
  })

  describe('edit', () => {
    it('updates a notification', async () => {
      const payload: UpdateNotificationPayload = {
        read_at: '2026-10-26T11:00:00Z',
      }

      const updatedNotification: Notification = {
        ...mockNotification,
        read_at: payload.read_at ?? null,
        is_read: true,
      }

      vi.mocked(apiClient.patch).mockResolvedValueOnce({
        data: updatedNotification,
      })

      const result = await edit(1, payload)

      expect(apiClient.patch).toHaveBeenCalledWith(NOTIFICATIONS.detail(1), payload)
      expect(result).toEqual(updatedNotification)
    })

    it('supports dismissing a notification', async () => {
      const payload: UpdateNotificationPayload = {
        dismissed_at: '2026-10-26T11:00:00Z',
      }

      const updatedNotification: Notification = {
        ...mockNotification,
        dismissed_at: payload.dismissed_at ?? null,
        is_dismissed: true,
      }

      vi.mocked(apiClient.patch).mockResolvedValueOnce({
        data: updatedNotification,
      })

      const result = await edit(1, payload)

      expect(apiClient.patch).toHaveBeenCalledWith(NOTIFICATIONS.detail(1), payload)
      expect(result).toEqual(updatedNotification)
    })

    it('allows clearing notification timestamps', async () => {
      const payload: UpdateNotificationPayload = {
        read_at: null,
        dismissed_at: null,
      }

      vi.mocked(apiClient.patch).mockResolvedValueOnce({
        data: mockNotification,
      })

      await edit(1, payload)

      expect(apiClient.patch).toHaveBeenCalledWith(NOTIFICATIONS.detail(1), payload)
    })

    it('sets a helpful message and reload flag when the notification is not found', async () => {
      vi.mocked(apiClient.patch).mockRejectedValueOnce(createApiError(404))

      await expect(edit(99, { read_at: '2026-10-26T11:00:00Z' })).rejects.toMatchObject({
        message: 'Notification with ID 99 not found. It may have been deleted.',
        reload: true,
        response: { status: 404 },
      })
    })

    it('propagates errors other than 404', async () => {
      const error = createApiError(500)
      vi.mocked(apiClient.patch).mockRejectedValueOnce(error)

      await expect(edit(1, { read_at: null })).rejects.toBe(error)
    })
  })
  describe('editWithCache', () => {
    const payload: UpdateNotificationPayload = {
      read_at: '2026-10-26T11:00:00Z',
    }

    const updatedNotification: Notification = {
      ...mockNotification,
      read_at: payload.read_at ?? null,
      is_read: true,
    }

    beforeEach(() => {
      vi.mocked(isMobile).mockReturnValue(false)
    })

    it('updates a notification without saving to cache on web', async () => {
      vi.mocked(apiClient.patch).mockResolvedValueOnce({
        data: updatedNotification,
      })

      const result = await editWithCache(1, payload)

      expect(apiClient.patch).toHaveBeenCalledWith(NOTIFICATIONS.detail(1), payload)
      expect(result).toEqual(updatedNotification)
      expect(repositories.notifications.save).not.toHaveBeenCalled()
    })

    it('updates a notification and saves it to cache on mobile', async () => {
      vi.mocked(isMobile).mockReturnValue(true)
      vi.mocked(apiClient.patch).mockResolvedValueOnce({
        data: updatedNotification,
      })
      vi.mocked(repositories.notifications.save).mockResolvedValueOnce(undefined)

      const result = await editWithCache(1, payload)

      expect(result).toEqual(updatedNotification)
      expect(repositories.notifications.save).toHaveBeenCalledWith(updatedNotification)
    })

    it('updates the cached notification when a network error occurs on mobile', async () => {
      const networkError = Object.assign(new Error('Network Error'), {
        isAxiosError: true,
      })

      const cachedNotification = {
        ...mockNotification,
        cached_at: '2026-10-26T10:00:00Z',
      }

      const expectedNotification: Notification = {
        ...cachedNotification,
        ...payload,
        is_read: mockNotification.is_read,
      }

      vi.mocked(isMobile).mockReturnValue(true)
      vi.mocked(apiClient.patch).mockRejectedValueOnce(networkError)
      vi.mocked(repositories.notifications.getById).mockResolvedValueOnce(cachedNotification)
      vi.mocked(repositories.notifications.save).mockResolvedValueOnce(undefined)

      const result = await editWithCache(1, payload)

      expect(repositories.notifications.getById).toHaveBeenCalledWith(1)
      expect(repositories.notifications.save).toHaveBeenCalledWith(expectedNotification)
      expect(result).toEqual(expectedNotification)
    })

    it('rethrows the network error when the notification is not cached', async () => {
      const networkError = Object.assign(new Error('Network Error'), {
        isAxiosError: true,
      })

      vi.mocked(isMobile).mockReturnValue(true)
      vi.mocked(apiClient.patch).mockRejectedValueOnce(networkError)
      vi.mocked(repositories.notifications.getById).mockResolvedValueOnce(null)

      await expect(editWithCache(1, payload)).rejects.toBe(networkError)

      expect(repositories.notifications.save).not.toHaveBeenCalled()
    })

    it('rethrows API errors other than network errors on mobile', async () => {
      const error = createApiError(500)

      vi.mocked(isMobile).mockReturnValue(true)
      vi.mocked(apiClient.patch).mockRejectedValueOnce(error)

      await expect(editWithCache(1, payload)).rejects.toBe(error)

      expect(repositories.notifications.getById).not.toHaveBeenCalled()
      expect(repositories.notifications.save).not.toHaveBeenCalled()
    })

    it('rethrows network errors on web without updating the cache', async () => {
      const networkError = Object.assign(new Error('Network Error'), {
        isAxiosError: true,
      })

      vi.mocked(apiClient.patch).mockRejectedValueOnce(networkError)

      await expect(editWithCache(1, payload)).rejects.toBe(networkError)

      expect(repositories.notifications.getById).not.toHaveBeenCalled()
      expect(repositories.notifications.save).not.toHaveBeenCalled()
    })

    it('rethrows errors when saving the updated notification to cache fails', async () => {
      const cacheError = new Error('Failed to save notification')

      vi.mocked(isMobile).mockReturnValue(true)
      vi.mocked(apiClient.patch).mockResolvedValueOnce({
        data: updatedNotification,
      })
      vi.mocked(repositories.notifications.save).mockRejectedValueOnce(cacheError)

      await expect(editWithCache(1, payload)).rejects.toBe(cacheError)
    })

    it('rethrows errors when retrieving the cached notification fails', async () => {
      const cacheError = new Error('Failed to retrieve notification')

      vi.mocked(isMobile).mockReturnValue(true)
      vi.mocked(apiClient.patch).mockRejectedValueOnce(
        Object.assign(new Error('Network Error'), { isAxiosError: true }),
      )
      vi.mocked(repositories.notifications.getById).mockRejectedValueOnce(cacheError)

      await expect(editWithCache(1, payload)).rejects.toBe(cacheError)
    })
  })
  describe('markRead', () => {
    it('marks notifications as read up to the specified notification ID', async () => {
      vi.mocked(apiClient.post).mockResolvedValueOnce({
        data: mockBulkReadResponse,
      })

      const latestNotificationId = 103

      const result = await markRead(latestNotificationId)

      expect(apiClient.post).toHaveBeenCalledWith(NOTIFICATIONS.MARK_READ, {
        latest_notification_id: latestNotificationId,
      })

      expect(result).toEqual(mockBulkReadResponse)
    })

    it('returns zero when no unread notifications match', async () => {
      const response: BulkReadNotificationsResponse = {
        detail: 'Notifications successfully marked as read.',
        updated_count: 0,
      }

      vi.mocked(apiClient.post).mockResolvedValueOnce({
        data: response,
      })

      const result = await markRead(103)

      expect(result.updated_count).toBe(0)
    })

    it('propagates errors when the request fails', async () => {
      const error = new Error('Network error')
      vi.mocked(apiClient.post).mockRejectedValueOnce(error)

      await expect(markRead(103)).rejects.toThrow('Network error')
    })
  })
  describe('markReadUpToIdWithCache', () => {
    const latestNotificationId = 3

    beforeEach(() => {
      vi.mocked(isMobile).mockReturnValue(false)
    })

    it('marks notifications as read through the API on web', async () => {
      vi.mocked(apiClient.post).mockResolvedValueOnce({
        data: mockBulkReadResponse,
      })

      const result = await markReadUpToIdWithCache(latestNotificationId)

      expect(apiClient.post).toHaveBeenCalledWith(NOTIFICATIONS.MARK_READ, {
        latest_notification_id: latestNotificationId,
      })
      expect(repositories.notifications.markReadUpToId).not.toHaveBeenCalled()
      expect(result).toEqual(mockBulkReadResponse)
    })

    it('updates the local cache when the API succeeds on mobile', async () => {
      vi.mocked(isMobile).mockReturnValue(true)
      vi.mocked(apiClient.post).mockResolvedValueOnce({
        data: mockBulkReadResponse,
      })

      const result = await markReadUpToIdWithCache(latestNotificationId)

      expect(apiClient.post).toHaveBeenCalledWith(NOTIFICATIONS.MARK_READ, {
        latest_notification_id: latestNotificationId,
      })
      expect(repositories.notifications.markReadUpToId).toHaveBeenCalledWith(latestNotificationId)
      expect(result).toEqual(mockBulkReadResponse)
    })

    it('updates the local cache when the API request fails with a network error on mobile', async () => {
      vi.mocked(isMobile).mockReturnValue(true)

      const networkError = Object.assign(new Error('Network Error'), {
        isAxiosError: true,
      })

      vi.mocked(apiClient.post).mockRejectedValueOnce(networkError)

      const result = await markReadUpToIdWithCache(latestNotificationId)

      expect(repositories.notifications.markReadUpToId).toHaveBeenCalledWith(latestNotificationId)
      expect(result).toBeUndefined()
    })

    it('does not update the local cache when the API returns a server error', async () => {
      vi.mocked(isMobile).mockReturnValue(true)

      const error = createApiError(500)
      vi.mocked(apiClient.post).mockRejectedValueOnce(error)

      await expect(markReadUpToIdWithCache(latestNotificationId)).rejects.toBe(error)

      expect(repositories.notifications.markReadUpToId).not.toHaveBeenCalled()
    })

    it('rethrows network errors on web without updating the local cache', async () => {
      const networkError = Object.assign(new Error('Network Error'), {
        isAxiosError: true,
      })

      vi.mocked(apiClient.post).mockRejectedValueOnce(networkError)

      await expect(markReadUpToIdWithCache(latestNotificationId)).rejects.toBe(networkError)

      expect(repositories.notifications.markReadUpToId).not.toHaveBeenCalled()
    })

    it('rethrows errors when updating the local cache fails', async () => {
      vi.mocked(isMobile).mockReturnValue(true)

      const cacheError = new Error('SQLite update failed')

      vi.mocked(apiClient.post).mockRejectedValueOnce(
        Object.assign(new Error('Network Error'), {
          isAxiosError: true,
        }),
      )

      vi.mocked(repositories.notifications.markReadUpToId).mockRejectedValueOnce(cacheError)

      await expect(markReadUpToIdWithCache(latestNotificationId)).rejects.toBe(cacheError)
    })
  })
})
