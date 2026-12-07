import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import NotificationContent from '@/components/Notifications/NotificationContent.vue'
import { notifications as notificationsApi } from '@/api/modules'
import { useMqttStore } from '@/stores'
import { useGlobals } from '@/composables/useGlobals'
import { useRouter } from 'vue-router'
import { repositories } from '@/services/database'

type NotificationListResult = Awaited<ReturnType<typeof notificationsApi.listWithCache>>
type TestNotification = NotificationListResult['results'][number]
type UpdateNotificationPayload = Parameters<typeof notificationsApi.edit>[1]
type UpdatedNotification = Awaited<ReturnType<typeof notificationsApi.edit>>

const mocks = vi.hoisted(() => {
  type EventHandler = (...args: unknown[]) => void

  interface MockMqttClient {
    removeAllListeners: ReturnType<typeof vi.fn<() => MockMqttClient>>
    end: ReturnType<typeof vi.fn<(...args: unknown[]) => void>>
    connect: ReturnType<typeof vi.fn<(...args: unknown[]) => MockMqttClient>>
    on: ReturnType<typeof vi.fn<(event: string, handler: EventHandler) => MockMqttClient>>
    subscribe: ReturnType<
      typeof vi.fn<
        (
          topic: string,
          options: unknown,
          callback: (error: Error | null, granted?: Array<{ topic: string; qos: number }>) => void,
        ) => MockMqttClient
      >
    >
  }

  const handlers: Record<string, EventHandler[]> = {}

  const client: MockMqttClient = {
    removeAllListeners: vi.fn<() => MockMqttClient>(),
    end: vi.fn<(...args: unknown[]) => void>(),
    connect: vi.fn<(...args: unknown[]) => MockMqttClient>(),
    on: vi.fn<(event: string, handler: EventHandler) => MockMqttClient>(),
    subscribe:
      vi.fn<
        (
          topic: string,
          options: unknown,
          callback: (error: Error | null, granted?: Array<{ topic: string; qos: number }>) => void,
        ) => MockMqttClient
      >(),
  }

  client.on.mockImplementation((event, handler) => {
    handlers[event] ??= []
    handlers[event].push(handler)
    return client
  })

  client.removeAllListeners.mockImplementation(() => {
    Object.keys(handlers).forEach((event) => {
      delete handlers[event]
    })

    return client
  })

  client.connect.mockImplementation(() => client)

  client.subscribe.mockImplementation((_topic, _options, callback) => {
    callback(null, [{ topic: _topic, qos: 0 }])
    return client
  })

  return {
    handlers,
    client,

    emit: (event: string, ...args: unknown[]) => {
      for (const handler of handlers[event] ?? []) {
        handler(...args)
      }
    },

    connect: vi.fn<(...args: unknown[]) => MockMqttClient>(() => client),

    listNotifications: vi.fn<typeof notificationsApi.listWithCache>(),
    saveNotification: vi.fn<typeof repositories.notifications.save>(),
    isMobile: vi.fn<() => boolean>(),
    editNotification: vi.fn<typeof notificationsApi.edit>(),
    editNotificationWithCache: vi.fn<typeof notificationsApi.editWithCache>(),

    fetchConfig: vi.fn<ReturnType<typeof useMqttStore>['fetchConfig']>(),

    notifyError: vi.fn<ReturnType<typeof useGlobals>['$notifyError']>(),
    routerPush: vi.fn<ReturnType<typeof useRouter>['push']>(),

    userUuid: 'test-user-uuid',

    mqttConfig: {
      host: '5848ed9496c8462bba6696c8aec939ea.s1.eu.hivemq.cloud',
      port: 8884,
      use_tls: true,
      username: 'test-username',
      password: 'test-password',
    },
  }
})

vi.mock('mqtt', () => ({
  default: {
    connect: mocks.connect,
  },
}))

vi.mock('@/api/modules', () => ({
  notifications: {
    listWithCache: mocks.listNotifications,
    edit: mocks.editNotification,
    editWithCache: mocks.editNotificationWithCache,
  },
}))

