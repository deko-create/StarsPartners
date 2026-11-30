const SENSITIVE_ENV_KEY_RE =
  /(?:^|_)(?:PASSWORD|PASS|PASSPHRASE|SECRET|TOKEN|AUTH|AUTHORIZATION|COOKIE|API_KEY|CLIENT_SECRET|PRIVATE_KEY)(?:$|_)/i;

function buildBrowserProcessEnv(env = process.env, overrides = {}) {
  const safe = {};
  for (const [key, value] of Object.entries(env || {})) {
    if (SENSITIVE_ENV_KEY_RE.test(String(key))) continue;
    safe[key] = value;
  }
  return { ...safe, ...overrides };
}

module.exports = { buildBrowserProcessEnv, SENSITIVE_ENV_KEY_RE };
