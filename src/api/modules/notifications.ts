import { isAxiosError } from 'axios'
import apiClient from '@/api/client'
import { NOTIFICATIONS } from '../endpoints'
import type { PaginatedResponse, PaginationQueryParams, ItemNotFoundError } from '@/api/types'
import { fetchPaginatedWithCache, repositories } from '@/services/database'
import { isMobile } from '@/utils/platform'

export interface Notification {
  id: number
  notification_type: string
  title: string
  body: string
  url: string
  data: string | Record<string, unknown> | null
  read_at: string | null
  dismissed_at: string | null
  is_read: boolean
  is_dismissed: boolean
  created: string
  updated: string
}

export type NotificationListResult = PaginatedResponse<Notification>

export type NotificationStatus =
  'unread_not_dismissed' | 'read_not_dismissed' | 'unread_dismissed' | 'read_dismissed'

export interface NotificationQueryParams extends PaginationQueryParams {
  created?: string
  created__gt?: string
  created__lt?: string
  is_dismissed?: boolean
  is_read?: boolean
  notification_type?: string
  page_size?: number
  status?: NotificationStatus
  user?: number
}

export interface UpdateNotificationPayload {
  read_at?: string | null
  dismissed_at?: string | null
}

export interface BulkReadNotificationsResponse {
  detail: string
  updated_count: number
}
/**
 * Fetches a paginated list of notifications available to the authenticated user.
 *
 * Supports filtering by creation time, read status, dismissal status,
 * notification type, status, and recipient.
 *
 * @param params - Optional filtering and pagination parameters.
 * @returns A promise resolving with the paginated notifications.
 */
export const list = async (params?: NotificationQueryParams): Promise<NotificationListResult> => {
  const url = NOTIFICATIONS.collectionWithQuery(params)
  const response = await apiClient.get<NotificationListResult>(url)

  return response.data
}

/**
 * Retrieves a notification by its ID.
 *
 * @param id - The ID of the notification to retrieve.
 * @returns A promise resolving with the notification.
 * @throws The error is re-thrown after annotating a 404 response.
 */
export const getById = async ({ id }: { id: string | number }): Promise<Notification> => {
  try {
    const response = await apiClient.get<Notification>(NOTIFICATIONS.detail(id))

    return response.data
  } catch (error) {
    const axiosError = error as ItemNotFoundError

    if (axiosError.response?.status === 404) {
      axiosError.message = `Notification with ID ${id} not found. It may have been deleted.`
      axiosError.reload = true
    }

    throw axiosError
  }
}

/**
 * Updates a notification's read or dismissed timestamp.
 *
 * @param id - The ID of the notification to update.
 * @param payload - The read_at and/or dismissed_at timestamp to update.
 * @returns A promise resolving with the updated notification.
 * @throws The error is re-thrown after annotating a 404 response.
 */
export const edit = async (
  id: string | number,
  payload: UpdateNotificationPayload,
): Promise<Notification> => {
  try {
    const response = await apiClient.patch<Notification>(NOTIFICATIONS.detail(id), payload)

    return response.data
  } catch (error) {
    const axiosError = error as ItemNotFoundError

    if (axiosError.response?.status === 404) {
      axiosError.message = `Notification with ID ${id} not found. It may have been deleted.`
      axiosError.reload = true
    }

    throw axiosError
  }
}

/**
 * Bulk marks notifications as read up to and including the specified notification ID.
 *
 * @param latestNotificationId - The ID of the latest notification seen.
 * @returns A promise resolving with the number of notifications updated.
 */
export const markRead = async (
  latestNotificationId: number,
): Promise<BulkReadNotificationsResponse> => {
  const response = await apiClient.post<BulkReadNotificationsResponse>(NOTIFICATIONS.MARK_READ, {
    latest_notification_id: latestNotificationId,
  })

  return response.data
}

/**
 * Fetches paginated notifications from the API and saves the successfully
 * retrieved results to the local notification cache.
 *
 * Falls back to locally cached, filtered, and paginated notifications when
 * the native application cannot reach the API.
 *
 * @param params - Notification filters and pagination parameters.
 * @returns Paginated notifications from the API or local cache.
 */
export const listWithCache = async (
  params: NotificationQueryParams = {},
): Promise<NotificationListResult> => {
  return fetchPaginatedWithCache({
    fetcher: (query: NotificationQueryParams) => list(query),
    params,
    save: (data: Notification[]) => repositories.notifications.saveList(data),
    getCached: (query: NotificationQueryParams) => repositories.notifications.getPaginated(query),
  })
}

/**
 * Marks notifications as read through the REST API and updates the local
 * notification cache on mobile platforms.
 *
 * Falls back to the local notification cache when the native application
 * cannot reach the API.
 *
 * @param latestNotificationId - ID of the latest notification to mark as read.
 * @returns The API response or the local cache update result.
 */
export const markReadUpToIdWithCache = async (
  latestNotificationId: number,
): Promise<BulkReadNotificationsResponse | void> => {
  try {
    const response = await markRead(latestNotificationId)

    if (isMobile()) {
      await repositories.notifications.markReadUpToId(latestNotificationId)
    }

    return response
  } catch (error: unknown) {
    if (isMobile() && isAxiosError(error) && !error.response) {
      await repositories.notifications.markReadUpToId(latestNotificationId)
      return
    }

    throw error
  }
}

/**
 * Updates a notification through the REST API and saves the successfully
 * updated notification to the local cache on mobile platforms.
 *
 * Falls back to updating the local notification cache when the native
 * application cannot reach the API.
 *
 * @param id - The ID of the notification to update.
 * @param payload - The read_at and/or dismissed_at timestamp to update.
 * @returns The updated notification from the API, or the local cached notification.
 */
export const editWithCache = async (
  id: string | number,
  payload: UpdateNotificationPayload,
): Promise<Notification | void> => {
  try {
    const response = await edit(id, payload)

    if (isMobile()) {
      await repositories.notifications.save(response)
    }

    return response
  } catch (error: unknown) {
    if (isMobile() && isAxiosError(error) && !error.response) {
      const cachedNotification = await repositories.notifications.getById(Number(id))

      if (cachedNotification) {
        const updatedNotification: Notification = {
          ...cachedNotification,
          ...payload,
        }

        await repositories.notifications.save(updatedNotification)
        return updatedNotification
      }

      throw error
    }

    throw error
  }
}
