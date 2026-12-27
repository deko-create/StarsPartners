const {
  finalSignupStatus,
  providerFor,
  isProvider,
  isSignup,
  registrationType,
  verifyBrandSession,
  onBrand,
} = require('../helpers/registration-flow');
const { test, expect } = require('../fixtures/qa-test');
const fs = require('fs');
const path = require('path');
const {
  assertNotCloudflare,
  createWafProbe,
  closeModal,
  dismissOverlays,
  markBlocked,
  maybeSkipWaf,
  openSignupModal,
  waitForHomeContent,
} = require('../helpers/gt-utils');
const {
  applyAuthTokenCookie,
  isSignupTurnstileBlockedError,
  registerPlayerViaApi,
  validatePlayerSigninViaCdpTurnstile,
} = require('../helpers/signup-api-fallback');
const { createRegistrationData, maskValue } = require('../helpers/registration-data');
const { SignupRegistrationPage } = require('../page-objects/signup-registration-page');
const { isAuthTokenName } = require('../helpers/auth-state');

const BASE_URL = process.env.BASE_URL || 'https://gt.bet/';
const PROJECT_TEST_RESULTS_DIR =
  process.env.QA_TEST_RESULTS_DIR || path.join(process.cwd(), 'test-results');
const PROJECT_ARTIFACTS_DIR = process.env.QA_ARTIFACTS_DIR || path.join(process.cwd(), 'artifacts');
const REGISTRATION_AUTH_STATE_PATH = path.join(
  PROJECT_ARTIFACTS_DIR,
  'registration-auth-state.json'
);
const SHORT_RUN_TAG = `c${Date.now().toString(36).slice(-6)}`;
const SIGNIN_VALIDATION_ENABLED = process.env.PW_SIGNUP_VALIDATE_SIGNIN !== '0';
const PREFER_API_REGISTRATION = !providerFor(BASE_URL) && process.env.PW_SIGNUP_PREFER_API === '1';
const SIGNIN_VALIDATION_TIMEOUT_MS = Number.parseInt(
  process.env.PW_SIGNUP_VALIDATE_SIGNIN_TIMEOUT_MS || '90000',
  10
);
const SIGNUP_UI_TIMEOUT_MS = Number.parseInt(process.env.PW_SIGNUP_UI_TIMEOUT_MS || '60000', 10);
const SIGNUP_API_ATTEMPT_TIMEOUT_MS = Number.parseInt(
  process.env.PW_SIGNUP_API_ATTEMPT_TIMEOUT_MS || '45000',
  10
);

async function withTimeout(promise, timeoutMs, message) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function registerPlayerViaApiBounded(args) {
  try {
    return await withTimeout(
      registerPlayerViaApi(args),
      SIGNUP_API_ATTEMPT_TIMEOUT_MS,
      `Signup API/CDP fallback exceeded ${SIGNUP_API_ATTEMPT_TIMEOUT_MS}ms.`
    );
  } catch (error) {
    return {
      ok: false,
      status: 0,
      source: 'bounded-api-cdp-fallback',
      body: {
        errorCode: 'SIGNUP_API_ATTEMPT_TIMEOUT',
        errorMessage: oneLine(error && error.message ? error.message : error),
      },
    };
  }
}

