import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hasMileageValue, isValidStartingMileage } from './autoMileage.js'

test('new autos require valid starting and latest mileage, including zero', () => {
  for (const value of [null, undefined, '', '  ', -1, 'not a number', Infinity]) {
    assert.equal(isValidStartingMileage(value), false)
  }
  for (const value of [0, '0', 12345, '12345']) {
    assert.equal(isValidStartingMileage(value), true)
  }
  assert.equal(hasMileageValue(null), false)
  assert.equal(hasMileageValue(''), false)
  assert.equal(hasMileageValue(0), true)
})
