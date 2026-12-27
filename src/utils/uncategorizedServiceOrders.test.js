import { test } from 'node:test'
import assert from 'node:assert/strict'
import { uncategorizedServiceOrders } from './uncategorizedServiceOrders.js'
import { fetchAllPages } from './fetchAllPages.js'

test('uncategorized rows reconcile each order against all its service logs in cents', () => {
  const orders = [
    {
      service_order_id: 1,
      total_cost: '100.00',
      service_date: '2026-01-01',
      mileage_at_service: 123,
      invoiceUrl: 'invoice',
    },
    { service_order_id: 2, total_cost: '50.00' },
    { service_order_id: 3, total_cost: '0.30' },
    { service_order_id: 4, total_cost: '10.00' },
    { service_order_id: 5, total_cost: null },
    { service_order_id: 6, total_cost: 0 },
  ]
  const logs = [
    { service_order: { service_order_id: 1 }, total_cost: '25.50' },
    { service_order: { service_order_id: 1 }, total_cost: '24.25' },
    { service_order: { service_order_id: 3 }, total_cost: '0.10' },
    { service_order: { service_order_id: 3 }, total_cost: '0.20' },
    { service_order: { service_order_id: 4 }, total_cost: '12.00' },
  ]

  const rows = uncategorizedServiceOrders(orders, logs)
  assert.deepEqual(
    rows.map((row) => [row.name, row.total_cost]),
    [
      ['Uncategorized (Order #1)', 50.25],
      ['Uncategorized (Order #2)', 50],
      ['Uncategorized (Order #4)', -2],
    ],
  )
  assert.equal(rows[0].service_date, '2026-01-01')
  assert.equal(rows[0].service_miles, 123)
  assert.equal(rows[0].invoiceUrl, 'invoice')
  assert.equal(rows[0].parts, null)
  assert.equal(rows[0].labor, null)
})

test('pagination includes later rows and propagates errors', async () => {
  const rows = Array.from({ length: 1001 }, (_, id) => ({ id }))
  const ranges = []
  let failure = false
  const query = () => ({
    order(field, options) {
      assert.equal(field, 'id')
      assert.equal(options.ascending, true)
      return this
    },
    range(start, end) {
      ranges.push([start, end])
      return Promise.resolve({
        data: rows.slice(start, end + 1),
        error: failure && start === 1000 ? new Error('Page failed') : null,
      })
    },
  })
  assert.deepEqual(await fetchAllPages(query, 'id'), rows)
  assert.deepEqual(ranges, [[0, 999], [1000, 1999]])
  failure = true
  await assert.rejects(fetchAllPages(query, 'id'), /Page failed/)
})
