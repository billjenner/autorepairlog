import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

test('non-admin lists use associated autos and surface RPC failures', async () => {
  const calls = []
  const selections = []
  let rpcError = null
  let serviceRows = []
  let serviceLogRows = []
  const client = {
    rpc(name) {
      calls.push(['rpc', name])
      return Promise.resolve({
        data: rpcError ? null : [{ auto_id: 26 }, { auto_id: 2 }],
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
          const data = table === 'service' ? serviceRows : table === 'service_log' ? serviceLogRows : []
          resolve({ data, count: 0, error: null })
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
    assert.ok(
      selections.some(
        ([table, fields]) => table === 'auto' && fields === '*, schedule(schedule_id, service(count))',
      ),
    )
    await schedule.loadTemplateAutos(options)
    await schedule.loadSchedules(options)
    await service.loadScheduleOptions(options)
    await service.loadDashboardScheduleOptions(options)
    await service.loadNavAvailability(options)
    await orders.loadAutoOptions(options)
    await logs.loadOrderOptions(options)
    const filters = calls.filter((call) => call[0] !== 'rpc')
    assert.equal(filters.length, 12)
    for (const [, field, ids] of filters) {
      assert.equal(field, 'auto_id')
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
    serviceRows = [
      {
        service_id: 53,
        name: 'Batteries',
        last_miles: null,
        last_date: null,
      },
    ]
    serviceLogRows = [
      {
        service_id: 53,
        service_miles: 242848,
        service_date: '2026-03-20T00:00:00Z',
        service_order: { is_active: true },
      },
    ]
    assert.deepEqual(await schedule.loadServices(1), [
      {
        service_id: 53,
        name: 'Batteries',
        last_miles: 242848,
        last_date: '2026-03-20',
      },
    ])
    serviceRows = []
    serviceLogRows = []
    await schedule.copyServices(1, 2)
    const scheduleSelection =
      '*, auto:auto!inner(isTemplate, is_active, year, make, model, color), ' +
      'service(service_id, name, interval_miles, interval_months, last_date, last_miles, allow_notifications, is_deferred)'
    assert.deepEqual(selections, [
      ['schedule', scheduleSelection],
      ['schedule', scheduleSelection],
      [
        'service',
        'service_id, name, interval_miles, interval_months, last_date, last_miles, allow_notifications, is_deferred',
      ],
      [
        'service_log',
        'service_id, service_date, service_miles, service_order!inner(is_active)',
      ],
      [
        'service',
        'name, notes, service_type, interval_miles, interval_months, allow_notifications, is_deferred',
      ],
    ])

    serviceRows = [
      { service_id: 53, name: 'Missing', last_miles: null, last_date: null },
      { service_id: 54, name: 'Zero', last_miles: null, last_date: null },
    ]
    serviceLogRows = [
      { service_id: 53, service_miles: null, service_date: null },
      { service_id: 54, service_miles: 0, service_date: null },
    ]
    const lastServices = await schedule.loadServices(1)
    assert.equal(lastServices[0].last_miles, null)
    assert.equal(lastServices[1].last_miles, 0)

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
