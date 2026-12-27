const { setTimeout: delay } = require('node:timers/promises');
const providers = new Map([
  ['booms.bet', 'login.booms.now'],
  ['likes.bet', 'login.likes.best'],
  ['gt.bet', 'login.gt.band'],
  ['starzino.com', 'login.starzino.pro'],
]);

function providerFor(base = process.env.BASE_URL || 'https://gt.bet/') {
  return providers.get(new URL(base).hostname.replace(/^www\./, '')) || '';
}

function isProvider(value, base) {
  try {
    const u = new URL(value);
    return (
      Boolean(providerFor(base)) &&
      u.origin === 'https://' + providerFor(base) &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}

function onBrand(value, base = process.env.BASE_URL || 'https://gt.bet/') {
  try {
    const u = new URL(value),
      b = new URL(base);
    return (
      u.origin === b.origin ||
      (u.protocol === b.protocol && u.host.replace(/^www\./, '') === b.host.replace(/^www\./, ''))
    );
  } catch {
    return false;
  }
}

function isSignup(value, base) {
  return isProvider(value, base) && /^\/register\/?$/i.test(new URL(value).pathname);
}

function registrationType(value, base) {
  if (isSignup(value, base)) return 'SSO';
  if (onBrand(value, base)) return 'Native';
  throw new Error('Untrusted registration destination; credentials were not submitted.');
}

function finalSignupStatus(responses) {
  return responses.filter((r) => r.status !== 204).at(-1)?.status;
}

async function verifyBrandSession(page, base, email, timeout = 30000) {
  const deadline = Date.now() + timeout;
  let reason = 'SSO did not return to the brand.';
  do {
    if (onBrand(page.url(), base)) {
      reason = 'Authorized session could not be verified against the player profile.';
      const response = await page.request
        .get(new URL('/api/user/profile', base).href, {
          timeout: Math.min(5000, Math.max(1, deadline - Date.now())),
          maxRedirects: 0,
          failOnStatusCode: false,
        })
        .catch(() => null);
      if (response?.status() === 200) {
        const payload = await response.json().catch(() => null);
        const profile = payload?.data ?? payload;
        const actual = String(profile?.email || profile?.login || profile?.username || '')
          .trim()
          .toLowerCase();
        if (actual && actual.includes('@')) {
          if (actual !== String(email).trim().toLowerCase())
            return { ok: false, reason: 'Authorized session belongs to a different player.' };
          if (onBrand(page.url(), base)) return { ok: true, reason: '' };
        }
      }
    }
    if (Date.now() >= deadline) break;
    await delay(Math.min(600, deadline - Date.now()));
  } while (Date.now() < deadline);
  return { ok: false, reason };
}

module.exports = {
  finalSignupStatus,
  providerFor,
  isProvider,
  onBrand,
  isSignup,
  registrationType,
  verifyBrandSession,
};
