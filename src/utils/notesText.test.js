import { test } from 'node:test'
import assert from 'node:assert/strict'
import { notesText } from './notesText.js'

test('notes are reduced to searchable plain text', () => {
  assert.equal(
    notesText('<p>Sp<b>ark</b>&nbsp;plugs</p><div>NGK &amp; wires<br>gap &lt; 1mm</div>'),
    'Spark plugs NGK & wires gap < 1mm',
  )
  assert.equal(notesText(null), '')
})
