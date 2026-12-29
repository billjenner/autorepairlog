import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

test('predictions use month intervals and query the current service columns', async () => {
  const selections = {}
  const logRanges = []
  let logError = null
  const data = {
    auto: [{ auto_id: 1 }],
    mileage: [],
    service_log: [],
    schedule: [
      {
        auto_id: 1,
        service: [
          {
            service_id: 2,
            name: 'Inspection',
            service_type: 'I',
            interval_months: 24,
            last_date: '2024-02-29',
            is_active: true,
          },
        ],
      },
    ],
  }
  globalThis.__rulesTestClient = {
    rpc() {
      return Promise.resolve({ data: [{ auto_id: 1 }], error: null })
    },
    from(table) {
      let start = 0
      let end = Infinity
      return {
        select(fields) {
          selections[table] = fields
          return this
        },
        in() {
          return this
        },
        eq() {
          return this
        },
        order(field) {
          assert.equal(table, 'service_log')
          assert.equal(field, 'service_log_id')
          return this
        },
        range(from, to) {
          start = from
          end = to
          logRanges.push([from, to])
          return this
        },
        then(resolve) {
          resolve({
            data: data[table].slice(start, end + 1),
            error: table === 'service_log' && start > 0 ? logError : null,
          })
        },
      }
    },
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [
      {
        name: 'prediction-test-supabase',
        resolveId(id) {
          if (id === '@/lib/supabase') return '\0prediction-test-supabase'
        },
        load(id) {
          if (id === '\0prediction-test-supabase') {
            return 'export const supabase = globalThis.__rulesTestClient'
          }
        },
      },
    ],
  })
  try {
    const {
      predictFutureServices,
      predictServiceOccurrence,
      estimateLastServiceDate,
      estimateLastServiceMiles,
    } = await server.ssrLoadModule('/src/utils/rules.js')
    data.schedule[0].service.push(
      { service_id: 3, name: 'Inactive', is_active: false },
      { service_id: 4, name: 'Deferred', is_active: true, is_deferred: true },
    )
    const [auto] = await predictFutureServices(1, Date.UTC(2025, 0, 1))
    assert.deepEqual(auto.services.map((service) => service.service_id), [2, 4])
    assert.equal(auto.services[1].is_deferred, true)
    data.schedule[0].service.splice(1)
    assert.equal(
      selections.schedule,
      'schedule_id, auto_id, service(service_id, name, service_type, interval_miles, interval_months, last_miles, last_date, is_active, allow_notifications, is_deferred)',
    )
    assert.equal(
      selections.service_log,
      'service_id, service_date, service_miles, service_order!inner(auto_id, is_active)',
    )
    assert.equal(auto.services[0].next_date, '2026-02-28')
    assert.equal(auto.services[0].interval_months, 24)
    assert.equal(auto.services[0].service_type, 'I')
    assert.equal(auto.services[0].is_deferred, false)
    assert.equal(
      predictServiceOccurrence(
        { last_date: '2024-02-29', interval_months: 0 },
        { latestMiles: null, milesPerDay: null, today: Date.UTC(2025, 0, 1) },
      ).next_date,
      null,
    )

    const mileage = [
      { miles: 7800, date: '2026-12-07' },
      { miles: 7000, date: '2026-11-05' },
      { miles: 7200, date: '2026-11-06' },
    ]
    assert.equal(estimateLastServiceDate({ last_miles: 7150 }, { auto: {}, mileage }), '2026-11-06')
    assert.equal(estimateLastServiceDate({ last_miles: 7200 }, { auto: {}, mileage }), '2026-11-06')
    assert.equal(
      estimateLastServiceDate(
        { last_miles: 6500 },
        { auto: { purchase_mileage: 6000, purchase_date: '2026-10-01' }, mileage },
      ),
      '2026-10-19',
    )
    assert.equal(estimateLastServiceDate({ last_miles: 8000 }, { auto: {}, mileage }), null)
    assert.equal(estimateLastServiceDate({ last_miles: 6500 }, { auto: {}, mileage }), null)
    assert.equal(estimateLastServiceMiles({ last_date: '2026-11-21' }, { auto: {}, mileage }), 7490)
    assert.equal(estimateLastServiceMiles({ last_date: '2026-11-06' }, { auto: {}, mileage }), 7200)
    assert.equal(
      estimateLastServiceMiles(
        { last_date: '2026-10-19' },
        { auto: { purchase_mileage: 6000, purchase_date: '2026-10-01' }, mileage },
      ),
      6514,
    )
    assert.equal(estimateLastServiceMiles({ last_date: '2026-12-08' }, { auto: {}, mileage }), null)
    assert.equal(estimateLastServiceMiles({ last_date: '2026-11-04' }, { auto: {}, mileage }), null)
    assert.equal(
      estimateLastServiceMiles(
        { last_date: '2026-11-06' },
        { auto: {}, mileage: [{ miles: 0, date: '2026-11-06' }] },
      ),
      0,
    )
    assert.equal(
      estimateLastServiceMiles(
        { last_date: '2026-11-06' },
        {
          auto: {},
          mileage: [
            { miles: 100, date: '2026-11-05' },
            { miles: 50, date: '2026-11-07' },
          ],
        },
      ),
      null,
    )

    data.auto[0] = { auto_id: 1 }
    data.mileage = mileage.map((row) => ({ ...row, auto_id: 1 }))
    data.schedule[0].service[0] = {
      service_id: 2,
      name: 'Air Conditioner Compressor & coolant',
      interval_miles: 15000,
      interval_months: 12,
      last_miles: 7150,
      is_active: true,
    }
    const [predictedAuto] = await predictFutureServices(1, Date.UTC(2026, 11, 14))
    assert.equal(predictedAuto.services[0].estimated_last_date, '2026-11-06')
    assert.equal(predictedAuto.services[0].next_date, '2027-11-06')

    data.schedule[0].service[0].last_date = '2026-10-20'
    const [recordedAuto] = await predictFutureServices(1, Date.UTC(2026, 11, 14))
    assert.equal(recordedAuto.services[0].estimated_last_date, null)
    assert.equal(recordedAuto.services[0].next_date, '2027-10-20')

    data.schedule[0].service[0].last_miles = null
    data.schedule[0].service[0].last_date = '2026-11-21'
    const [estimatedMilesAuto] = await predictFutureServices(1, Date.UTC(2026, 11, 14))
    assert.equal(estimatedMilesAuto.services[0].estimated_last_miles, 7490)
    assert.equal(estimatedMilesAuto.services[0].last_miles, null)
    assert.equal(estimatedMilesAuto.services[0].next_miles, null)
    assert.equal(estimatedMilesAuto.services[0].estimated_next_miles, 22490)
    assert.equal(estimatedMilesAuto.services[0].next_date, '2027-11-21')

    data.schedule[0].service[0].interval_miles = 0
    const [noIntervalAuto] = await predictFutureServices(1, Date.UTC(2026, 11, 14))
    assert.equal(noIntervalAuto.services[0].estimated_next_miles, null)

    data.schedule[0].service[0].interval_miles = null
    const [missingIntervalAuto] = await predictFutureServices(1, Date.UTC(2026, 11, 14))
    assert.equal(missingIntervalAuto.services[0].estimated_next_miles, null)

    data.schedule[0].service[0].last_miles = 0
    data.schedule[0].service[0].interval_miles = 15000
    const [recordedMilesAuto] = await predictFutureServices(1, Date.UTC(2026, 11, 14))
    assert.equal(recordedMilesAuto.services[0].estimated_last_miles, null)
    assert.equal(recordedMilesAuto.services[0].last_miles, 0)
    assert.equal(recordedMilesAuto.services[0].next_miles, 15000)
    assert.equal(recordedMilesAuto.services[0].estimated_next_miles, null)

    data.schedule[0].service[0].last_miles = null
    data.schedule[0].service[0].last_date = null
    data.service_log.push({
      service_id: 2,
      service_date: '2026-06-26',
      service_miles: 43259,
      service_order: { auto_id: 1 },
    })
    const [loggedAuto] = await predictFutureServices(1, Date.UTC(2026, 11, 14))
    assert.equal(loggedAuto.services[0].last_miles, 43259)
    assert.equal(loggedAuto.services[0].last_date, '2026-06-26')
    assert.equal(loggedAuto.services[0].next_miles, 58259)
    assert.equal(loggedAuto.services[0].next_date, '2027-06-26')

    data.mileage = []
    data.schedule[0].service[0].last_miles = 40000
    data.schedule[0].service[0].last_date = '2026-01-01'
    data.service_log = [
      ...Array.from({ length: 1000 }, () => ({
        service_id: 2,
        service_date: '2025-01-01',
        service_miles: 10000,
        service_order: { auto_id: 1 },
      })),
      {
        service_id: 2,
        service_date: '2026-06-01',
        service_miles: 60000,
        service_order: { auto_id: 1 },
      },
      {
        service_id: 2,
        service_date: '2026-10-01',
        service_miles: 50000,
        service_order: { auto_id: 1 },
      },
      {
        service_id: 2,
        service_date: '2030-01-01',
        service_miles: 90000,
        service_order: { auto_id: 2 },
      },
      {
        service_id: 3,
        service_date: '2030-01-01',
        service_miles: 90000,
        service_order: { auto_id: 1 },
      },
    ]
    logRanges.length = 0
    const [pagedAuto] = await predictFutureServices(1, Date.UTC(2026, 11, 14))
    assert.deepEqual(logRanges, [
      [0, 999],
      [1000, 1999],
    ])
    assert.equal(pagedAuto.services[0].last_miles, 60000)
    assert.equal(pagedAuto.services[0].last_date, '2026-10-01')
    assert.equal(pagedAuto.services[0].next_miles, 75000)
    assert.equal(pagedAuto.services[0].next_date, '2027-10-01')
    logError = new Error('Second page failed')
    await assert.rejects(predictFutureServices(1), /Second page failed/)
    logError = null
    data.service_log = []
    data.mileage = mileage.map((row) => ({ ...row, auto_id: 1 }))

    data.schedule[0].service[0].last_miles = null
    data.schedule[0].service[0].last_date = '2026-12-08'
    const [missingEstimateAuto] = await predictFutureServices(1, Date.UTC(2026, 11, 14))
    assert.equal(missingEstimateAuto.services[0].estimated_next_miles, null)

    data.mileage.push({ auto_id: 1, miles: 0, date: '2026-10-01' })
    data.schedule[0].service[0].last_date = '2026-10-01'
    const [zeroEstimateAuto] = await predictFutureServices(1, Date.UTC(2026, 11, 14))
    assert.equal(zeroEstimateAuto.services[0].estimated_next_miles, 15000)
  } finally {
    delete globalThis.__rulesTestClient
    await server.close()
  }
})

