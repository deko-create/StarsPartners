const { parsePhoneNumberFromString, getCountries } = require('libphonenumber-js/max');
const { z } = require('zod');

const input = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d ().-]{5,30}$/),
  country: z.string().trim().min(2),
});
const names = new Intl.DisplayNames(['en'], { type: 'region' });
function resolveSsoPhone(data) {
  const parsed = input.safeParse(data);
  if (!parsed.success) throw new Error('SSO test data: missing or malformed phone/country.');
  const { phone, country } = parsed.data;
  const region = getCountries().find(
    (code) =>
      code === country.toUpperCase() || names.of(code).toLowerCase() === country.toLowerCase()
  );
  if (!region) throw new Error('SSO test data: use an ISO country code or English country name.');
  const number = parsePhoneNumberFromString(phone, { defaultCountry: region, extract: false });
  if (!number?.isValid() || number.country !== region)
    throw new Error('SSO test data: invalid phone or country mismatch for ' + region);
  return {
    prefix: '+' + number.countryCallingCode,
    national: number.nationalNumber,
    full: number.number,
  };
}
module.exports = { resolveSsoPhone };
