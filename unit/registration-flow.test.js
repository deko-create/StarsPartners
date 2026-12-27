const test = require('node:test');
const assert = require('node:assert/strict');
const {
  registrationType,
  verifyBrandSession,
  finalSignupStatus,
} = require('../tests/helpers/registration-flow');
const { registerPlayerViaApi } = require('../tests/helpers/signup-api-fallback');
const { evaluateLoginOutcome } = require('../scripts/lib/auth-run-evidence');

for (const [brand, host] of Object.entries({
  'gt.bet': 'login.gt.band',
  'likes.bet': 'login.likes.best',
  'booms.bet': 'login.booms.now',
  'starzino.com': 'login.starzino.pro',
})) {
  test(brand + ' supports only its own HTTPS registration provider', async () => {
    const baseUrl = 'https://' + brand;
    assert.equal(registrationType('https://' + host + '/register/?return_url=x', baseUrl), 'SSO');
    for (const url of [
      'http://' + host + '/register',
      'https://' + host + '.example/register',
      'https://' + host + '/login',
      'https://' + host + ':1234/register',
    ])
      assert.throws(() => registrationType(url, baseUrl));
    assert.equal(
      (
        await registerPlayerViaApi({
          baseUrl,
          page: null,
          request: null,
          data: null,
          options: null,
        })
      ).body.errorCode,
      'SSO_UI_REQUIRED'
    );
  });
}
test('native modal and wrong-brand redirect are distinct', () => {
  assert.equal(registrationType('https://nix.bet/#signup', 'https://nix.bet'), 'Native');
  assert.throws(() => registrationType('https://login.likes.best/register', 'https://gt.bet'));
});
test('field validations are not terminal responses', () => {
  assert.equal(finalSignupStatus([{ status: 204 }, { status: 204 }]), undefined);
  assert.equal(finalSignupStatus([{ status: 204 }, { status: 422 }, { status: 204 }]), 422);
  assert.equal(finalSignupStatus([{ status: 204 }, { status: 200 }]), 200);
});
test('SSO must return to the brand with the expected profile', async () => {
  const base = 'https://gt.bet';
  const email = 'player@example.test';
  const probe = async (url, status, actual) =>
    verifyBrandSession(
      {
        url: () => url,
        request: {
          get: async () => ({
            status: () => status,
            json: async () => ({ data: { email: actual } }),
          }),
        },
      },
      base,
      email,
      0
    );
  assert.equal((await probe('https://login.gt.band/register', 200, email)).ok, false);
  assert.equal((await probe(base, 401, email)).ok, false);
  assert.equal((await probe(base, 200, 'other@example.test')).ok, false);
  assert.equal((await probe(base, 200, null)).ok, false);
  assert.equal((await probe(base, 200, email.toUpperCase())).ok, true);
});
test('verified SSO login requires persisted state', () => {
  for (const savedAuthStates of [[], ['verified.json']])
    assert.equal(
      evaluateLoginOutcome({ status: 'passed-external-sso', savedAuthStates }, { required: true })
        .healthy,
      !!savedAuthStates.length
    );
});
