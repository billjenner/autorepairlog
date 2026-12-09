import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

test('non-admin lists use all accessible profiles and surface RPC failures', async () => {
  const calls = []
  const selections = []
  let rpcError = null
  const client = {
    rpc(name) {
      calls.push(['rpc', name])
      return Promise.resolve({
        data: rpcError ? null : [{ profile_id: 26 }, { profile_id: 2 }],
        error: rpcError,
      })
    },
    from(table) {
      const query = {
        select(fields) {
          selections.push([table, fields])
          return this
        },
        eq() {
          return this
        },
        order() {
          return this
        },
        in(field, values) {
          calls.push([table, field, values])
          return this
        },
        then(resolve) {
          resolve({ data: [], count: 0, error: null })
        },
      }
      return query
    },
  }
  globalThis.__sharingTestClient = client
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [
      {
        name: 'sharing-test-client',
        enforce: 'pre',
        resolveId(id) {
          if (id.replaceAll('\\', '/').endsWith('/lib/supabase')) {
            return '\0sharing-test-client'
          }
        },
        load(id) {
          if (id === '\0sharing-test-client') {
            return 'export const supabase = globalThis.__sharingTestClient'
          }
        },
      },
    ],
  })
  try {
    const [
      { useAutoStore },
      { useScheduleStore },
      { useServiceStore },
      { useServiceOrderStore },
      { useServiceLogStore },
    ] = await Promise.all([
      server.ssrLoadModule('/src/stores/auto.js'),
      server.ssrLoadModule('/src/stores/schedule.js'),
      server.ssrLoadModule('/src/stores/service.js'),
      server.ssrLoadModule('/src/stores/serviceOrder.js'),
      server.ssrLoadModule('/src/stores/serviceLog.js'),
    ])
    setActivePinia(createPinia())
    const auto = useAutoStore()
    const schedule = useScheduleStore()
    const service = useServiceStore()
    const orders = useServiceOrderStore()
    const logs = useServiceLogStore()
    const options = { profileId: 26, isAdmin: false }
    await auto.loadAuto(26)
    assert.equal(auto.error, null)
    await schedule.loadTemplateAutos(options)
    await schedule.loadSchedules(options)
    await service.loadScheduleOptions(options)
    await service.loadDashboardScheduleOptions(options)
    await service.loadNavAvailability(options)
    await orders.loadAutoOptions(options)
    await logs.loadOrderOptions(options)
    const filters = calls.filter((call) => call[0] !== 'rpc')
    assert.equal(filters.length, 10)
    for (const [, field, ids] of filters) {
      assert.ok(['profile_id', 'auto.profile_id'].includes(field))
      assert.deepEqual(ids, [26, 2])
    }

    assert.deepEqual(service.buildPayload({ name: 'Inspection', interval_months: 24 }), {
      schedule_id: null,
      name: 'Inspection',
      notes: null,
      service_type: null,
      interval_miles: 0,
      interval_months: 24,
      last_date: null,
      last_miles: null,
      allow_notifications: false,
      is_deferred: false,
    })
    selections.length = 0
    await schedule.loadSchedules({ isAdmin: true })
    await schedule.loadTemplateSchedules({ isAdmin: true })
    await schedule.loadServices(1)
    await schedule.copyServices(1, 2)
    const scheduleSelection =
      '*, auto:auto!inner(profile_id, isTemplate, is_active, year, make, model, color), ' +
      'service(service_id, name, interval_miles, interval_months, last_date, last_miles, allow_notifications, is_deferred)'
    assert.deepEqual(selections, [
      ['schedule', scheduleSelection],
      ['schedule', scheduleSelection],
      [
        'service',
        'service_id, name, interval_miles, interval_months, last_date, last_miles, allow_notifications, is_deferred',
      ],
      [
        'service',
        'name, notes, service_type, interval_miles, interval_months, allow_notifications, is_deferred',
      ],
    ])

    calls.length = 0
    rpcError = new Error('RPC failed')
    auto.auto = [{ auto_id: 123 }]
    await auto.loadAuto(26)
    assert.deepEqual(auto.auto, [])
    assert.equal(auto.error, 'RPC failed')
    assert.equal(
      calls.some((call) => call[0] !== 'rpc'),
      false,
    )
  } finally {
    await server.close()
    delete globalThis.__sharingTestClient
  }
})
