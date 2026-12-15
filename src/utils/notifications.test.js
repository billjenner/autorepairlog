import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

function createNotificationTestServer() {
  return createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    plugins: [
      {
        name: 'notification-test-dependencies',
        resolveId(id) {
          if (id === '@/lib/supabase') return '\0test-supabase'
          if (id === '@/utils/rules') return '\0test-rules'
        },
        load(id) {
          if (id === '\0test-supabase') {
            return 'export const supabase = globalThis.__notificationTest.client'
          }
          if (id === '\0test-rules') {
            return 'export const predictFutureServices = (...args) => globalThis.__notificationTest.predict(...args)'
          }
        },
      },
    ],
  })
}

test('maintenance preference prevents loading and stops an in-flight notification check', async () => {
  const server = await createNotificationTestServer()
  let queries = 0
  let predictions = 0
  let notifyCount = 0
  let release
  globalThis.__notificationTest = {
    client: {
      from() {
        queries++
        throw new Error('Unexpected database query')
      },
    },
    predict() {
      predictions++
      return new Promise((resolve) => {
        release = resolve
      })
    },
  }
  try {
    const { checkServiceNotifications } = await server.ssrLoadModule('/src/utils/notifications.js')
    const q = { notify: () => notifyCount++ }
    const profile = {
      profile_id: 42,
      allow_in_app_notifications: true,
      use_maintenance_tracking: false,
    }
    await checkServiceNotifications(q, profile)
    assert.equal(predictions, 0)
    assert.equal(queries, 0)
    assert.equal(notifyCount, 0)

    profile.use_maintenance_tracking = true
    let enabled = true
    const pending = checkServiceNotifications(q, profile, Date.now(), () => enabled)
    assert.equal(predictions, 1)
    enabled = false
    release([
      {
        services: [{ allow_notifications: true, miles_to_go: -1 }],
      },
    ])
    await pending
    assert.equal(queries, 0)
    assert.equal(notifyCount, 0)

    const defaultProfile = { profile_id: 43, allow_in_app_notifications: true }
    const defaultPending = checkServiceNotifications(q, defaultProfile)
    assert.equal(predictions, 2)
    release([])
    await defaultPending
  } finally {
    delete globalThis.__notificationTest
    await server.close()
  }
})

test('records an in-app notification using the notifications schema', async () => {
  let inserted
  let notified = 0
  globalThis.__notificationTest = {
    client: {
      from(table) {
        assert.equal(table, 'notifications')
        return {
          select() {
            return this
          },
          eq() {
            return this
          },
          gte() {
            return Promise.resolve({ data: [], error: null })
          },
          insert(payload) {
            inserted = payload
            return Promise.resolve({ error: null })
          },
        }
      },
    },
    predict: async () => [
      {
        auto_id: 7,
        label: 'Test auto',
        services: [
          {
            service_id: 9,
            name: 'Oil change',
            allow_notifications: true,
            miles_to_go: -1,
            next_miles: 10000,
          },
        ],
      },
    ],
  }
  const server = await createNotificationTestServer()
  try {
    const { checkServiceNotifications } = await server.ssrLoadModule('/src/utils/notifications.js')
    await checkServiceNotifications(
      { notify: () => notified++ },
      { profile_id: 42, allow_in_app_notifications: true },
    )

    assert.equal(notified, 1)
    assert.deepEqual(Object.keys(inserted).sort(), [
      'auto_id',
      'date_sent',
      'delivery_status',
      'message',
      'notifications_type',
      'profile_id',
      'service_id',
      'subject',
    ])
    assert.equal(inserted.notifications_type, 'in_app')
    assert.equal(inserted.profile_id, 42)
    assert.equal(inserted.auto_id, 7)
    assert.equal(inserted.service_id, 9)
    assert.equal(inserted.delivery_status, 'sent')
  } finally {
    delete globalThis.__notificationTest
    await server.close()
  }
})
