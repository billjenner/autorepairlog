import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  serviceOrderNoteRows,
  uncategorizedServiceLogRows,
  uncategorizedServiceOrders,
} from './uncategorizedServiceOrders.js'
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

test('service order note searches return order-level rows', () => {
  const orders = [
    {
      service_order_id: 26,
      service_date: '2025-09-11',
      mileage_at_service: 238500,
      total_cost: 0,
      notes: '<p>Test4546</p>',
    },
    { service_order_id: 27, notes: 'Other note' },
  ]

  assert.deepEqual(serviceOrderNoteRows(orders, 'test4546'), [
    {
      key: 'service-order-note-26',
      name: 'Service order #26',
      service_order_id: 26,
      service_date: '2025-09-11',
      service_miles: 238500,
      total_cost: 0,
      notes: '<p>Test4546</p>',
    },
  ])
  assert.deepEqual(serviceOrderNoteRows(orders, '   '), [])
})

test('custom and unknown service logs appear as uncategorized rows', () => {
  const logs = [
    {
      service_log_id: 22,
      service_id: 0,
      name: 'Spark Plugs Wire Set',
      service_date: '2024-10-26',
      service_miles: 233175,
      total_cost: 71.21,
    },
    {
      service_log_id: 23,
      service_id: 99,
      name: 'Stale service',
      service_date: '2024-10-27',
      service_miles: 233200,
      total_cost: 20,
    },
    {
      service_log_id: 24,
      service_id: 5,
      name: 'Categorized service',
      total_cost: 10,
    },
  ]

  const rows = uncategorizedServiceLogRows(logs, [5])
  assert.deepEqual(
    rows.map((row) => [row.name, row.total_cost]),
    [
      ['Spark Plugs Wire Set', 71.21],
      ['Stale service', 20],
    ],
  )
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
