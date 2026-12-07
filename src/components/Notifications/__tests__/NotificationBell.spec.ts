import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { notifications as notificationsApi } from '@/api/modules'
import BellIcon from '@/components/Icons/BellIcon.vue'
import BellSlashIcon from '@/components/Icons/BellSlashIcon.vue'
import NotificationBell from '@/components/Notifications/NotificationBell.vue'
import {
  isPushNotificationSupported,
  isSubscribedToPushNotifications,
  subscribeToPushNotifications,
  syncPushSubscription,
  unsubscribeFromPushNotifications,
} from '@/services/pushNotifications'

const { notifySuccess, notifyError } = vi.hoisted(() => ({
  notifySuccess: vi.fn<(message: string) => void>(),
  notifyError: vi.fn<(message: string) => void>(),
}))

vi.mock('@/composables/useGlobals', () => ({
  useGlobals: () => ({
    $notifySuccess: notifySuccess,
    $notifyError: notifyError,
  }),
}))
vi.mock('@/api/modules', () => ({
  notifications: {
    listWithCache: vi.fn<typeof notificationsApi.listWithCache>(),
  },
}))
vi.mock('@/components/Notifications/NotificationContent.vue', () => ({
  default: {
    name: 'NotificationContent',
    props: ['unreadCount'],
    emits: ['unread-count-change'],
    template: `
      <div data-testid="notification-content">
        <span data-testid="content-unread-count">{{ unreadCount }}</span>
        <button
          data-testid="emit-unread-count"
          @click="$emit('unread-count-change', 5)"
        >
          Update unread count
        </button>
      </div>
    `,
  },
}))
vi.mock('@/services/pushNotifications', () => ({
  isPushNotificationSupported: vi.fn<() => boolean>(),
  isSubscribedToPushNotifications: vi.fn<() => Promise<boolean>>(),
  subscribeToPushNotifications: vi.fn<() => Promise<void>>(),
  unsubscribeFromPushNotifications: vi.fn<() => Promise<void>>(),
  syncPushSubscription: vi.fn<() => Promise<void>>(),
}))

const TOGGLE = '[data-testid="notification-toggle"]'
const ACTION = '[data-testid="notification-action"]'
const DROPDOWN = '#notification-dropdown'
const BADGE = '[data-testid="unread-notification-badge"]'

function mountComponent() {
  return mount(NotificationBell, {
    attachTo: document.body,
    global: {
      stubs: { RouterLink: RouterLinkStub },
    },
  })
}

