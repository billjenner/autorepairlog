import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sortManagedAutos } from './manageAutos.js'

test('managed autos sort by template, active status, and make and model', () => {
  const autos = [
    { auto_id: 1, isTemplate: false, is_active: true, make: 'Acme', model: 'A' },
    { auto_id: 2, isTemplate: true, is_active: false, make: 'Acme', model: 'A' },
    { auto_id: 3, isTemplate: true, is_active: true, make: 'Zoom', model: 'B' },
    { auto_id: 4, isTemplate: true, is_active: true, make: 'acme', model: 'B' },
    { auto_id: 5, isTemplate: true, is_active: true, make: 'Acme', model: 'A' },
    { auto_id: 6, isTemplate: false, is_active: false, make: 'Acme', model: 'A' },
  ]
  assert.deepEqual(
    sortManagedAutos(autos).map((auto) => auto.auto_id),
    [5, 4, 3, 2, 1, 6],
  )
  assert.equal(autos[0].auto_id, 1)
})
