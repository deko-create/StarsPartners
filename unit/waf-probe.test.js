const test = require('node:test');
const assert = require('node:assert/strict');

const { isCriticalWafUrl } = require('../tests/helpers/gt-utils');

test('WAF probe accepts first-party application APIs', () => {
  const previous = process.env.BASE_URL;
  process.env.BASE_URL = 'https://likes.bet/';
  try {
    assert.equal(isCriticalWafUrl('https://likes.bet/api/user/profile'), true);
    assert.equal(isCriticalWafUrl('https://likes.bet/_nuxt/app.js'), true);
  } finally {
    if (previous === undefined) delete process.env.BASE_URL;
    else process.env.BASE_URL = previous;
  }
});

test('WAF probe ignores third-party chat APIs', () => {
  const previous = process.env.BASE_URL;
  process.env.BASE_URL = 'https://likes.bet/';
  try {
    assert.equal(
      isCriticalWafUrl('https://realtime.cloud.gist.build/api/v3/sse?channel=intercom'),
      false
    );
    assert.equal(isCriticalWafUrl('https://analytics.example/api/events'), false);
  } finally {
    if (previous === undefined) delete process.env.BASE_URL;
    else process.env.BASE_URL = previous;
  }
});

test('WAF probe keeps the supported external Booms auth provider critical', () => {
  const previous = process.env.BASE_URL;
  process.env.BASE_URL = 'https://booms.bet/';
  try {
    assert.equal(isCriticalWafUrl('https://login.booms.now/api/register'), true);
  } finally {
    if (previous === undefined) delete process.env.BASE_URL;
    else process.env.BASE_URL = previous;
  }
});
