const assert = require('node:assert/strict');
const test = require('node:test');

const { buildBrowserProcessEnv } = require('../scripts/lib/safe-process-env');

test('buildBrowserProcessEnv excludes credentials from Playwright launch options', () => {
  const result = buildBrowserProcessEnv(
    {
      PATH: '/bin',
      TELEGRAM_BOT_TOKEN: 'secret-token',
      LOGIN_PASSWORD: 'secret-password',
      CF_ACCESS_CLIENT_SECRET: 'secret-client',
      PUBLIC_SETTING: 'visible',
    },
    { HOME: '/tmp/qa-home' }
  );

  assert.deepEqual(result, {
    PATH: '/bin',
    PUBLIC_SETTING: 'visible',
    HOME: '/tmp/qa-home',
  });
});
