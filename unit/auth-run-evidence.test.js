const assert = require('node:assert/strict');
const test = require('node:test');

const { evaluateLoginOutcome } = require('../scripts/lib/auth-run-evidence');

test('required current-run login evidence must include a verified persisted auth state', () => {
  assert.equal(evaluateLoginOutcome(null, { required: true }).healthy, false);
  assert.equal(
    evaluateLoginOutcome({ status: 'started', savedAuthStates: [] }, { required: true }).healthy,
    false
  );
  assert.equal(
    evaluateLoginOutcome(
      { status: 'passed', savedAuthStates: ['/tmp/registration-auth-state.json'] },
      { required: true }
    ).healthy,
    true
  );
});

test('login evidence is optional for guest-only health checks', () => {
  assert.equal(evaluateLoginOutcome(null, { required: false }).healthy, true);
});
