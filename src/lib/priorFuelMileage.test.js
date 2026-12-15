import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fetchPriorFuelMileage, PriorMileageEstimateError } from './priorFuelMileage.js'

function mockClient(rows, failure = null) {
  const calls = []
  return {
    calls,
    from(table) {
      calls.push(['from', table])
      return {
        select(columns) {
          calls.push(['select', columns])
          return this
        },
        eq(column, value) {
          calls.push(['eq', column, value])
          return this
        },
        lte(column, value) {
          calls.push(['lte', column, value])
          return this
        },
        order(column, options) {
          calls.push(['order', column, options])
          return this
        },
        limit(count) {
          calls.push(['limit', count])
          return Promise.resolve({ data: rows.slice(0, count), error: failure })
        },
      }
    },
  }
}

test('uses the immediately preceding mileage', async () => {
  const client = mockClient([{ mileage: 0 }])
  assert.equal(await fetchPriorFuelMileage(client, 12, '2026-03-01'), 0)
  assert.deepEqual(client.calls, [
    ['from', 'fuel_log'],
    ['select', 'mileage'],
    ['eq', 'auto_id', 12],
    ['lte', 'date', '2026-03-01'],
    ['order', 'date', { ascending: false }],
    ['order', 'fuel_log_id', { ascending: false }],
    ['limit', 1],
  ])
})

test('returns null instead of estimating when the previous record has no mileage', async () => {
  assert.equal(await fetchPriorFuelMileage(mockClient([]), 1, '2026-03-01'), null)
  for (const mileage of [null, undefined, '']) {
    const rows = [{ mileage }, { mileage: 100 }]
    assert.equal(await fetchPriorFuelMileage(mockClient(rows), 1, '2026-03-01'), null)
  }
})

test('reports invalid previous mileage', async () => {
  await assert.rejects(
    fetchPriorFuelMileage(mockClient([{ mileage: -1 }]), 1, '2026-03-01'),
    PriorMileageEstimateError,
  )
})

test('surfaces configuration and query failures', async () => {
  await assert.rejects(fetchPriorFuelMileage(null, 1, '2026-03-01'), /not configured/)
  await assert.rejects(fetchPriorFuelMileage(mockClient([]), 1, null), /auto and date/)
  await assert.rejects(
    fetchPriorFuelMileage(mockClient([], new Error('network error')), 1, '2026-03-01'),
    /network error/,
  )
})
