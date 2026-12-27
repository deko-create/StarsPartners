const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { resolveSsoPhone } = require('../tests/helpers/sso-phone');
test('SSO respects the original code and national digits', () => {
  const expected = { prefix: '+1', national: '2025550123', full: '+12025550123' };
  for (const phone of ['+1 202 555 0123', '2025550123']) {
    assert.deepEqual(resolveSsoPhone({ phone, country: 'US' }), expected);
  }
  assert.throws(() => resolveSsoPhone({ phone: expected.full, country: 'Spain' }), /mismatch/);
});
test('SSO rejects invalid French test data without exposing it', () => {
  assert.throws(
    () => resolveSsoPhone({ phone: '+33639981274', country: 'FR' }),
    /^Error: SSO test data: invalid phone or country mismatch for FR$/
  );
});
test('SSO never pads or silently replaces incomplete numbers', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 99999 }), (n) => {
      assert.throws(() => resolveSsoPhone({ phone: String(n), country: 'ES' }), /SSO test data/);
    })
  );
});