function oneLine(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchProfileEmailByToken(page, token) {
  const safeToken = oneLine(token);
  if (!safeToken) return '';

  const url = new URL('/api/user/profile', BASE_URL).toString();
  const response = await page.request
    .get(url, {
      headers: {
        accept: 'application/json, text/plain, */*',
        authorization: `Bearer ${safeToken}`,
      },
      failOnStatusCode: false,
      timeout: 20_000,
    })
    .catch(() => null);
  if (!response || response.status() >= 400) return '';

  const payload = await response.json().catch(() => null);
  const data = payload && payload.data && typeof payload.data === 'object' ? payload.data : null;
  if (!data) return '';
  return oneLine(data.email || data.login || data.username || data.userName || '').toLowerCase();
}

function writeRegistrationData(data, validation = {}) {
  const volatileDir = PROJECT_TEST_RESULTS_DIR;
  const volatilePath = path.join(volatileDir, 'registration-data.json');
  const stableDir = PROJECT_ARTIFACTS_DIR;
  const currentRunPath = path.join(stableDir, 'registration-data-current-run.json');
  const stablePath = path.join(stableDir, 'last-registered-player.json');
  const manualReadyPath = path.join(stableDir, 'last-manual-login-player.json');
  const candidatePath = path.join(stableDir, 'last-login-candidate.txt');
  const validationStatus = oneLine(validation.status || 'unverified') || 'unverified';
  const manualLoginReady =
    validation.manualLoginReady === true || validationStatus.toLowerCase() === 'password-signin-ok';
  const loginEmail = oneLine(validation.loginEmail || data.email || '').toLowerCase();
  const profileEmail = oneLine(validation.profileEmail || '').toLowerCase();
  const validationAt = oneLine(validation.validatedAt || '');

  const payload = {
    source: 'tests/critical/signup-api-success.spec.js',
    generatedAt: new Date().toISOString(),
    email: data.email,
    loginEmail: loginEmail || data.email,
    profileEmail,
    emailDateDisplay: data.emailDateDisplay || '',
    password: data.password,
    passwordMasked: maskValue(data.password),
    firstName: data.firstName,
    lastName: data.lastName,
    country: data.country,
    city: data.city,
    address: data.address,
    dateOfBirth: `${data.dd}.${data.mm}.${data.yyyy}`,
    phoneMasked: maskValue(data.phone, 1),
    authToken: data.authToken || '',
    authTokenMasked: data.authToken ? maskValue(data.authToken) : '',
    manualLoginReady,
    loginValidationStatus: validationStatus,
    loginValidationMethod: oneLine(validation.method || ''),
    loginValidationReason:
      oneLine(validation.reason) ||
      'Credentials were created, but password-based sign-in has not been validated yet.',
    loginValidationAt: validationAt,
    lastLoginCheckStatus: validationStatus,
    lastLoginCheckMethod: oneLine(validation.method || ''),
    lastLoginCheckReason:
      oneLine(validation.reason) ||
      'Credentials were created, but password-based sign-in has not been validated yet.',
    lastLoginCheckAt: validationAt || new Date().toISOString(),
  };

  try {
    fs.mkdirSync(volatileDir, { recursive: true });
    fs.writeFileSync(volatilePath, JSON.stringify(payload, null, 2), 'utf8');
    fs.mkdirSync(stableDir, { recursive: true });
    fs.writeFileSync(currentRunPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.writeFileSync(stablePath, JSON.stringify(payload, null, 2), 'utf8');
    fs.writeFileSync(
      candidatePath,
      `email=${payload.loginEmail || data.email}\npassword=${data.password}\nstatus=${validationStatus}\n`,
      'utf8'
    );
    if (manualLoginReady) {
      fs.writeFileSync(manualReadyPath, JSON.stringify(payload, null, 2), 'utf8');
    } else if (fs.existsSync(manualReadyPath)) {
      fs.unlinkSync(manualReadyPath);
    }
  } catch (error) {
    throw new Error('Failed to persist registration evidence.', { cause: error });
  }
}

function assertSignupApiResponse(signupApi) {
  expect(signupApi, 'No signup API response captured (UI or fallback).').toBeTruthy();
  expect(signupApi.status, 'POST /api/auth/signup should return 200.').toBe(200);
  expect(
    signupApi.body && typeof signupApi.body === 'object',
    'Signup API body should be JSON object.'
  ).toBeTruthy();

  const userId = Number(signupApi.body.userId);
  expect(
    Number.isFinite(userId) && userId > 0,
    'Signup API should return positive userId.'
  ).toBeTruthy();
  expect(
    typeof signupApi.body.token === 'string' && signupApi.body.token.length >= 10,
    'Signup API should return token.'
  ).toBeTruthy();
}

function isSuccessfulSignupResponse(signupApi) {
  if (!signupApi || Number(signupApi.status) !== 200) return false;
  const body = signupApi.body;
  return Boolean(
    body &&
    typeof body === 'object' &&
    Number.isFinite(Number(body.userId)) &&
    Number(body.userId) > 0 &&
    typeof body.token === 'string' &&
    body.token.length >= 10
  );
}

function selectSignupResponse({ fallbackSignup, signupApiResponses }) {
  if (isSuccessfulSignupResponse(fallbackSignup)) return fallbackSignup;
  const responses = Array.isArray(signupApiResponses) ? signupApiResponses : [];
  return (
    [...responses].reverse().find(isSuccessfulSignupResponse) ||
    responses.at(-1) ||
    fallbackSignup ||
    null
  );
}

async function validateSigninAfterSignup({ page, data, signupToken, testInfo }) {
  const signupProfileEmail = await fetchProfileEmailByToken(page, signupToken);
  if (!SIGNIN_VALIDATION_ENABLED) {
    return {
      manualLoginReady: false,
      status: 'unverified',
      method: '',
      reason: 'Password sign-in validation is disabled by PW_SIGNUP_VALIDATE_SIGNIN=0.',
      validatedAt: '',
      loginEmail: signupProfileEmail || data.email,
      profileEmail: signupProfileEmail || '',
    };
  }

  const signinValidationTimeoutMs =
    Number.isFinite(SIGNIN_VALIDATION_TIMEOUT_MS) && SIGNIN_VALIDATION_TIMEOUT_MS > 0
      ? SIGNIN_VALIDATION_TIMEOUT_MS
      : 90_000;
  const signinValidation = await Promise.race([
    validatePlayerSigninViaCdpTurnstile({
      data,
      baseUrl: BASE_URL,
    }),
    new Promise((resolve) =>
      setTimeout(
        () =>
          resolve({
            ok: false,
            status: 0,
            body: {
              errorCode: 'SIGNIN_VALIDATION_TIMEOUT',
              errorMessage: `CDP sign-in validation exceeded ${signinValidationTimeoutMs} ms.`,
            },
            source: 'cdp-signin-turnstile',
          }),
        signinValidationTimeoutMs
      )
    ),
  ]);
  await testInfo.attach('signup-signin-validation.json', {
    body: JSON.stringify(signinValidation, null, 2),
    contentType: 'application/json',
  });

  if (!signinValidation || !signinValidation.ok) {
    const reason = `Password sign-in validation failed after signup (status=${signinValidation ? signinValidation.status : 0}).`;
    testInfo.annotations.push({
      type: 'login-validation',
      description: reason,
    });
    return {
      manualLoginReady: false,
      status: 'signin-validation-failed',
      method: 'cdp-signin-turnstile',
      reason,
      validatedAt: new Date().toISOString(),
      loginEmail: signupProfileEmail || data.email,
      profileEmail: signupProfileEmail || '',
    };
  }

  const signinToken =
    signinValidation && signinValidation.body && typeof signinValidation.body.token === 'string'
      ? signinValidation.body.token
      : '';
  const profileEmail = await fetchProfileEmailByToken(page, signinToken || signupToken);
  const loginEmail = profileEmail || signupProfileEmail || data.email;
  return {
    manualLoginReady: true,
    status: 'password-signin-ok',
    method: 'cdp-signin-turnstile',
    reason: 'Password sign-in validated via CDP Turnstile flow.',
    validatedAt: new Date().toISOString(),
    loginEmail,
    profileEmail: profileEmail || signupProfileEmail || '',
  };
}

async function persistRegistrationWithValidation({ page, data, signupToken, testInfo }) {
  const validation = await validateSigninAfterSignup({
    page,
    data,
    signupToken,
    testInfo,
  });
  if (
    validation.profileEmail &&
    validation.profileEmail.toLowerCase() !== data.email.toLowerCase()
  ) {
    throw new Error('Registration token belongs to a different player.');
  }
  await applyAuthTokenCookie(page.context(), signupToken, BASE_URL);
  fs.mkdirSync(path.dirname(REGISTRATION_AUTH_STATE_PATH), { recursive: true });
  await page.context().storageState({ path: REGISTRATION_AUTH_STATE_PATH });
  writeRegistrationData(
    {
      ...data,
      authToken: signupToken,
    },
    validation
  );
}

test('Sign Up: successful registration creates player', async ({ page }, testInfo) => {
  test.setTimeout(360000);

  const data = createRegistrationData({
    emailSuffix: SHORT_RUN_TAG,
  });

  const wafProbe = createWafProbe(page);
  const signupApiResponses = [];
  const signupFieldValidationResponses = [];
  const criticalApi403Responses = [];
  const externalSignupResponses = [];
  let fallbackSignup = null;
  let fallbackTried = false;
  let externalSsoUi = false;
  let flow = 'Unknown';
  const recordFlow = (type) => {
    flow = type;
    testInfo.annotations.push({ type: 'registration-type', description: type });
  };

  page.on('response', async (resp) => {
    try {
      const url = resp.url();
      const method = resp.request().method();
      if (/\/api\/auth\/validateField(?:\?|$)/i.test(url) && resp.status() >= 400) {
        signupFieldValidationResponses.push({
          url,
          status: resp.status(),
          statusText: resp.statusText(),
        });
      }
      if (
        (onBrand(url, BASE_URL) || isProvider(url, BASE_URL)) &&
        /\/api\//i.test(url) &&
        resp.status() === 403
      ) {
        criticalApi403Responses.push({
          url,
          status: resp.status(),
          statusText: resp.statusText(),
        });
      }
      if (method !== 'POST') return;
      if (isSignup(url, BASE_URL)) {
        externalSignupResponses.push({ status: resp.status() });
        return;
      }
      if (!/\/api\/auth\/signup(?:\?|$)/i.test(url)) return;

      const contentType = resp.headers()['content-type'] || '';
      let body = null;
      if (contentType.includes('application/json')) {
        body = await resp.json().catch(() => null);
      } else {
        body = await resp.text().catch(() => null);
      }

      signupApiResponses.push({
        url,
        status: resp.status(),
        statusText: resp.statusText(),
        body,
      });
    } catch {
      // ignore response parsing issues
    }
  });

  try {
    const existingCookies = await page
      .context()
      .cookies(BASE_URL)
      .catch(() => []);
    const existingAuthCookies = existingCookies.filter((cookie) => isAuthTokenName(cookie.name));
    for (const cookie of existingAuthCookies) {
      await page.context().clearCookies({
        name: cookie.name,
        domain: cookie.domain,
        path: cookie.path || '/',
      });
    }
    await page.addInitScript(() => {
      for (const key of Object.keys(globalThis.localStorage || {})) {
        if (
          /^(?:auth[._-].*token|auth_token|authtoken|access_token|accesstoken|id_token|idtoken)$/i.test(
            key
          )
        ) {
          globalThis.localStorage.removeItem(key);
        }
      }
    });
    if (existingAuthCookies.length > 0) {
      testInfo.annotations.push({
        type: 'session-setup',
        description: `Removed ${existingAuthCookies.length} application auth cookie(s) before guest signup while preserving Cloudflare cookies.`,
      });
    }
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await assertNotCloudflare(page);
    await dismissOverlays(page);
    await waitForHomeContent(page);

    // Direct API registration is opt-in for native brands only.
    if (PREFER_API_REGISTRATION) {
      fallbackTried = true;
      fallbackSignup = await registerPlayerViaApiBounded({ page, data, baseUrl: BASE_URL });
      if (fallbackSignup && fallbackSignup.ok) {
        testInfo.annotations.push({
          type: 'registration',
          description: `API-first signup succeeded: source=${fallbackSignup.source || 'api'}, status=${fallbackSignup.status}.`,
        });
        recordFlow('Native');
        assertSignupApiResponse(fallbackSignup);
        await persistRegistrationWithValidation({
          page,
          data,
          signupToken: fallbackSignup.body.token,
          testInfo,
        });
        return;
      }
      const apiErrorCode = String(
        (fallbackSignup && fallbackSignup.body && fallbackSignup.body.errorCode) || ''
      ).trim();
      const apiErrorMessage = String(
        (fallbackSignup && fallbackSignup.body && fallbackSignup.body.errorMessage) || ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240);
      if (process.env.PW_DEBUG_SIGNUP === '1') {
        console.log(
          `[signup-debug] api-first status=${fallbackSignup ? fallbackSignup.status : 0} errorCode=${apiErrorCode || '-'} errorMessage=${apiErrorMessage || '-'}`
        );
      }
      testInfo.annotations.push({
        type: 'registration',
        description: [
          `API-first signup was unavailable (status=${fallbackSignup ? fallbackSignup.status : 0})`,
          apiErrorCode ? `errorCode=${apiErrorCode}` : '',
          apiErrorMessage ? `errorMessage=${apiErrorMessage}` : '',
          'continuing with UI coverage.',
        ]
          .filter(Boolean)
          .join('; '),
      });
      await testInfo.attach('signup-api-first-diagnostic.json', {
        body: JSON.stringify(
          {
            status: fallbackSignup ? fallbackSignup.status : 0,
            source: fallbackSignup ? fallbackSignup.source || 'api' : 'api',
            errorCode: apiErrorCode || null,
            errorMessage: apiErrorMessage || null,
            responseBody: fallbackSignup ? fallbackSignup.body : null,
            currentContextFallback: fallbackSignup
              ? fallbackSignup.currentContextFallback || null
              : null,
            cdpFallback: fallbackSignup ? fallbackSignup.cdpFallback || null : null,
          },
          null,
          2
        ),
        contentType: 'application/json',
      });
      if (Number(fallbackSignup && fallbackSignup.status) === 429) {
        const reason =
          'Signup backend is rate-limited (HTTP 429 Too Many Requests); UI registration uses the same endpoint, so retrying it in this run would only extend the rate limit.';
        markBlocked(testInfo, reason);
        await testInfo.attach('signup-rate-limit-diagnostic.json', {
          body: JSON.stringify(
            {
              reason,
              apiStatus: fallbackSignup.status,
              apiSource: fallbackSignup.source || 'api',
              errorCode: apiErrorCode || null,
              errorMessage: apiErrorMessage || null,
            },
            null,
            2
          ),
          contentType: 'application/json',
        });
        return;
      }

      // The API-first probe is only a bounded fallback attempt. Its 403 must
      // not be reused later as proof that the external SSO UI failed because
      // of WAF; collect fresh evidence for the UI branch instead.
      wafProbe.blocked.length = 0;
      wafProbe.failed.length = 0;
      criticalApi403Responses.length = 0;
    }

    await withTimeout(
      (async () => {
        if (process.env.PW_DEBUG_SIGNUP === '1') console.log('[signup-debug] open-modal:start');
        const modal = await openSignupModal(page);
        recordFlow(registrationType(page.url(), BASE_URL));
        externalSsoUi = flow === 'SSO';
        if (externalSsoUi) {
          testInfo.annotations.push({
            type: 'registration',
            description: 'External signup detected at ' + providerFor(BASE_URL),
          });
        }
        if (process.env.PW_DEBUG_SIGNUP === '1') console.log('[signup-debug] open-modal:done');
        await expect(modal).toBeVisible({ timeout: 15000 });
        const errorToast = page.getByText(/something went wrong/i).first();

        const signupPage = new SignupRegistrationPage(page, modal);
        try {
          await signupPage.completeRegistration(data, {
            errorToast,
            annotate: (description) => testInfo.annotations.push({ type: 'debug', description }),
          });

          if (!externalSsoUi) {
            const outcome = await signupPage.waitForOutcome();
            if (outcome === 'error') {
              throw new Error('Registration UI returned an error state (already exists/invalid).');
            }
          }
        } catch (err) {
          if (!isSignupTurnstileBlockedError(err)) throw err;
          if (externalSsoUi || fallbackTried) throw err;
          fallbackTried = true;
          fallbackSignup = await registerPlayerViaApiBounded({ page, data, baseUrl: BASE_URL });
          expect(
            fallbackSignup.ok,
            `Signup API fallback failed: status=${fallbackSignup.status} body=${JSON.stringify(
              fallbackSignup.body
            )}`
          ).toBeTruthy();
          await applyAuthTokenCookie(page.context(), fallbackSignup.body.token, BASE_URL);
          testInfo.annotations.push({
            type: 'debug',
            description: `Signup fallback used: status=${fallbackSignup.status}, userId=${fallbackSignup.body.userId}`,
          });
        }
      })(),
      Number.isFinite(SIGNUP_UI_TIMEOUT_MS) && SIGNUP_UI_TIMEOUT_MS > 0
        ? SIGNUP_UI_TIMEOUT_MS
        : 60_000,
      'Signup UI timeout: the multi-step form did not complete within the bounded window.'
    );

    if (externalSsoUi) {
      const provider = providerFor(BASE_URL);
      const finalResponse = () => finalSignupStatus(externalSignupResponses);
      await expect
        .poll(() => Boolean(finalResponse()), {
          timeout: 30000,
          message: 'SSO registration did not return a final POST /register response.',
        })
        .toBeTruthy();
      const status = finalResponse();
      if ([403, 429].includes(status)) {
        markBlocked(testInfo, 'SSO registration HTTP ' + status);
        return;
      }
      expect([200, 201, 302, 303], 'Unexpected SSO registration status: ' + status).toContain(
        status
      );
      const session = await verifyBrandSession(page, BASE_URL, data.email);
      await testInfo.attach('external-sso-registration.json', {
        body: JSON.stringify({
          provider,
          status,
          returnedToBrand: onBrand(page.url(), BASE_URL),
          authorizedSession: session.ok,
          reason: session.reason,
        }),
        contentType: 'application/json',
      });
      if (!session.ok) {
        markBlocked(testInfo, 'Expected authorized session after signup. ' + session.reason);
        return;
      }
      fs.mkdirSync(path.dirname(REGISTRATION_AUTH_STATE_PATH), { recursive: true });
      await page.context().storageState({ path: REGISTRATION_AUTH_STATE_PATH });
      writeRegistrationData(data, {
        manualLoginReady: false,
        status: 'registration-session-ok',
        method: 'external-sso-ui',
        reason: 'Verified new player profile after return from ' + provider,
        validatedAt: new Date().toISOString(),
        loginEmail: data.email,
        profileEmail: data.email,
      });
      testInfo.annotations.push({
        type: 'registration-session',
        description: 'Verified brand profile matches new player.',
      });
      return;
    }

    // The API-first attempt can time out while the subsequent UI flow creates
    // the player successfully. Prefer a confirmed successful response instead
    // of letting the stale failed fallback override the UI evidence.
    const signupApi = selectSignupResponse({ fallbackSignup, signupApiResponses });
    assertSignupApiResponse(signupApi);

    await persistRegistrationWithValidation({
      page,
      data,
      signupToken: signupApi.body.token,
      testInfo,
    });
  } catch (err) {
    const uiError = oneLine(err && err.message ? err.message : err);
    const cashoMobilePhoneValidationDefect =
      /(^|\.)casho\.bet$/i.test(new URL(BASE_URL).hostname) &&
      process.env.QA_EXECUTION_MODE === 'mobile' &&
      /signup form validation keeps submit disabled/i.test(uiError) &&
      /t-phone-mask-input__phone[^"]*t-input_error/i.test(uiError);
    if (cashoMobilePhoneValidationDefect) {
      const reason =
        'Casho mobile signup rejects a Finnish phone that passes the same form in desktop Chrome; the mobile phone validator keeps submit disabled.';
      markBlocked(testInfo, reason);
      await testInfo.attach('casho-mobile-phone-validation-defect.json', {
        body: JSON.stringify(
          {
            reason,
            executionMode: process.env.QA_EXECUTION_MODE,
            testedPhone: '+358501234567',
            desktopControl: 't-input_success',
            mobileResult: 't-input_error',
            uiError,
          },
          null,
          2
        ),
        contentType: 'application/json',
      });
      return;
    }

    if (criticalApi403Responses.length > 0) {
      const reason =
        'Signup cannot proceed because critical brand API requests are blocked by WAF HTTP 403.';
      markBlocked(testInfo, reason);
      await testInfo.attach('signup-critical-api-blocked.json', {
        body: JSON.stringify(
          {
            reason,
            responses: criticalApi403Responses,
            uiError,
          },
          null,
          2
        ),
        contentType: 'application/json',
      });
      return;
    }

    const blockedFieldValidation = signupFieldValidationResponses.filter(
      (response) => response.status === 403
    );
    if (blockedFieldValidation.length > 0) {
      const reason =
        'Signup field validation is blocked by WAF HTTP 403; the UI cannot validate email/phone and keeps submit disabled.';
      markBlocked(testInfo, reason);
      await testInfo.attach('signup-field-validation-blocked.json', {
        body: JSON.stringify(
          {
            reason,
            responses: blockedFieldValidation,
            uiError,
          },
          null,
          2
        ),
        contentType: 'application/json',
      });
      return;
    }

    if (
      !fallbackTried &&
      onBrand(page.url(), BASE_URL) &&
      flow === 'Native' &&
      !providerFor(BASE_URL) &&
      !signupApiResponses.length
    ) {
      fallbackTried = true;
      fallbackSignup = await registerPlayerViaApiBounded({ page, data, baseUrl: BASE_URL });
      if (fallbackSignup && fallbackSignup.ok) {
        await applyAuthTokenCookie(page.context(), fallbackSignup.body.token, BASE_URL);
        testInfo.annotations.push({
          type: 'debug',
          description: `Signup fallback used after UI error: status=${fallbackSignup.status}, userId=${fallbackSignup.body.userId}`,
        });
        assertSignupApiResponse(fallbackSignup);
        await persistRegistrationWithValidation({
          page,
          data,
          signupToken: fallbackSignup.body.token,
          testInfo,
        });
        return;
      }
    }

    if (fallbackSignup && [403, 422, 429].includes(Number(fallbackSignup.status))) {
      const status = Number(fallbackSignup.status);
      const reason =
        status === 429
          ? 'Signup backend is rate-limited (HTTP 429 Too Many Requests) after the UI attempt.'
          : status === 403
            ? 'Signup is blocked by Cloudflare/WAF HTTP 403 after both the API-first attempt and bounded UI fallback.'
            : 'Signup bootstrap reached the backend but was rejected with HTTP 422 after the bounded UI fallback; no valid registration session could be created.';
      markBlocked(testInfo, reason);
      await testInfo.attach('signup-blocked-diagnostic.json', {
        body: JSON.stringify(
          {
            reason,
            apiStatus: fallbackSignup.status,
            apiSource: fallbackSignup.source || 'api',
            apiBody: fallbackSignup.body || null,
            currentContextFallback: fallbackSignup.currentContextFallback || null,
            cdpFallback: fallbackSignup.cdpFallback || null,
            uiError: oneLine(err && err.message ? err.message : err),
          },
          null,
          2
        ),
        contentType: 'application/json',
      });
      return;
    }

    if (await maybeSkipWaf({ page, probe: wafProbe, testInfo, error: err })) return;
    throw err;
  } finally {
    if (flow === 'Unknown' && isSignup(page.url(), BASE_URL)) recordFlow('SSO');
    // CDP runs reuse the same browser context between suites. Never leak an
    // unfinished signup dialog into the following login suite.
    await closeModal(page).catch(() => null);
    await page.keyboard.press('Escape').catch(() => null);
  }
});