vi.mock('@/composables/useGlobals', () => ({
  useGlobals: () => ({
    $notifyError: mocks.notifyError,
  }),
}))

vi.mock('@/stores', () => ({
  useAuthStore: () => ({
    userUuid: mocks.userUuid,
  }),

  useMqttStore: () => ({
    config: mocks.mqttConfig,
    fetchConfig: mocks.fetchConfig,
  }),
}))

vi.mock('@/components/Icons/CloseIcon.vue', () => ({
  default: defineComponent({
    name: 'CloseIcon',
    setup() {
      return () => h('span', { 'data-testid': 'close-icon' })
    },
  }),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: mocks.routerPush,
  }),
}))

vi.mock('@/services/database', () => ({
  repositories: {
    notifications: {
      save: mocks.saveNotification,
    },
  },
}))

vi.mock('@/utils/platform', () => ({
  isMobile: mocks.isMobile,
}))

const createNotification = (overrides: Partial<TestNotification> = {}): TestNotification =>
  ({
    id: 1,
    notification_type: 'smartpack_sos_alert',
    title: 'SmartPack SOS Alert',
    body: 'An SOS alert was triggered.',
    url: '/dashboard/smartpacks/1/details',
    data: {},
    read_at: null,
    dismissed_at: null,
    is_read: false,
    is_dismissed: false,
    created: '2026-10-27T10:00:00Z',
    updated: '2026-10-27T10:00:00Z',
    ...overrides,
  }) as TestNotification

function createApiResponse(
  results: TestNotification[] = [],
  count = results.length,
): NotificationListResult {
  return {
    count,
    next: null,
    previous: null,
    results,
  } as NotificationListResult
}

async function publishNotification(
  notification: TestNotification,
  event = 'notification',
): Promise<void> {
  const payload = new TextEncoder().encode(
    JSON.stringify({
      event,
      data: notification,
    }),
  )

  mocks.emit('message', 'users/test-user-uuid', payload)

  await nextTick()
}

async function connectMqtt(): Promise<void> {
  mocks.emit('connect')

  await flushPromises()
  await nextTick()
}

function mountComponent(unreadCount = 0) {
  return mount(NotificationContent, {
    props: {
      unreadCount,
      isDropdownOpen: false,
    },
  })
}

