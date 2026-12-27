import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'
import { buildServiceLogEntry } from '../utils/serviceOrderEntries.js'

test('service log writes preserve, change, and clear the optional service type', async () => {
  const writes = []
  globalThis.__serviceLogTypeTestClient = {
    from() {
      return {
        insert(payload) {
          writes.push(payload)
          return this
        },
        update(payload) {
          writes.push(payload)
          return this
        },
        eq() {
          return this
        },
        select() {
          return this
        },
        then(resolve) {
          resolve({ data: null, error: null })
        },
        async single() {
          return { data: { service_log_id: 1, ...writes.at(-1) }, error: null }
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
        name: 'service-log-type-test-client',
        enforce: 'pre',
        resolveId(id) {
          if (id.replaceAll('\\', '/').endsWith('/lib/supabase')) {
            return '\0service-log-type-test-client'
          }
        },
        load(id) {
          if (id === '\0service-log-type-test-client') {
            return 'export const supabase = globalThis.__serviceLogTypeTestClient'
          }
        },
      },
    ],
  })
  try {
    const { useServiceLogStore } = await server.ssrLoadModule('/src/stores/serviceLog.js')
    setActivePinia(createPinia())
    const store = useServiceLogStore()
    await store.createServiceLog(
      buildServiceLogEntry(
        { service_order_id: 1 },
        {},
        { service_id: 2, name: 'Oil' },
        { service_type: 'R' },
      ),
    )
    assert.equal(writes.at(-1).service_type, 'R')
    assert.equal(Object.hasOwn(writes.at(-1), 'type'), false)
    await store.updateServiceLog(1, { service_order_id: 1, name: 'Oil', service_type: 'I' })
    assert.equal(writes.at(-1).service_type, 'I')
    await store.updateServiceLog(1, { service_order_id: 1, name: 'Oil', service_type: 'S' })
    assert.equal(writes.at(-1).service_type, 'S')
    await store.updateServiceLog(1, { service_order_id: 1, name: 'Oil', service_type: '' })
    assert.equal(writes.at(-1).service_type, null)
    await store.updateServiceLog(1, { service_order_id: 1, name: 'Oil' })
    assert.equal(Object.hasOwn(writes.at(-1), 'service_type'), false)

    await store.createServiceLog({
      service_order_id: 1,
      service_id: 0,
      name: 'Custom repair',
      service_miles: 41411,
    })
    assert.equal(Object.hasOwn(writes.at(-1), 'service_id'), false)

    await store.updateServiceLog(1, {
      service_order_id: 1,
      service_id: null,
      name: 'Custom repair',
      service_miles: 41411,
    })
    assert.equal(Object.hasOwn(writes.at(-1), 'service_id'), false)

    await store.syncServiceLogsWithOrder({
      service_order_id: 1,
      service_date: '2026-06-26',
      mileage_at_service: 41410,
    })
    assert.deepEqual(writes.at(-1), {
      service_miles: 41410,
      service_date: '2026-06-26',
    })
  } finally {
    await server.close()
    delete globalThis.__serviceLogTypeTestClient
  }
})
