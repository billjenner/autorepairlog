import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

test('service history is scoped by vehicle and name and fetches every page', async () => {
  const calls = []
  let failure = null
  globalThis.__serviceHistoryClient = {
    from(table) {
      calls.push(['from', table])
      return {
        select(value) {
          calls.push(['select', value])
          return this
        },
        eq(...args) {
          calls.push(['eq', ...args])
          return this
        },
        in(...args) {
          calls.push(['in', ...args])
          return this
        },
        order(...args) {
          calls.push(['order', ...args])
          return this
        },
        async range(start, end) {
          calls.push(['range', start, end])
          if (failure) return { error: failure }
          return {
            data:
              start === 0
                ? Array.from({ length: 1000 }, (_, i) => ({ service_log_id: i }))
                : [{ service_log_id: 1000 }],
          }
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
        name: 'service-history-client',
        enforce: 'pre',
        resolveId(id) {
          if (id === '@/lib/supabase') return '\0history-client'
        },
        load(id) {
          if (id === '\0history-client')
            return 'export const supabase = globalThis.__serviceHistoryClient'
        },
      },
    ],
  })
  try {
    const { fetchServiceHistory } = await server.ssrLoadModule('/src/utils/serviceHistory.js')
    const rows = await fetchServiceHistory(42, ['Oil', 'Oil', 'Tires'])
    assert.equal(rows.length, 1001)
    assert.ok(
      calls.some(
        (call) => JSON.stringify(call) === JSON.stringify(['eq', 'service_order.auto_id', 42]),
      ),
    )
    assert.ok(
      calls.some(
        (call) => JSON.stringify(call) === JSON.stringify(['eq', 'service_order.is_active', true]),
      ),
    )
    assert.ok(
      calls.some(
        (call) => JSON.stringify(call) === JSON.stringify(['in', 'name', ['Oil', 'Tires']]),
      ),
    )
    assert.deepEqual(
      calls.filter(([method]) => method === 'range'),
      [
        ['range', 0, 999],
        ['range', 1000, 1999],
      ],
    )
    failure = new Error('Load failed')
    await assert.rejects(fetchServiceHistory(42, ['Oil']), /Load failed/)
    const count = calls.length
    assert.deepEqual(await fetchServiceHistory(42, []), [])
    assert.equal(calls.length, count)
  } finally {
    delete globalThis.__serviceHistoryClient
    await server.close()
  }
})
