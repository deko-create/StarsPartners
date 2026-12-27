const { test, expect } = require('@playwright/test');
const { SignupRegistrationPage } = require('../tests/page-objects/signup-registration-page');

for (const width of [390, 1440]) {
  test('SSO country selector and formatted number at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.setContent(`<form>
      <button type="button" id="dial" onclick="document.querySelector('span').hidden=false">+34</button>
      <span hidden onclick="document.querySelector('#dial').textContent='+1';this.hidden=true">+1</span>
      <input type="tel" onblur="this.nextElementSibling.value=document.querySelector('#dial').textContent+this.value">
      <input type="hidden" name="phone">
    </form>`);
    const signup = new SignupRegistrationPage(page, page.locator('form'));
    await signup.fillSignupPhone({ country: 'US', phone: '+12025550123' }, true);
    await expect(page.locator('input[type=tel]')).toHaveValue('2025550123');
    await expect(page.locator('input[name=phone]')).toHaveValue('+12025550123');
  });
}
test('SSO detects client rejection even if hidden value is correct', async ({ page }) => {
  await page.setContent(
    `<form><input type="tel" onblur="this.setAttribute('aria-invalid','true')"><input type="hidden" name="phone" value="+12025550123"></form>`
  );
  const signup = new SignupRegistrationPage(page, page.locator('form'));
  await expect(
    signup.fillSignupPhone({ country: 'US', phone: '+12025550123' }, true)
  ).rejects.toThrow(/SSO client validation/);
});
test('SSO refuses a truncated hidden number even with the right prefix', async ({ page }) => {
  await page.setContent(
    `<form><input type="tel"><input type="hidden" name="phone" value="+1202555012"></form>`
  );
  const signup = new SignupRegistrationPage(page, page.locator('form'));
  await expect(
    signup.fillSignupPhone({ country: 'US', phone: '+12025550123' }, true)
  ).rejects.toThrow(/SSO phone mask changed/);
});
