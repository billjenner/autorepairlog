import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

test('service type survive creation, editing, reloading, and copying a schedule', async () => {
  const records = []
  let nextId = 1
  globalThis.__serviceActionTestClient = {
    from() {
      let operation = 'read'
      let fields = '*'
      let payload
      const filters = []
      const query = {
        select(value = '*') {
          fields = value
          return this
        },
        eq(field, value) {
          filters.push([field, value])
          return this
        },
        order() {
          return this
        },
        insert(value) {
          operation = 'insert'
          payload = value
          return this
        },
        update(value) {
          operation = 'update'
          payload = value
          return this
        },
        result() {
          if (operation === 'insert') {
            const inserted = (Array.isArray(payload) ? payload : [payload]).map((item) => ({
              ...item,
              service_id: nextId++,
              is_active: true,
            }))
            records.push(...inserted)
            return { data: inserted, error: null }
          }
          const matches = records.filter((row) =>
            filters.every(([field, value]) => row[field] === value),
          )
          if (operation === 'update') {
            matches.forEach((row) => Object.assign(row, payload))
          }
          const data =
            fields === '*'
              ? matches
              : matches.map((row) =>
                  Object.fromEntries(fields.split(', ').map((field) => [field, row[field]])),
                )
          return { data, error: null }
        },
        async single() {
          const result = this.result()
          return { ...result, data: result.data[0] }
        },
        then(resolve) {
          resolve(this.result())
        },
      }
      return query
    },
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [
      {
        name: 'service-type-test-client',
        enforce: 'pre',
        resolveId(id) {
          if (id.replaceAll('\\', '/').endsWith('/lib/supabase')) {
            return '\0service-type-test-client'
          }
        },
        load(id) {
          if (id === '\0service-type-test-client') {
            return 'export const supabase = globalThis.__serviceActionTestClient'
          }
        },
      },
    ],
  })
  try {
    const [{ useServiceStore }, { useScheduleStore }] = await Promise.all([
      server.ssrLoadModule('/src/stores/service.js'),
      server.ssrLoadModule('/src/stores/schedule.js'),
    ])
    setActivePinia(createPinia())
    const services = useServiceStore()
    const schedules = useScheduleStore()
    for (const action of ['I', 'R', 'S', null]) {
      const saved = await services.createService({
        schedule_id: 1,
        name: 'Maintenance',
        interval_months: 12,
        service_type: action,
        is_deferred: action === 'R',
      })
      assert.equal(saved.service_type, action)
      assert.equal(saved.is_deferred, action === 'R')
    }

    const updated = await services.updateService(1, {
      ...records[0],
      service_type: 'S',
      is_deferred: true,
    })
    assert.equal(updated.service_type, 'S')
    assert.equal(updated.is_deferred, true)
    assert.deepEqual(
      (await services.loadServices()).map((service) => service.service_type),
      ['S', 'R', 'S', null],
    )
    assert.equal(await schedules.copyServices(1, 2), true)
    assert.deepEqual(
      records.filter((row) => row.schedule_id === 2).map((row) => row.service_type),
      ['S', 'R', 'S', null],
    )
    assert.deepEqual(
      records.filter((row) => row.schedule_id === 2).map((row) => row.is_deferred),
      [true, true, false, false],
    )
  } finally {
    await server.close()
    delete globalThis.__serviceActionTestClient
  }
})