test('login checks include shared autos and report inaccessible profiles', async () => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    plugins: [
      {
        name: 'rules-test-supabase',
        resolveId(id) {
          if (id === '@/lib/supabase') return '\0rules-test-supabase'
        },
        load(id) {
          if (id === '\0rules-test-supabase') {
            return 'export const supabase = globalThis.__rulesTestClient'
          }
        },
      },
    ],
  })

  const calls = []
  const notices = []
  let accessible = [{ auto_id: 26 }, { auto_id: 2 }]
  let accessError = null
  globalThis.__rulesTestClient = {
    rpc(name) {
      calls.push(['rpc', name])
      return Promise.resolve({ data: accessible, error: accessError })
    },
    from(table) {
      const filters = []
      const query = {
        select() {
          return this
        },
        eq(field, value) {
          filters.push(['eq', field, value])
          return this
        },
        in(field, value) {
          filters.push(['in', field, value])
          return this
        },
        then(resolve) {
          calls.push([table, filters])
          resolve({ data: [{ auto_id: 1 }], error: null })
        },
      }
      return query
    },
  }
  try {
    const { checkLoginBusinessRules } = await server.ssrLoadModule('/src/utils/rules.js')
    const q = { notify: (notice) => notices.push(notice) }
    await checkLoginBusinessRules(q, 26, null, {}, false)
    assert.deepEqual(calls[0], ['rpc', 'accessible_auto_ids'])
    assert.ok(
      calls[1][1].some(
        (filter) =>
          filter[0] === 'in' &&
          filter[1] === 'auto_id' &&
          JSON.stringify(filter[2]) === JSON.stringify([26, 2]),
      ),
    )
    assert.equal(notices.length, 0)

    calls.length = 0
    accessible = null
    await checkLoginBusinessRules(q, 26, null, {}, false)
    assert.equal(calls.length, 1)
    assert.equal(notices.at(-1).type, 'negative')

    calls.length = 0
    accessError = new Error('RPC failed')
    await checkLoginBusinessRules(q, 26, null, {}, false)
    assert.equal(calls.length, 1)
    assert.equal(notices.at(-1).type, 'negative')
  } finally {
    delete globalThis.__rulesTestClient
    await server.close()
  }
})