describe('NotificationBell', () => {
  let wrapper: ReturnType<typeof mountComponent> | null = null

  async function mountAndSettle() {
    wrapper = mountComponent()
    await flushPromises()
    return wrapper
  }

  async function openDropdown() {
    const mounted = await mountAndSettle()
    await mounted.get(TOGGLE).trigger('click')
    return mounted
  }

  beforeEach(() => {
    vi.resetAllMocks()

    vi.mocked(isPushNotificationSupported).mockReturnValue(true)
    vi.mocked(isSubscribedToPushNotifications).mockResolvedValue(false)
    vi.mocked(subscribeToPushNotifications).mockResolvedValue(undefined)
    vi.mocked(unsubscribeFromPushNotifications).mockResolvedValue(undefined)
    vi.mocked(syncPushSubscription).mockResolvedValue(undefined)
    vi.mocked(notificationsApi.listWithCache).mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    } as Awaited<ReturnType<typeof notificationsApi.listWithCache>>)
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
  })

  describe('initial state', () => {
    it('renders the toggle with the dropdown closed', async () => {
      const mounted = await mountAndSettle()

      expect(mounted.find(TOGGLE).exists()).toBe(true)
      expect(mounted.get(DROPDOWN).isVisible()).toBe(false)
      expect(mounted.get(TOGGLE).attributes('aria-expanded')).toBe('false')
    })

    it('shows the disabled state when notifications are not subscribed', async () => {
      const mounted = await mountAndSettle()

      expect(isSubscribedToPushNotifications).toHaveBeenCalledTimes(1)
      expect(syncPushSubscription).not.toHaveBeenCalled()
      expect(mounted.findComponent(BellSlashIcon).exists()).toBe(true)
      expect(mounted.findComponent(BellIcon).exists()).toBe(false)
      expect(mounted.get(TOGGLE).attributes('aria-label')).toBe(
        'Notifications disabled. Manage notification settings',
      )
    })

    it('shows the enabled state and syncs the subscription when already subscribed', async () => {
      vi.mocked(isSubscribedToPushNotifications).mockResolvedValue(true)

      const mounted = await mountAndSettle()

      expect(syncPushSubscription).toHaveBeenCalledTimes(1)
      expect(mounted.findComponent(BellIcon).exists()).toBe(true)
      expect(mounted.findComponent(BellSlashIcon).exists()).toBe(false)
      expect(mounted.get(TOGGLE).attributes('aria-label')).toBe(
        'Notifications enabled. Manage notification settings',
      )
    })
  })
  describe('unread notification badge', () => {
    it('does not display the badge when there are no unread notifications', async () => {
      vi.mocked(notificationsApi.listWithCache).mockResolvedValueOnce({
        count: 0,
        next: null,
        previous: null,
        results: [],
      } as Awaited<ReturnType<typeof notificationsApi.listWithCache>>)

      const mounted = await mountAndSettle()

      expect(mounted.find(BADGE).exists()).toBe(false)
    })

    it('displays the unread notification count', async () => {
      vi.mocked(notificationsApi.listWithCache).mockResolvedValueOnce({
        count: 12,
        next: null,
        previous: null,
        results: [],
      } as Awaited<ReturnType<typeof notificationsApi.listWithCache>>)

      const mounted = await mountAndSettle()

      expect(mounted.get(BADGE).text()).toBe('12')
    })

    it('displays 99+ when unread notifications exceed 99', async () => {
      vi.mocked(notificationsApi.listWithCache).mockResolvedValueOnce({
        count: 120,
        next: null,
        previous: null,
        results: [],
      } as Awaited<ReturnType<typeof notificationsApi.listWithCache>>)

      const mounted = await mountAndSettle()

      expect(mounted.get(BADGE).text()).toBe('99+')
    })

    it('fetches only unread and undismissed notifications', async () => {
      await mountAndSettle()

      expect(notificationsApi.listWithCache).toHaveBeenCalledExactlyOnceWith({
        is_dismissed: false,
        is_read: false,
        page_size: 1,
      })
    })

    it('displays the error notification when fetching the unread count fails', async () => {
      vi.mocked(notificationsApi.listWithCache).mockRejectedValueOnce(new Error('Network error'))

      const mounted = await mountAndSettle()

      expect(mounted.find(BADGE).exists()).toBe(false)
      expect(notifyError).toHaveBeenCalledExactlyOnceWith('Network error')
    })
  })
  describe('refreshing subscription status on mount', () => {
    it('notifies with the name and message of a DOMException', async () => {
      vi.mocked(isSubscribedToPushNotifications).mockRejectedValue(
        new DOMException('Permission denied', 'NotAllowedError'),
      )

      await mountAndSettle()

      expect(notifyError).toHaveBeenCalledWith('NotAllowedError: Permission denied')
    })

    it('notifies with the message of a regular Error', async () => {
      vi.mocked(isSubscribedToPushNotifications).mockResolvedValue(true)
      vi.mocked(syncPushSubscription).mockRejectedValue(new Error('Sync failed'))

      await mountAndSettle()

      expect(notifyError).toHaveBeenCalledWith('Sync failed')
    })

    it('notifies with a fallback message for unknown errors', async () => {
      vi.mocked(isSubscribedToPushNotifications).mockRejectedValue('nope')

      await mountAndSettle()

      expect(notifyError).toHaveBeenCalledWith('Unable to update notification settings.')
    })
  })

  describe('dropdown', () => {
    it('opens and closes when the toggle is clicked', async () => {
      const mounted = await mountAndSettle()

      await mounted.get(TOGGLE).trigger('click')

      expect(mounted.find(DROPDOWN).exists()).toBe(true)
      expect(mounted.get(TOGGLE).attributes('aria-expanded')).toBe('true')

      await mounted.get(TOGGLE).trigger('click')

      expect(mounted.get(DROPDOWN).isVisible()).toBe(false)
    })

    it('renders the notification content and push notification controls', async () => {
      const mounted = await openDropdown()

      expect(mounted.text()).toContain('Notifications')
      expect(mounted.find('[data-testid="notification-content"]').exists()).toBe(true)
      expect(mounted.get(ACTION).text()).toBe('Turn on notifications')
    })

    it('links to the notification tab of the profile page', async () => {
      const mounted = await openDropdown()

      expect(mounted.findComponent(RouterLinkStub).props('to')).toEqual({
        name: 'my-profile',
        query: { tabs: 'notifications' },
      })

      expect(mounted.findComponent(RouterLinkStub).attributes('aria-label')).toBe(
        'Notification settings',
      )
    })

    it('disables the action and explains when notifications are unsupported', async () => {
      vi.mocked(isPushNotificationSupported).mockReturnValue(false)

      const mounted = await openDropdown()

      expect(mounted.get(ACTION).attributes('disabled')).toBeDefined()
      expect(mounted.text()).toContain('Notifications are not supported on this platform.')
    })

    it('does not show the unsupported message when notifications are supported', async () => {
      const mounted = await openDropdown()

      expect(mounted.text()).not.toContain('Notifications are not supported on this platform.')
    })

    it('closes when clicking outside', async () => {
      const mounted = await openDropdown()

      document.body.click()
      await flushPromises()

      expect(mounted.get(DROPDOWN).isVisible()).toBe(false)
    })

    it('stays open when clicking inside', async () => {
      const mounted = await openDropdown()

      await mounted.get(`${DROPDOWN} h2`).trigger('click')

      expect(mounted.find(DROPDOWN).exists()).toBe(true)
    })

    it('closes when Escape is pressed', async () => {
      const mounted = await openDropdown()

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await flushPromises()

      expect(mounted.get(DROPDOWN).isVisible()).toBe(false)
    })

    it('stays open when another key is pressed', async () => {
      const mounted = await openDropdown()

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
      await flushPromises()

      expect(mounted.find(DROPDOWN).exists()).toBe(true)
    })

    it('removes document listeners when unmounted', async () => {
      const removeSpy = vi.spyOn(document, 'removeEventListener')
      const mounted = await mountAndSettle()

      mounted.unmount()
      wrapper = null

      expect(removeSpy).toHaveBeenCalledWith('click', expect.any(Function))
      expect(removeSpy).toHaveBeenCalledWith('keydown', expect.any(Function))

      removeSpy.mockRestore()
    })
  })

  describe('toggleNotifications', () => {
    it('subscribes, notifies success and closes the dropdown', async () => {
      vi.mocked(isSubscribedToPushNotifications)
        .mockResolvedValueOnce(false) // on mount
        .mockResolvedValueOnce(true) // after subscribing
      const mounted = await openDropdown()

      await mounted.get(ACTION).trigger('click')
      await flushPromises()

      expect(subscribeToPushNotifications).toHaveBeenCalledTimes(1)
      expect(unsubscribeFromPushNotifications).not.toHaveBeenCalled()
      expect(notifySuccess).toHaveBeenCalledWith('Notifications have been enabled.')
      expect(notifyError).not.toHaveBeenCalled()
      expect(mounted.get(DROPDOWN).isVisible()).toBe(false)
      expect(mounted.findComponent(BellIcon).exists()).toBe(true)
    })

    it('unsubscribes, notifies success and closes the dropdown', async () => {
      vi.mocked(isSubscribedToPushNotifications)
        .mockResolvedValueOnce(true) // on mount
        .mockResolvedValueOnce(false) // after unsubscribing
      const mounted = await openDropdown()

      await mounted.get(ACTION).trigger('click')
      await flushPromises()

      expect(unsubscribeFromPushNotifications).toHaveBeenCalledTimes(1)
      expect(subscribeToPushNotifications).not.toHaveBeenCalled()
      expect(notifySuccess).toHaveBeenCalledWith('Notifications have been disabled.')
      expect(mounted.get(DROPDOWN).isVisible()).toBe(false)
      expect(mounted.findComponent(BellSlashIcon).exists()).toBe(true)
    })

    it('shows a loading state while the operation is in progress', async () => {
      let resolveSubscribe: () => void = () => undefined
      vi.mocked(subscribeToPushNotifications).mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveSubscribe = resolve
          }),
      )
      vi.mocked(isSubscribedToPushNotifications)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true)
      const mounted = await openDropdown()

      await mounted.get(ACTION).trigger('click')

      expect(mounted.get(ACTION).text()).toContain('Please wait...')
      expect(mounted.get(ACTION).attributes('disabled')).toBeDefined()
      expect(mounted.get(ACTION).attributes('aria-busy')).toBe('true')

      resolveSubscribe()
      await flushPromises()

      expect(notifySuccess).toHaveBeenCalledTimes(1)
      expect(mounted.get(ACTION).isVisible()).toBe(false)
    })

    it('reports an error when the notification state does not match the request', async () => {
      // Subscribe resolves but the browser still reports "not subscribed".
      const mounted = await openDropdown()

      await mounted.get(ACTION).trigger('click')
      await flushPromises()

      expect(notifyError).toHaveBeenCalledWith('Unable to update notification settings.')
      expect(notifySuccess).not.toHaveBeenCalled()
      expect(mounted.find(DROPDOWN).exists()).toBe(true)
    })

    it('notifies with the error message and keeps the dropdown open when the operation fails', async () => {
      vi.mocked(subscribeToPushNotifications).mockRejectedValue(
        new Error('Notification permission was not granted.'),
      )
      const mounted = await openDropdown()

      await mounted.get(ACTION).trigger('click')
      await flushPromises()

      expect(notifyError).toHaveBeenCalledWith('Notification permission was not granted.')
      expect(notifySuccess).not.toHaveBeenCalled()
      expect(mounted.find(DROPDOWN).exists()).toBe(true)
      expect(mounted.get(ACTION).attributes('disabled')).toBeUndefined()
      expect(mounted.get(ACTION).text()).toBe('Turn on notifications')
    })

    it('notifies with a fallback message for non-Error failures', async () => {
      vi.mocked(unsubscribeFromPushNotifications).mockRejectedValue('nope')
      vi.mocked(isSubscribedToPushNotifications).mockResolvedValue(true)
      const mounted = await openDropdown()

      await mounted.get(ACTION).trigger('click')
      await flushPromises()

      expect(notifyError).toHaveBeenCalledWith('Unable to update notification settings.')
    })

    it('rechecks the actual notification state after a failure', async () => {
      vi.mocked(isSubscribedToPushNotifications)
        .mockResolvedValueOnce(false) // on mount
        .mockResolvedValueOnce(true) // recheck after failure
      vi.mocked(subscribeToPushNotifications).mockRejectedValue(new Error('Backend failed'))
      const mounted = await openDropdown()

      await mounted.get(ACTION).trigger('click')
      await flushPromises()

      expect(isSubscribedToPushNotifications).toHaveBeenCalledTimes(2)
      expect(mounted.findComponent(BellIcon).exists()).toBe(true)
      expect(mounted.get(ACTION).text()).toBe('Turn off notifications')
    })

    it('notifies when rechecking the state after a failure also fails', async () => {
      vi.mocked(isSubscribedToPushNotifications)
        .mockResolvedValueOnce(false) // on mount
        .mockRejectedValueOnce(new Error('Status check failed'))
      vi.mocked(subscribeToPushNotifications).mockRejectedValue(new Error('Backend failed'))
      const mounted = await openDropdown()

      await mounted.get(ACTION).trigger('click')
      await flushPromises()

      expect(notifyError).toHaveBeenNthCalledWith(1, 'Backend failed')
      expect(notifyError).toHaveBeenNthCalledWith(2, 'Status check failed')
    })

    it('uses a fallback message when the status recheck fails with a non-Error', async () => {
      vi.mocked(isSubscribedToPushNotifications)
        .mockResolvedValueOnce(false) // on mount
        .mockRejectedValueOnce('nope')
      vi.mocked(subscribeToPushNotifications).mockRejectedValue(new Error('Backend failed'))
      const mounted = await openDropdown()

      await mounted.get(ACTION).trigger('click')
      await flushPromises()

      expect(notifyError).toHaveBeenNthCalledWith(2, 'Unable to refresh notification status.')
    })
  })
})
