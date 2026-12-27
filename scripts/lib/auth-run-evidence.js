const AUTHENTICATED_LOGIN_STATUSES = new Set([
  'passed',
  'passed-external-sso',
  'passed-preauthorized',
  'token-fallback-preferred',
  'blocked-token-fallback',
]);

function evaluateLoginOutcome(outcome, options = {}) {
  const required = options.required === true;
  if (!required) {
    return { required: false, present: Boolean(outcome), healthy: true, status: '', reason: '' };
  }

  if (!outcome || typeof outcome !== 'object') {
    return {
      required: true,
      present: false,
      healthy: false,
      status: 'missing',
      reason: 'Current-run login evidence is missing.',
    };
  }

  const status = String(outcome.status || '')
    .trim()
    .toLowerCase();
  const savedAuthStates = Array.isArray(outcome.savedAuthStates)
    ? outcome.savedAuthStates.filter(Boolean)
    : [];
  const healthy = AUTHENTICATED_LOGIN_STATUSES.has(status) && savedAuthStates.length > 0;
  return {
    required: true,
    present: true,
    healthy,
    status: status || 'unknown',
    savedAuthStates: savedAuthStates.length,
    reason: healthy
      ? ''
      : String(outcome.reason || '').trim() ||
        'Current-run login did not persist a verified authorized state.',
  };
}

module.exports = { AUTHENTICATED_LOGIN_STATUSES, evaluateLoginOutcome };
