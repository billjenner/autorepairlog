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

test('profile updates persist preferences, disclaimer acknowledgment, and default auto', async () => {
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

    calls.length = 0
    const withDefault = { ...acknowledged, default_auto_id: 23 }
    response = { data: withDefault, error: null }
    assert.deepEqual(await store.setDefaultAuto('user-1', 23), withDefault)
    assert.deepEqual(calls, [
      ['from', 'profile'],
      ['update', { default_auto_id: 23 }],
      ['eq', 'user_id', 'user-1'],
    ])
    assert.deepEqual(store.currentProfile, withDefault)
    assert.deepEqual(store.profile[0], withDefault)

    response = { data: null, error: new Error('Database unavailable') }
    assert.equal(await store.setDefaultAuto('user-1', 24), null)
    assert.equal(store.error, 'Database unavailable')
    assert.deepEqual(store.currentProfile, withDefault)

    store.currentProfile = { user_id: 'user-2', default_auto_id: 30 }
    response = { data: { ...withDefault, default_auto_id: 24 }, error: null }
    assert.equal((await store.setDefaultAuto('user-1', 24)).default_auto_id, 24)
    assert.equal(store.currentProfile.default_auto_id, 30)

    calls.length = 0
    assert.equal(await store.setDefaultAuto('user-1', null), null)
    assert.match(store.error, /user and auto/)
    assert.deepEqual(calls, [])
  } finally {
    await server.close()
    delete globalThis.__profileTestClient
  }
})

test('default auto is assigned only when the owning profile has no default', async () => {
  const calls = []
  let storedProfile = { profile_id: 42, user_id: 'user-1', default_auto_id: null }
  let updateError = null
  let allowUpdate = true
  const client = {
    from(table) {
      calls.push(['from', table])
      return {
        update(payload) {
          calls.push(['update', payload])
          this.payload = payload
          return this
        },
        eq(field, value) {
          calls.push(['eq', field, value])
          return this
        },
        is(field, value) {
          calls.push(['is', field, value])
          return this
        },
        select() {
          return this
        },
        maybeSingle() {
          if (updateError) return Promise.resolve({ data: null, error: updateError })
          if (!allowUpdate || storedProfile.default_auto_id !== null) {
            return Promise.resolve({ data: null, error: null })
          }
          storedProfile = { ...storedProfile, ...this.payload }
          return Promise.resolve({ data: storedProfile, error: null })
        },
        single() {
          return Promise.resolve({ data: storedProfile, error: null })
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
    store.currentProfile = { ...storedProfile }
    store.profile = [{ ...storedProfile }]

    assert.equal((await store.setDefaultAutoIfMissing(42, 10)).default_auto_id, 10)
    assert.deepEqual(calls, [
      ['from', 'profile'],
      ['update', { default_auto_id: 10 }],
      ['eq', 'profile_id', 42],
      ['is', 'default_auto_id', null],
    ])
    assert.equal(store.currentProfile.default_auto_id, 10)
    assert.equal(store.profile[0].default_auto_id, 10)

    calls.length = 0
    store.currentProfile = { profile_id: 99, user_id: 'other', default_auto_id: null }
    assert.equal((await store.setDefaultAutoIfMissing(42, 11)).default_auto_id, 10)
    assert.equal(store.currentProfile.profile_id, 99)
    assert.equal(storedProfile.default_auto_id, 10)
    assert.deepEqual(calls.slice(-2), [
      ['from', 'profile'],
      ['eq', 'profile_id', 42],
    ])

    updateError = new Error('Database unavailable')
    assert.equal(await store.setDefaultAutoIfMissing(42, 11), null)
    assert.equal(store.error, 'Database unavailable')

    updateError = null
    allowUpdate = false
    storedProfile = { ...storedProfile, default_auto_id: null }
    assert.equal(await store.setDefaultAutoIfMissing(42, 11), null)
    assert.match(store.error, /Unable to set/)
  } finally {
    await server.close()
    delete globalThis.__profileTestClient
  }
})
