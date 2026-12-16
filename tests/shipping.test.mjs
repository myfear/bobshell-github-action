import test from 'node:test'
import assert from 'node:assert/strict'
import { shippingCents } from '../src/shipping.js'

test('free shipping begins at exactly $50', () => {
  assert.equal(shippingCents(4999), 499)
  assert.equal(shippingCents(5000), 0)
  assert.equal(shippingCents(5001), 0)
})