test('last-occurrence reminders respect the current in-app notification preference', async () => {
  const notices = []
  const updates = []
  let allowed = false
  let onLogRead = () => {}
  globalThis.__rulesTestClient = {
    rpc: async () => ({ data: [{ auto_id: 1 }], error: null }),
    from(table) {
      return {
        select() {
          return this
        },
        in() {
          return this
        },
        eq() {
          return this
        },
        update(values) {
          updates.push(values)
          return this
        },
        then(resolve) {
          const data = {
            auto: [{ auto_id: 1, year: 1990, make: 'Chevy', model: 'Nova' }],
            mileage: [],
            schedule: [
              {
                auto_id: 1,
                service: [
                  {
                    service_id: 2,
                    name: 'Oil',
                    is_active: true,
                    last_miles: null,
                    last_date: null,
                  },
                  {
                    service_id: 3,
                    name: 'Tires',
                    is_active: true,
                    last_miles: null,
                    last_date: null,
                  },
                ],
              },
            ],
            service_log: [
              {
                service_id: 3,
                service_date: '2026-01-02',
                service_miles: 1000,
                service_order: { auto_id: 1 },
              },
            ],
          }
          if (table === 'service_log') onLogRead()
          resolve({ data: data[table], error: null })
        },
      }
    },
  }
  const server = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    plugins: [
      {
        name: 'login-reminder-test-supabase',
        resolveId(id) {
          if (id === '@/lib/supabase') return '\0login-reminder-test-supabase'
        },
        load(id) {
          if (id === '\0login-reminder-test-supabase') {
            return 'export const supabase = globalThis.__rulesTestClient'
          }
        },
      },
    ],
  })

  try {
    const { checkLoginBusinessRules } = await server.ssrLoadModule('/src/utils/rules.js')
    const q = { notify: (notice) => notices.push(notice) }
    const targets = []
    const router = { push: (target) => targets.push(target) }
    const run = () => checkLoginBusinessRules(q, 10, null, router, true, () => allowed)
    const reminders = () =>
      notices.filter((notice) => notice.message.startsWith('Update the last occurrence'))

    await run()
    assert.equal(reminders().length, 0)
    assert.ok(notices.some((notice) => notice.message.startsWith('Enter current mileage')))
    assert.deepEqual(updates, [{ last_miles: 1000, last_date: '2026-01-02' }])

    notices.length = 0
    await checkLoginBusinessRules(q, 10, null, router, true)
    assert.equal(reminders().length, 0)

    notices.length = 0
    allowed = true
    await run()
    assert.equal(reminders().length, 1)
    assert.equal(reminders()[0].message, 'Update the last occurrence for Oil on 1990 Chevy Nova.')
    reminders()[0].actions[0].handler()
    assert.deepEqual(targets, [{ path: '/schedule', query: { autoId: '1' } }])

    notices.length = 0
    onLogRead = () => {
      allowed = false
    }
    await run()
    assert.equal(reminders().length, 0)
    assert.equal(updates.length, 4)
  } finally {
    delete globalThis.__rulesTestClient
    await server.close()
  }
})
