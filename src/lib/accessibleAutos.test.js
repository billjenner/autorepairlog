import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fetchAutoAccessLevels } from './accessibleAutos.js'

test('access lookup includes all requested autos and rejects a failed batch', async () => {
  const ids = Array.from({ length: 501 }, (_, index) => index + 1)
  let failSecondBatch = false
  const batches = []
  const client = {
    from(table) {
      assert.equal(table, 'profile_auto')
      return {
        select() {
          return this
        },
        eq(field, id) {
          assert.equal(field, 'profile_id')
          assert.equal(id, 10)
          return this
        },
        async in(field, batch) {
          assert.equal(field, 'auto_id')
          batches.push(batch)
          return {
            data: batch.map((auto_id) => ({ auto_id, access_level: 'viewer' })),
            error: failSecondBatch && batch.includes(501) ? new Error('lookup failed') : null,
          }
        },
      }
    },
  }
  const levels = await fetchAutoAccessLevels(client, 10, ids)
  assert.deepEqual(
    batches.map((batch) => batch.length),
    [500, 1],
  )
  assert.equal(levels.size, 501)
  assert.equal(levels.get('501'), 'viewer')

  failSecondBatch = true
  await assert.rejects(fetchAutoAccessLevels(client, 10, ids), /lookup failed/)
})
