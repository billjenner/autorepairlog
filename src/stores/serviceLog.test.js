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
    assert.equal(writes.at(-1).service_action, 'R')
    assert.equal(Object.hasOwn(writes.at(-1), 'type'), false)
    await store.updateServiceLog(1, { service_order_id: 1, name: 'Oil', service_action: 'I' })
    assert.equal(writes.at(-1).service_action, 'I')
    await store.updateServiceLog(1, { service_order_id: 1, name: 'Oil', service_action: 'S' })
    assert.equal(writes.at(-1).service_action, 'S')
    await store.updateServiceLog(1, { service_order_id: 1, name: 'Oil', service_action: '' })
    assert.equal(writes.at(-1).service_action, null)
    await store.updateServiceLog(1, { service_order_id: 1, name: 'Oil' })
    assert.equal(Object.hasOwn(writes.at(-1), 'service_action'), false)
  } finally {
    await server.close()
    delete globalThis.__serviceLogTypeTestClient
  }
})