describe('NotificationContent', () => {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn<(arg?: ScrollIntoViewOptions) => void>(),
  })
  beforeEach(() => {
    vi.clearAllMocks()

    Object.keys(mocks.handlers).forEach((key) => {
      delete mocks.handlers[key]
    })

    mocks.fetchConfig.mockResolvedValue(mocks.mqttConfig)

    mocks.listNotifications.mockResolvedValue(createApiResponse())

    mocks.editNotification.mockImplementation(
      async (
        id: Parameters<typeof notificationsApi.edit>[0],
        payload: UpdateNotificationPayload,
      ): Promise<UpdatedNotification> =>
        createNotification({
          id: Number(id),
          read_at: payload.read_at,
          is_read: true,
        }) as UpdatedNotification,
    )

    mocks.routerPush.mockResolvedValue(undefined)

    mocks.connect.mockReturnValue(mocks.client)

    mocks.client.connect.mockReturnValue(mocks.client)

    mocks.client.on.mockImplementation((event, handler) => {
      mocks.handlers[event] ??= []
      mocks.handlers[event].push(handler)
      return mocks.client
    })

    mocks.client.subscribe.mockImplementation(
      (
        topic: string,
        _options: unknown,
        callback: (error: Error | null, granted?: Array<{ topic: string; qos: number }>) => void,
      ) => {
        callback(null, [{ topic, qos: 0 }])
        return mocks.client
      },
    )

    mocks.client.removeAllListeners.mockImplementation(() => {
      Object.keys(mocks.handlers).forEach((key) => {
        delete mocks.handlers[key]
      })

      return mocks.client
    })
    mocks.listNotifications.mockResolvedValue(createApiResponse())

    mocks.saveNotification.mockResolvedValue(undefined)

    mocks.isMobile.mockReturnValue(false)
    mocks.editNotificationWithCache.mockImplementation(
      async (
        id: Parameters<typeof notificationsApi.editWithCache>[0],
        payload: UpdateNotificationPayload,
      ): Promise<UpdatedNotification> =>
        createNotification({
          id: Number(id),
          read_at: payload.read_at,
          is_read: true,
        }) as UpdatedNotification,
    )
  })

  describe('initial loading', () => {
    it('fetches non-dismissed notifications on mount', async () => {
      let resolveRequest!: (value: NotificationListResult) => void

      mocks.listNotifications.mockReturnValue(
        new Promise<NotificationListResult>((resolve) => {
          resolveRequest = resolve
        }),
      )

      const wrapper = mountComponent()

      await nextTick()

      expect(wrapper.text()).toContain('Loading notifications...')

      resolveRequest(createApiResponse([createNotification()], 1))

      await flushPromises()

      expect(mocks.listNotifications).toHaveBeenCalledWith({
        is_dismissed: false,
        page_size: 20,
        page: 1,
      })

      expect(wrapper.text()).toContain('SmartPack SOS Alert')

      wrapper.unmount()
    })

    it('displays the empty state when no notifications are returned', async () => {
      const wrapper = mountComponent()

      await flushPromises()

      expect(wrapper.text()).toContain('No notifications.')
      expect(wrapper.find('[aria-label="Notifications"]').exists()).toBe(false)

      wrapper.unmount()
    })

    it('displays the disconnected MQTT status initially', () => {
      const wrapper = mountComponent()

      expect(wrapper.text()).toContain('Live notifications disconnected. Reconnecting...')

      wrapper.unmount()
    })

    it('shows a loading indicator while the API request is pending', async () => {
      let resolveRequest!: (value: NotificationListResult) => void

      mocks.listNotifications.mockReturnValue(
        new Promise<NotificationListResult>((resolve) => {
          resolveRequest = resolve
        }),
      )

      const wrapper = mountComponent()

      await nextTick()

      expect(mocks.listNotifications).toHaveBeenCalledTimes(1)
      expect(wrapper.text()).toContain('Loading notifications...')

      resolveRequest(createApiResponse())

      await flushPromises()

      wrapper.unmount()
    })

    it('formats notification dates for display', async () => {
      mocks.listNotifications.mockResolvedValue(createApiResponse([createNotification()]))

      const wrapper = mountComponent()

      await flushPromises()

      expect(wrapper.find('time').exists()).toBe(true)
      expect(wrapper.find('time').attributes('datetime')).toBe('2026-10-27T10:00:00Z')

      wrapper.unmount()
    })
  })
  describe('refreshing notifications when dropdown opens', () => {
    it('fetches notifications when the dropdown opens', async () => {
      const wrapper = mountComponent()

      await flushPromises()

      mocks.listNotifications.mockClear()

      await wrapper.setProps({ isDropdownOpen: true })

      await flushPromises()

      expect(mocks.listNotifications).toHaveBeenCalledTimes(1)
      expect(mocks.listNotifications).toHaveBeenCalledWith({
        is_dismissed: false,
        page_size: 20,
        page: 1,
      })

      wrapper.unmount()
    })

    it('does not fetch notifications when the dropdown closes', async () => {
      const wrapper = mountComponent()

      await flushPromises()

      mocks.listNotifications.mockClear()

      await wrapper.setProps({ isDropdownOpen: true })
      await flushPromises()

      mocks.listNotifications.mockClear()

      await wrapper.setProps({ isDropdownOpen: false })
      await flushPromises()

      expect(mocks.listNotifications).not.toHaveBeenCalled()

      wrapper.unmount()
    })
    it('scrolls to the top when the dropdown opens', async () => {
      Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
        configurable: true,
        value: vi.fn<(arg?: ScrollToOptions) => void>(),
      })

      const scrollTo = vi.spyOn(HTMLElement.prototype, 'scrollTo')

      mocks.listNotifications.mockResolvedValue(
        createApiResponse([createNotification({ id: 1, title: 'Test notification' })], 1),
      )

      const wrapper = mountComponent()

      await flushPromises()
      await wrapper.setProps({ isDropdownOpen: true })
      await flushPromises()

      expect(scrollTo).toHaveBeenCalledWith({
        top: 0,
        behavior: 'instant',
      })

      wrapper.unmount()
      scrollTo.mockRestore()
    })
  })
  describe('API errors and retry', () => {
    it('displays an error when fetching notifications fails', async () => {
      mocks.listNotifications.mockRejectedValue(new Error('Network unavailable'))

      const wrapper = mountComponent()

      await flushPromises()

      expect(wrapper.find('[role="alert"]').text()).toContain('Unable to load notifications.')

      expect(mocks.notifyError).toHaveBeenCalledWith('Network unavailable')

      wrapper.unmount()
    })

    it('retries fetching notifications when Retry is clicked', async () => {
      mocks.listNotifications
        .mockRejectedValueOnce(new Error('Network unavailable'))
        .mockResolvedValueOnce(createApiResponse([createNotification()], 1))

      const wrapper = mountComponent()

      await flushPromises()

      expect(wrapper.find('[role="alert"]').exists()).toBe(true)

      await wrapper.get('button').trigger('click')
      await flushPromises()

      expect(mocks.listNotifications).toHaveBeenCalledTimes(2)
      expect(wrapper.text()).toContain('SmartPack SOS Alert')

      wrapper.unmount()
    })
  })

  describe('MQTT connection', () => {
    it('fetches MQTT configuration and connects to HiveMQ Cloud', async () => {
      const wrapper = mountComponent()

      await flushPromises()

      expect(mocks.fetchConfig).toHaveBeenCalledTimes(1)

      expect(mocks.connect).toHaveBeenCalledWith(
        'wss://5848ed9496c8462bba6696c8aec939ea.s1.eu.hivemq.cloud:8884/mqtt',
        expect.objectContaining({
          username: 'test-username',
          password: 'test-password',
          reconnectPeriod: 3000,
          connectTimeout: 15000,
          clean: true,
        }),
      )

      wrapper.unmount()
    })

    it('subscribes to the authenticated user notification topic', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      expect(mocks.client.subscribe).toHaveBeenCalledWith(
        'users/test-user-uuid',
        { qos: 0 },
        expect.any(Function),
      )

      expect(wrapper.text()).toContain('Live notifications connected')

      wrapper.unmount()
    })

    it('displays a disconnected status when MQTT goes offline', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      expect(wrapper.text()).toContain('Live notifications connected')

      mocks.emit('offline')
      await nextTick()

      expect(wrapper.text()).toContain('Live notifications disconnected. Reconnecting...')

      wrapper.unmount()
    })

    it('displays a disconnected status during reconnection', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      expect(wrapper.text()).toContain('Live notifications connected')

      mocks.emit('reconnect')
      await nextTick()

      expect(wrapper.text()).toContain('Live notifications disconnected. Reconnecting...')

      wrapper.unmount()
    })

    it('does not connect if MQTT configuration is unavailable', async () => {
      mocks.fetchConfig.mockRejectedValueOnce(new Error('MQTT configuration unavailable'))

      const wrapper = mountComponent()

      await flushPromises()

      expect(mocks.connect).not.toHaveBeenCalled()

      wrapper.unmount()
    })

    it('cleans up the MQTT connection when unmounted', async () => {
      const wrapper = mountComponent()

      await flushPromises()

      wrapper.unmount()

      expect(mocks.client.removeAllListeners).toHaveBeenCalled()
      expect(mocks.client.end).toHaveBeenCalledWith(true)
    })
  })

  describe('incoming MQTT notifications', () => {
    it('caches new MQTT notifications in mobile mode', async () => {
      mocks.isMobile.mockReturnValue(true)

      const notification = createNotification({ id: 20 })

      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      await publishNotification(notification)
      await flushPromises()

      expect(mocks.isMobile).toHaveBeenCalled()
      expect(mocks.saveNotification).toHaveBeenCalledWith(notification)

      wrapper.unmount()
    })

    it('does not cache MQTT notifications in web mode', async () => {
      mocks.isMobile.mockReturnValue(false)

      const notification = createNotification({ id: 20 })

      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      await publishNotification(notification)
      await flushPromises()

      expect(mocks.isMobile).toHaveBeenCalled()
      expect(mocks.saveNotification).not.toHaveBeenCalled()

      wrapper.unmount()
    })

    it('does not prevent displaying a notification when caching fails', async () => {
      mocks.isMobile.mockReturnValue(true)

      mocks.saveNotification.mockRejectedValueOnce(new Error('Database unavailable'))

      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      await publishNotification(createNotification({ id: 20 }))
      await flushPromises()

      expect(wrapper.text()).toContain('SmartPack SOS Alert')
      expect(mocks.saveNotification).toHaveBeenCalledTimes(1)

      wrapper.unmount()
    })
    it('adds a valid unread notification received over MQTT', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      await publishNotification(createNotification({ id: 20 }))

      expect(wrapper.text()).toContain('SmartPack SOS Alert')
      expect(wrapper.text()).toContain('An SOS alert was triggered.')

      wrapper.unmount()
    })

    it('emits an updated unread count when a new notification arrives', async () => {
      mocks.listNotifications.mockResolvedValue(createApiResponse([], 2))

      const wrapper = mountComponent(2)

      await flushPromises()
      await connectMqtt()

      await publishNotification(createNotification({ id: 20 }))

      expect(wrapper.emitted('unread-count-change')).toContainEqual([3])

      wrapper.unmount()
    })

    it('ignores duplicate notification IDs', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      const notification = createNotification({ id: 20 })

      await publishNotification(notification)
      await publishNotification(notification)

      expect(wrapper.findAll('article')).toHaveLength(1)
      expect(wrapper.emitted('unread-count-change')).toContainEqual([1])

      wrapper.unmount()
    })

    it('displays read notifications without changing the unread count', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      const countBefore = (wrapper.emitted('unread-count-change') ?? []).length

      await publishNotification(
        createNotification({
          id: 20,
          is_read: true,
          read_at: '2026-10-27T10:30:00Z',
        }),
      )

      expect(wrapper.text()).toContain('SmartPack SOS Alert')

      expect((wrapper.emitted('unread-count-change') ?? []).length).toBe(countBefore)

      wrapper.unmount()
    })

    it('ignores dismissed notifications', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      await publishNotification(
        createNotification({
          id: 20,
          is_dismissed: true,
          dismissed_at: '2026-10-27T10:30:00Z',
        }),
      )

      expect(wrapper.text()).not.toContain('SmartPack SOS Alert')

      wrapper.unmount()
    })

    it('ignores unrelated MQTT event types', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      await publishNotification(createNotification({ id: 20 }), 'sensor_update')

      expect(wrapper.text()).not.toContain('SmartPack SOS Alert')

      wrapper.unmount()
    })

    it('ignores messages published to another topic', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      mocks.emit(
        'message',
        'users/another-user',
        new TextEncoder().encode(
          JSON.stringify({
            event: 'notification',
            data: createNotification({ id: 20 }),
          }),
        ),
      )

      expect(wrapper.text()).not.toContain('SmartPack SOS Alert')

      wrapper.unmount()
    })

    it('ignores malformed JSON without crashing', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      expect(() => {
        mocks.emit('message', 'users/test-user-uuid', new TextEncoder().encode('{invalid json'))
      }).not.toThrow()

      wrapper.unmount()
    })

    it('ignores malformed notification payloads', async () => {
      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      mocks.emit(
        'message',
        'users/test-user-uuid',
        new TextEncoder().encode(
          JSON.stringify({
            event: 'notification',
            data: {
              id: 'not-a-number',
              title: 'Invalid notification',
            },
          }),
        ),
      )

      expect(wrapper.text()).not.toContain('Invalid notification')

      wrapper.unmount()
    })

    it('limits the displayed notification list to 20 items on page 1', async () => {
      const notifications = Array.from({ length: 20 }, (_, index) =>
        createNotification({
          id: index + 1,
          title: `Notification ${index + 1}`,
        }),
      )

      mocks.listNotifications.mockResolvedValue(createApiResponse(notifications, 20))

      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      await publishNotification(
        createNotification({
          id: 100,
          title: 'Newest notification',
          created: '2026-10-27T12:00:00Z',
        }),
      )

      expect(wrapper.findAll('article')).toHaveLength(20)
      expect(wrapper.text()).toContain('Newest notification')

      const titles = wrapper.findAll('article').map((article) => article.find('h3').text())

      expect(titles).toContain('Newest notification')
      expect(titles).not.toContain('Notification 20')

      wrapper.unmount()
    })
    it('preserves loaded notifications when a new MQTT notification arrives on page 2', async () => {
      const notifications = Array.from({ length: 25 }, (_, index) =>
        createNotification({
          id: index + 1,
          title: `Notification ${index + 1}`,
        }),
      )

      mocks.listNotifications
        .mockResolvedValueOnce(createApiResponse(notifications.slice(0, 20), 25))
        .mockResolvedValueOnce(createApiResponse(notifications.slice(20), 25))

      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      // Load the second page.
      await wrapper.vm.$nextTick()

      // Invoke the next-page action through the Show more button.
      const showMoreButton = wrapper
        .findAll('button')
        .find((button) => button.text() === 'Show more')

      expect(showMoreButton).toBeDefined()

      await showMoreButton!.trigger('click')

      await flushPromises()

      expect(wrapper.findAll('article')).toHaveLength(25)

      // Receive a new notification over MQTT.
      await publishNotification(
        createNotification({
          id: 100,
          title: 'Newest notification',
          created: '2026-10-27T12:00:00Z',
        }),
      )

      expect(wrapper.findAll('article')).toHaveLength(26)
      expect(wrapper.text()).toContain('Newest notification')
      expect(wrapper.text()).toContain('Notification 25')

      wrapper.unmount()
    })
  })

  describe('dismissing notifications', () => {
    it('dismisses a notification and removes it from the list', async () => {
      const notification = createNotification()

      mocks.listNotifications.mockResolvedValue(createApiResponse([notification], 1))

      const wrapper = mountComponent(1)

      await flushPromises()

      await wrapper.get('[aria-label="Dismiss SmartPack SOS Alert"]').trigger('click')

      await flushPromises()

      expect(mocks.editNotification).toHaveBeenCalledWith(
        notification.id,
        expect.objectContaining({
          dismissed_at: expect.any(String),
        }),
      )

      expect(wrapper.text()).toContain('No notifications.')
      expect(wrapper.emitted('unread-count-change')).toContainEqual([0])

      wrapper.unmount()
    })

    it('shows an error if dismissing a notification fails', async () => {
      mocks.listNotifications.mockResolvedValue(createApiResponse([createNotification()], 1))

      mocks.editNotification.mockRejectedValue(new Error('Unable to dismiss notification'))

      const wrapper = mountComponent(1)

      await flushPromises()

      await wrapper.get('[aria-label="Dismiss SmartPack SOS Alert"]').trigger('click')

      await flushPromises()

      expect(mocks.notifyError).toHaveBeenCalledWith('Unable to dismiss notification')

      expect(wrapper.text()).toContain('SmartPack SOS Alert')

      wrapper.unmount()
    })

    it('shows the dismiss button for read notifications', async () => {
      mocks.listNotifications.mockResolvedValue(
        createApiResponse(
          [
            createNotification({
              is_read: true,
              read_at: '2026-10-27T10:30:00Z',
            }),
          ],
          1,
        ),
      )

      const wrapper = mountComponent()

      await flushPromises()

      expect(wrapper.find('[aria-label="Dismiss SmartPack SOS Alert"]').exists()).toBe(true)

      wrapper.unmount()
    })

    it('prevents duplicate dismiss requests while an update is pending', async () => {
      let resolveEdit!: (value: UpdatedNotification) => void

      mocks.listNotifications.mockResolvedValue(createApiResponse([createNotification()], 1))

      mocks.editNotification.mockReturnValue(
        new Promise<UpdatedNotification>((resolve) => {
          resolveEdit = resolve
        }),
      )

      const wrapper = mountComponent(1)

      await flushPromises()

      const button = wrapper.get('[aria-label="Dismiss SmartPack SOS Alert"]')

      await button.trigger('click')

      expect(mocks.editNotification).toHaveBeenCalledTimes(1)

      expect(
        wrapper.get('[aria-label="Dismiss SmartPack SOS Alert"]').attributes('disabled'),
      ).toBeDefined()

      resolveEdit(
        createNotification({
          is_dismissed: true,
          dismissed_at: '2026-10-27T10:30:00Z',
        }) as UpdatedNotification,
      )

      await flushPromises()

      wrapper.unmount()
    })
  })

  describe('opening notifications', () => {
    it('navigates to an internal notification URL and marks it as read', async () => {
      const notification = createNotification()

      mocks.listNotifications.mockResolvedValue(createApiResponse([notification], 1))

      const wrapper = mountComponent(1)

      await flushPromises()

      await wrapper.get('[aria-label="Open notification: SmartPack SOS Alert"]').trigger('click')

      await flushPromises()

      expect(mocks.routerPush).toHaveBeenCalledWith('/dashboard/smartpacks/1/details')

      expect(mocks.editNotificationWithCache).toHaveBeenCalledWith(
        notification.id,
        expect.objectContaining({
          read_at: expect.any(String),
        }),
      )

      expect(mocks.editNotificationWithCache).toHaveBeenCalledTimes(1)

      // The unread count should decrease after the update succeeds.
      expect(wrapper.emitted('unread-count-change')).toEqual([[0]])

      wrapper.unmount()
    })
  })

  describe('unread count', () => {
    it('synchronizes the local count when the prop changes', async () => {
      const wrapper = mountComponent(2)

      await flushPromises()
      await wrapper.setProps({ unreadCount: 5 })

      await connectMqtt()

      await publishNotification(createNotification({ id: 20 }))

      expect(wrapper.emitted('unread-count-change')).toContainEqual([6])

      wrapper.unmount()
    })

    it('does not emit a negative unread count', async () => {
      mocks.listNotifications.mockResolvedValue(createApiResponse([createNotification()], 0))

      const wrapper = mountComponent(0)

      await flushPromises()

      await wrapper.get('[aria-label="Dismiss SmartPack SOS Alert"]').trigger('click')

      await flushPromises()

      const countEvents = wrapper.emitted('unread-count-change') ?? []

      expect(countEvents.every(([count]) => Number(count) >= 0)).toBe(true)

      wrapper.unmount()
    })
  })
  describe('fetching the next page of notifications', () => {
    it('fetches the next page of notifications', async () => {
      const notifications = Array.from({ length: 25 }, (_, index) =>
        createNotification({
          id: index + 1,
          title: `Notification ${index + 1}`,
        }),
      )

      mocks.listNotifications
        .mockResolvedValueOnce(createApiResponse(notifications.slice(0, 20), 25))
        .mockResolvedValueOnce(createApiResponse(notifications.slice(20), 25))

      const wrapper = mountComponent()

      await flushPromises()

      const showMoreButton = wrapper
        .findAll('button')
        .find((button) => button.text() === 'Show more')

      expect(showMoreButton).toBeDefined()

      await showMoreButton!.trigger('click')
      await flushPromises()

      expect(mocks.listNotifications).toHaveBeenNthCalledWith(2, {
        is_dismissed: false,
        page_size: 20,
        page: 2,
      })

      expect(wrapper.findAll('article')).toHaveLength(25)

      wrapper.unmount()
    })

    it('preserves previously loaded notifications when fetching the next page', async () => {
      const notifications = Array.from({ length: 25 }, (_, index) =>
        createNotification({
          id: index + 1,
          title: `Notification ${index + 1}`,
        }),
      )

      mocks.listNotifications
        .mockResolvedValueOnce(createApiResponse(notifications.slice(0, 20), 25))
        .mockResolvedValueOnce(createApiResponse(notifications.slice(20), 25))

      const wrapper = mountComponent()

      await flushPromises()

      const showMoreButton = wrapper
        .findAll('button')
        .find((button) => button.text() === 'Show more')

      await showMoreButton!.trigger('click')
      await flushPromises()

      expect(wrapper.text()).toContain('Notification 1')
      expect(wrapper.text()).toContain('Notification 20')
      expect(wrapper.text()).toContain('Notification 21')
      expect(wrapper.text()).toContain('Notification 25')

      wrapper.unmount()
    })

    it('does not fetch the next page when all notifications have been loaded', async () => {
      const notifications = Array.from({ length: 20 }, (_, index) =>
        createNotification({
          id: index + 1,
          title: `Notification ${index + 1}`,
        }),
      )

      mocks.listNotifications.mockResolvedValue(createApiResponse(notifications, 20))

      const wrapper = mountComponent()

      await flushPromises()

      expect(wrapper.findAll('button').some((button) => button.text() === 'Show more')).toBe(false)

      expect(mocks.listNotifications).toHaveBeenCalledTimes(1)

      wrapper.unmount()
    })

    it('preserves loaded notifications when a new MQTT notification arrives on page 2', async () => {
      const notifications = Array.from({ length: 25 }, (_, index) =>
        createNotification({
          id: index + 1,
          title: `Notification ${index + 1}`,
        }),
      )

      mocks.listNotifications
        .mockResolvedValueOnce(createApiResponse(notifications.slice(0, 20), 25))
        .mockResolvedValueOnce(createApiResponse(notifications.slice(20), 25))

      const wrapper = mountComponent()

      await flushPromises()
      await connectMqtt()

      const showMoreButton = wrapper
        .findAll('button')
        .find((button) => button.text() === 'Show more')

      await showMoreButton!.trigger('click')
      await flushPromises()

      expect(wrapper.findAll('article')).toHaveLength(25)

      await publishNotification(
        createNotification({
          id: 100,
          title: 'Newest notification',
          created: '2026-10-27T12:00:00Z',
        }),
      )

      expect(wrapper.findAll('article')).toHaveLength(26)
      expect(wrapper.text()).toContain('Newest notification')
      expect(wrapper.text()).toContain('Notification 25')

      wrapper.unmount()
    })
    it('scrolls to the first notification on the next page', async () => {
      const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView')
      const notifications = Array.from({ length: 25 }, (_, index) =>
        createNotification({
          id: index + 1,
          title: `Notification ${index + 1}`,
        }),
      )

      mocks.listNotifications
        .mockResolvedValueOnce(createApiResponse(notifications.slice(0, 20), 25))
        .mockResolvedValueOnce(createApiResponse(notifications.slice(20), 25))

      const wrapper = mountComponent()

      await flushPromises()

      const firstNextPageNotification = wrapper.find('[data-notification-id="21"]')
      expect(firstNextPageNotification.exists()).toBe(false)

      const showMoreButton = wrapper
        .findAll('button')
        .find((button) => button.text() === 'Show more')

      expect(showMoreButton).toBeDefined()

      await showMoreButton!.trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-notification-id="21"]').exists()).toBe(true)

      expect(scrollIntoView).toHaveBeenCalledWith({
        behavior: 'smooth',
        block: 'start',
      })

      wrapper.unmount()
    })
  })
})
