import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

test('denied deletes do not report success or remove visible records', async () => {
  const query = {
    delete() {
      return this
    },
    update() {
      return this
    },
    eq() {
      return this
    },
    select() {
      return this
    },
    maybeSingle: async () => ({ data: null, error: null }),
  }
  globalThis.__roleAccessTestClient = { from: () => query }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [
      {
        name: 'role-access-test-client',
        enforce: 'pre',
        resolveId(id) {
          if (id.replaceAll('\\', '/').endsWith('/lib/supabase')) return '\0role-access-test-client'
        },
        load(id) {
          if (id === '\0role-access-test-client') {
            return 'export const supabase = globalThis.__roleAccessTestClient'
          }
        },
      },
    ],
  })
  try {
    const [
      { useFuelLogStore },
      { useMileageStore },
      { useServiceStore },
      { useScheduleStore },
      { useServiceLogStore },
      { useServiceOrderStore },
    ] = await Promise.all([
      server.ssrLoadModule('/src/stores/fuelLog.js'),
      server.ssrLoadModule('/src/stores/mileage.js'),
      server.ssrLoadModule('/src/stores/service.js'),
      server.ssrLoadModule('/src/stores/schedule.js'),
      server.ssrLoadModule('/src/stores/serviceLog.js'),
      server.ssrLoadModule('/src/stores/serviceOrder.js'),
    ])
    setActivePinia(createPinia())
    const cases = [
      [useFuelLogStore(), 'deleteFuelLog', 'fuelLogs', 'fuel_log_id'],
      [useMileageStore(), 'deleteMileage', 'mileage', 'mileage_id'],
      [useServiceStore(), 'deleteService', 'services', 'service_id'],
      [useScheduleStore(), 'deleteSchedule', 'schedules', 'schedule_id'],
      [useServiceLogStore(), 'deleteServiceLog', 'serviceLogs', 'service_log_id'],
      [useServiceOrderStore(), 'deleteServiceOrder', 'serviceOrders', 'service_order_id'],
    ]
    for (const [store, action, field, id] of cases) {
      store[field] = [{ [id]: 1 }]
      assert.equal(await store[action](1), false, action)
      assert.match(store.error, /could not be deleted/)
      assert.equal(store[field].length, 1)
    }
  } finally {
    await server.close()
    delete globalThis.__roleAccessTestClient
  }
})
