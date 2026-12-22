import test from 'node:test';
import assert from 'node:assert/strict';

const memoryStorage = new Map();
if (!globalThis.window) {
  globalThis.window = {
    location: { hostname: 'localhost', protocol: 'http:' },
    localStorage: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
}
if (!globalThis.localStorage) {
  globalThis.localStorage = {
    getItem: (k) => (memoryStorage.has(k) ? memoryStorage.get(k) : null),
    setItem: (k, v) => {
      memoryStorage.set(k, String(v));
    },
    removeItem: (k) => {
      memoryStorage.delete(k);
    },
    clear: () => {
      memoryStorage.clear();
    },
  };
}
globalThis.window.localStorage = globalThis.localStorage;

test('web i18n dictionary handles full English, partial Amharic/Oromo previews, fallback, and local cache', async () => {
  const {
    SUPPORTED_LANGUAGES,
    normalizeLanguage,
    getLanguageMeta,
    t,
    readCachedLanguage,
    writeCachedLanguage,
  } = await import('../lib/i18n.ts');

  assert.deepEqual(
    SUPPORTED_LANGUAGES.map((l) => [l.code, l.coverage]),
    [
      ['en', 'complete'],
      ['am', 'partial'],
      ['om', 'partial'],
    ]
  );
  assert.equal(normalizeLanguage('xx'), 'en');
  assert.equal(getLanguageMeta('en').coverage, 'complete');
  assert.equal(getLanguageMeta('am').coverage, 'partial');
  assert.ok(getLanguageMeta('om').notice);

  assert.equal(t('am', 'settings.title'), 'ቅንብሮች እና ምርጫዎች');
  assert.equal(t('om', 'nav.orders'), 'Ajaja Koo');
  // Unlocalized key falls back safely to English rather than breaking or faking translations
  assert.equal(t('am', 'checkout.payWithChapaHint'), 'Telebirr, CBE Birr, and Bank Cards via Chapa hosted checkout');

  writeCachedLanguage('om');
  assert.equal(readCachedLanguage(), 'om');
});

test('sanitizeRedirectPath and getDashboardRouteForUser preserve safe buyer checkout intents and block open redirects', async () => {
  const { sanitizeRedirectPath, getDashboardRouteForUser } = await import('../lib/auth.ts');

  assert.equal(sanitizeRedirectPath('https://evil.example/phish'), null);
  assert.equal(sanitizeRedirectPath('//evil.example/phish'), null);
  assert.equal(sanitizeRedirectPath('/login?next=/dashboard'), null);
  assert.equal(sanitizeRedirectPath('/dashboard/buyer?checkout=true'), '/dashboard/buyer?checkout=true');

  assert.equal(
    getDashboardRouteForUser({ role: 'BUYER', onboardingStatus: 'PENDING_ROLE' }, '/dashboard/buyer?checkout=true'),
    '/onboarding/select-role?redirect=%2Fdashboard%2Fbuyer%3Fcheckout%3Dtrue'
  );
  assert.equal(
    getDashboardRouteForUser({ role: 'BUYER', onboardingStatus: 'COMPLETED' }, '/dashboard/buyer?checkout=true'),
    '/dashboard/buyer?checkout=true'
  );
  assert.equal(
    getDashboardRouteForUser({ role: 'FARMER', onboardingStatus: 'IN_PROGRESS' }, '/dashboard/buyer'),
    '/onboarding/farmer'
  );
});
