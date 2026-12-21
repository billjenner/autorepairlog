import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

test('admin auto management loads all records, edits details and handles permanent deletion', async () => {
  const calls = []
  const removedPhotos = []
  const uploadedPhotos = []
  let response = { data: [], error: null, count: 0 }
  let pages = null
  globalThis.__autoManagementTestClient = {
    from(table) {
      calls.push(['from', table])
      return {
        select(fields, options) {
          calls.push(['select', fields, options])
          return this
        },
        order(field, options) {
          calls.push(['order', field, options])
          return this
        },
        range(from, to) {
          calls.push(['range', from, to])
          return this
        },
        update(payload) {
          calls.push(['update', payload])
          return this
        },
        eq(field, value) {
          calls.push(['eq', field, value])
          return this
        },
        single() {
          return Promise.resolve(response)
        },
        maybeSingle() {
          return Promise.resolve(response)
        },
        then(resolve) {
          resolve(pages ? pages.shift() : response)
        },
      }
    },
    rpc(name, payload) {
      calls.push(['rpc', name, payload])
      const result = Promise.resolve(response)
      result.single = () => Promise.resolve(response)
      return result
    },
    storage: {
      from() {
        return {
          upload: async (path) => {
            uploadedPhotos.push(path)
            return { error: null }
          },
          remove: async (paths) => {
            removedPhotos.push(...paths)
            return { error: null }
          },
        }
      },
    },
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [
      {
        name: 'auto-management-test-client',
        enforce: 'pre',
        resolveId(id) {
          if (id.replaceAll('\\', '/').endsWith('/lib/supabase')) {
            return '\0auto-management-test-client'
          }
        },
        load(id) {
          if (id === '\0auto-management-test-client') {
            return 'export const supabase = globalThis.__autoManagementTestClient'
          }
        },
      },
    ],
  })

  try {
    const { useAutoStore } = await server.ssrLoadModule('/src/stores/auto.js')
    setActivePinia(createPinia())
    const store = useAutoStore()
    const auto = {
      auto_id: 7,
      make: 'Old',
      is_active: false,
      schedule: [
        { schedule_id: 9, is_active: false, service: [{ count: 3 }] },
        { schedule_id: 10, is_active: true, service: [{ count: 0 }] },
      ],
    }
    response = { data: [auto], error: null, count: 1 }
    assert.deepEqual(await store.loadManagedAutos(), [auto])
    assert.deepEqual(calls, [
      ['from', 'auto'],
      ['select', '*, schedule(schedule_id, is_active, service(count))', { count: 'exact' }],
      ['order', 'auto_id', { ascending: true }],
      ['range', 0, 999],
    ])

    calls.length = 0
    const secondAuto = { ...auto, auto_id: 8, schedule: [] }
    pages = [
      { data: [auto], error: null, count: 2 },
      { data: [secondAuto], error: null, count: 2 },
    ]
    assert.deepEqual(await store.loadManagedAutos(), [auto, secondAuto])
    assert.deepEqual(
      calls.filter((call) => call[0] === 'range'),
      [
        ['range', 0, 999],
        ['range', 1, 1000],
      ],
    )
    pages = null

    calls.length = 0
    store.auto = [{ auto_id: 7, make: 'Old', schedule: auto.schedule }]
    response = { data: { auto_id: 7, make: 'New', is_active: true }, error: null }
    await store.updateManagedAuto(7, {
      make: ' New ',
      model: 'A',
      is_active: true,
      isTemplate: false,
    })
    assert.equal(store.managedAutos[0].make, 'New')
    assert.equal(store.managedAutos[0].is_active, true)
    assert.deepEqual(store.managedAutos[0].schedule, auto.schedule)
    assert.deepEqual(store.auto[0].schedule, auto.schedule)
    assert.ok(calls.some((call) => call[0] === 'update' && call[1].is_active === true))
    assert.ok(!calls.some((call) => call[0] === 'eq' && call[1] === 'profile_id'))

    calls.length = 0
    await store.updateAuto(7, { make: 'New' })
    assert.deepEqual(store.auto[0].schedule, auto.schedule)
    assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'auto_id' && call[2] === 7))
    assert.ok(!calls.some((call) => call[0] === 'eq' && call[1] === 'profile_id'))

    store.auto = [{ auto_id: 7, photo_url: 'stale-photo', schedule: auto.schedule }]
    response = { data: { auto_id: 7, photo_url: 'new-photo' }, error: null }
    await store.uploadAutoPhoto(
      99,
      7,
      { type: 'image/png', size: 10, name: 'photo.png' },
      'managed-photo',
    )
    assert.deepEqual(removedPhotos, ['managed-photo'])
    assert.ok(uploadedPhotos[0].startsWith('99/7/'))
    assert.ok(!calls.some((call) => call[0] === 'eq' && call[1] === 'profile_id'))
    assert.deepEqual(store.managedAutos[0].schedule, auto.schedule)
    assert.deepEqual(store.auto[0].schedule, auto.schedule)
    response = { data: { auto_id: 7, photo_url: null }, error: null }
    await store.removeAutoPhoto(7, 'new-photo')
    assert.deepEqual(store.auto[0].schedule, auto.schedule)
    assert.deepEqual(removedPhotos, ['managed-photo', 'new-photo'])

    calls.length = 0
    response = { data: true, error: null }
    assert.equal(await store.deleteAuto(7), true)
    assert.deepEqual(calls, [
      ['rpc', 'deactivate_auto', { target_auto_id: 7 }],
    ])

    response = { data: null, error: new Error('Deletion denied') }
    assert.equal(await store.permanentlyDeleteAuto(7), false)
    assert.equal(store.error, 'Deletion denied')
    assert.equal(store.managedAutos.length, 2)

    response = { data: false, error: null }
    assert.equal(await store.permanentlyDeleteAuto(7), false)
    assert.match(store.error, /no longer exists/)
    assert.equal(store.managedAutos.length, 2)

    response = { data: true, error: null }
    assert.equal(await store.permanentlyDeleteAuto(7), true)
    assert.deepEqual(calls.at(-1), ['rpc', 'admin_delete_auto', { target_auto_id: 7 }])
    assert.deepEqual(store.managedAutos, [secondAuto])

    response = { data: { auto_id: 9, make: 'New' }, error: null }
    assert.equal((await store.createAuto(3, { make: ' New ' })).auto_id, 9)
    assert.equal(calls.at(-1)[1], 'create_owned_auto')
    assert.equal(calls.at(-1)[2].auto_data.profile_id, 3)
    assert.equal(calls.at(-1)[2].auto_data.make, 'New')
    response = { data: null, error: new Error('Creation denied') }
    assert.equal(await store.createAuto(3, { make: 'New' }), null)
    assert.equal(store.error, 'Creation denied')
  } finally {
    delete globalThis.__autoManagementTestClient
    await server.close()
  }
})
