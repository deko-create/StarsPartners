const assert = require('node:assert/strict');
const test = require('node:test');

const { adaptPhoneToActiveMask } = require('../tests/helpers/signup-phone');

test('Casho Finnish mask receives a unique E.164 mobile number', () => {
  assert.equal(
    adaptPhoneToActiveMask('+34612345678', { flagCode: 'fi', prefix: '+358' }),
    '+358502345678'
  );
});

test('Finnish E.164 phone remains normalized for the widget', () => {
  assert.equal(
    adaptPhoneToActiveMask('+358501234567', { flagCode: 'fi', prefix: '+358' }),
    '+358501234567'
  );
});

test('Finnish domestic phone is normalized without duplicating the trunk prefix', () => {
  assert.equal(
    adaptPhoneToActiveMask('0501234567', { flagCode: 'fi', prefix: '+358' }),
    '+358501234567'
  );
});

test('non-Finnish masks keep the configured phone unchanged', () => {
  assert.equal(
    adaptPhoneToActiveMask('+34612345678', { flagCode: 'es', prefix: '+34' }),
    '+34612345678'
  );
});
