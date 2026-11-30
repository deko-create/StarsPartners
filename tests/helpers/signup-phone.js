function adaptPhoneToActiveMask(phone, maskState = {}) {
  const configured = String(phone || '');
  const digits = configured.replace(/\D+/g, '');
  const flagCode = String(maskState.flagCode || '').toLowerCase();
  const prefix = String(maskState.prefix || '');
  const finnishMask = flagCode === 'fi' || prefix === '+358';

  if (!finnishMask || !digits) return configured;

  // The widget renders +358 itself, but accepts a complete E.164 value through
  // programmatic fill. Keep the Finnish national part at nine digits: feeding
  // a domestic leading zero produces +358-05... (one digit too long).
  if (/^0\d{8,10}$/.test(digits)) return `+358${digits.slice(1)}`;
  if (digits.startsWith('358')) {
    return `+${digits}`;
  }

  return `+35850${digits.slice(-7).padStart(7, '0')}`;
}

module.exports = { adaptPhoneToActiveMask };
