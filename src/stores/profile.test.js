import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

test('profile payload preserves explicit tracking preferences without overwriting omitted fields', async () => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  })

  try {
    const { useProfileStore } = await server.ssrLoadModule('/src/stores/profile.js')
    setActivePinia(createPinia())
    const store = useProfileStore()
    assert.deepEqual(
      store.buildProfilePayload('user-1', {
        fname: ' Jane ',
        lname: ' Doe ',
        use_fuel_tracking: false,
        use_maintenance_tracking: true,
        allow_web_notifications: false,
      }),
      {
        user_id: 'user-1',
        fname: 'Jane',
        lname: 'Doe',
        use_fuel_tracking: false,
        use_maintenance_tracking: true,
        allow_web_notifications: false,
      },
    )
    assert.deepEqual(store.buildProfilePayload('user-1', {}), {
      user_id: 'user-1',
      fname: '',
      lname: '',
    })
  } finally {
    await server.close()
  }
})

test('tracking preferences and disclaimer acknowledgment require successful profile updates', async () => {
  const calls = []
  let response = null
  const client = {
    from(table) {
      calls.push(['from', table])
      return {
        update(payload) {
          calls.push(['update', payload])
          return this
        },
        eq(field, value) {
          calls.push(['eq', field, value])
          return this
        },
        select() {
          return this
        },
        single() {
          return Promise.resolve(response)
        },
      }
    },
  }
  globalThis.__profileTestClient = client
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [
      {
        name: 'profile-test-client',
        enforce: 'pre',
        resolveId(id) {
          if (id.replaceAll('\\', '/').endsWith('/lib/supabase')) {
            return '\0profile-test-client'
          }
        },
        load(id) {
          if (id === '\0profile-test-client') {
            return 'export const supabase = globalThis.__profileTestClient'
          }
        },
      },
    ],
  })
  try {
    const { useProfileStore } = await server.ssrLoadModule('/src/stores/profile.js')
    setActivePinia(createPinia())
    const store = useProfileStore()
    for (const [choice, fuel, maintenance] of [
      ['fuel', true, false],
      ['maintenance', false, true],
      ['both', true, true],
    ]) {
      calls.length = 0
      const saved = {
        user_id: 'user-1',
        use_fuel_tracking: fuel,
        use_maintenance_tracking: maintenance,
        tracking_preferences_confirmed: true,
      }
      response = { data: saved, error: null }
      assert.deepEqual(await store.saveTrackingPreferences('user-1', choice), saved)
      assert.deepEqual(calls, [
        ['from', 'profile'],
        [
          'update',
          {
            use_fuel_tracking: fuel,
            use_maintenance_tracking: maintenance,
            tracking_preferences_confirmed: true,
          },
        ],
        ['eq', 'user_id', 'user-1'],
      ])
      assert.deepEqual(store.currentProfile, saved)
    }

    calls.length = 0
    const previousProfile = store.currentProfile
    assert.equal(await store.saveTrackingPreferences('user-1', null), null)
    assert.match(store.error, /Choose/)
    assert.deepEqual(calls, [])

    response = { data: null, error: new Error('Database unavailable') }
    assert.equal(await store.saveTrackingPreferences('user-1', 'fuel'), null)
    assert.equal(store.error, 'Database unavailable')
    assert.deepEqual(store.currentProfile, previousProfile)

    calls.length = 0
    assert.equal(await store.acknowledgeDisclaimer('user-1'), null)
    assert.equal(store.error, 'Database unavailable')
    assert.deepEqual(store.currentProfile, previousProfile)
    assert.deepEqual(calls, [
      ['from', 'profile'],
      ['update', { disclaimer_acknowledged: true }],
      ['eq', 'user_id', 'user-1'],
    ])

    response = { data: { ...previousProfile, disclaimer_acknowledged: false }, error: null }
    assert.equal(await store.acknowledgeDisclaimer('user-1'), null)
    assert.match(store.error, /not saved/)
    assert.deepEqual(store.currentProfile, previousProfile)

    calls.length = 0
    const acknowledged = { ...previousProfile, disclaimer_acknowledged: true }
    response = { data: acknowledged, error: null }
    assert.deepEqual(await store.acknowledgeDisclaimer('user-1'), acknowledged)
    assert.deepEqual(store.currentProfile, acknowledged)
    assert.deepEqual(calls, [
      ['from', 'profile'],
      ['update', { disclaimer_acknowledged: true }],
      ['eq', 'user_id', 'user-1'],
    ])

    calls.length = 0
    assert.equal(await store.acknowledgeDisclaimer(null), null)
    assert.match(store.error, /No current user/)
    assert.deepEqual(calls, [])
  } finally {
    await server.close()
    delete globalThis.__profileTestClient
  }
})
