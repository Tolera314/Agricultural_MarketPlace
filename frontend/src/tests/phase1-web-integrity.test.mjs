import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

if (!globalThis.window) {
  globalThis.window = {
    location: { hostname: 'agricultural-market-place.vercel.app', protocol: 'https:' },
    localStorage: null,
    sessionStorage: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
}
if (!globalThis.localStorage) {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}
globalThis.window.localStorage = globalThis.localStorage;
if (!globalThis.sessionStorage) {
  const sess = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => (sess.has(k) ? sess.get(k) : null),
    setItem: (k, v) => sess.set(k, String(v)),
    removeItem: (k) => sess.delete(k),
  };
}
globalThis.window.sessionStorage = globalThis.sessionStorage;

test('INTEG-001 / FE-SEC-001: resolveApiBaseUrl honors NEXT_PUBLIC_API_URL and avoids localhost in hosted production', async () => {
  const prevUrl = process.env.NEXT_PUBLIC_API_URL;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    process.env.NEXT_PUBLIC_API_URL = 'https://api.agrimarket.example.com/';
    const { resolveApiBaseUrl } = await import('../lib/apiConfig.ts');
    assert.equal(resolveApiBaseUrl(), 'https://api.agrimarket.example.com');

    // Hosted origin ignores unsafe localhost overrides and resolves over HTTPS to production API origin
    process.env.NEXT_PUBLIC_API_URL = 'http://localhost:5000';
    const hostedResolved = resolveApiBaseUrl();
    assert.match(hostedResolved, /^https:\/\//);
    assert.doesNotMatch(hostedResolved, /localhost|127\.0\.0\.1/);
  } finally {
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = prevUrl;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
});

test('FE-SEC-003 / FE-SEC-006: user profile cache strips email/phone PII and sign-out clears offline queues', async () => {
  const { setCurrentUser, getCachedUserProfile, clearClientSessionState } = await import('../lib/auth.ts');
  localStorage.setItem('agrimarket_gps_offline_queue_v1', JSON.stringify([{ latitude: 9.0, longitude: 38.7 }]));
  localStorage.setItem('agrimarket_courier_offline_queue_v1', JSON.stringify([{ id: 'q1' }]));
  sessionStorage.setItem('agrimarket_auto_geo_v1', JSON.stringify({ latitude: 9.0, longitude: 38.7 }));

  setCurrentUser(
    {
      id: 'u1',
      fullName: 'Abebe Farmer',
      phone: '+251911223344',
      email: 'abebe@example.com',
      role: 'BUYER',
      isVerified: true,
    },
    { silent: true }
  );

  const cached = getCachedUserProfile();
  assert.equal(cached?.fullName, 'Abebe Farmer');
  assert.equal(cached?.phone, undefined);
  assert.equal(cached?.email, undefined);

  clearClientSessionState();
  assert.equal(localStorage.getItem('agrimarket_gps_offline_queue_v1'), null);
  assert.equal(localStorage.getItem('agrimarket_courier_offline_queue_v1'), null);
  assert.equal(sessionStorage.getItem('agrimarket_auto_geo_v1'), null);
});

test('FE-FUNC-002/003/007/009 / FE-MOCK-001/003 / FE-PERF-002/004: Web Phase 1 integrity checks', async () => {
  const buyerSrc = await fs.readFile(path.resolve('src/app/dashboard/buyer/page.tsx'), 'utf8');
  assert.match(buyerSrc, /quotationReady/);
  assert.match(buyerSrc, /checkoutIdempotencyRef/);
  assert.doesNotMatch(buyerSrc, /Math\.round\(subtotal \* 0\.05\)/);

  const earningsSrc = await fs.readFile(path.resolve('src/app/dashboard/farmer/earnings/page.tsx'), 'utf8');
  assert.doesNotMatch(earningsSrc, /tx\.amount\.startsWith/);

  const productsSrc = await fs.readFile(path.resolve('src/app/products/page.tsx'), 'utf8');
  assert.doesNotMatch(productsSrc, /Certified Organic/);
  assert.match(productsSrc, /debouncedSearchQuery/);

  const landingSrc = await fs.readFile(path.resolve('src/app/page.tsx'), 'utf8');
  assert.doesNotMatch(landingSrc, /trendSignal:\s*'Fresh Harvest'/);

  const trackingSrc = await fs.readFile(path.resolve('src/hooks/useLiveTracking.ts'), 'utf8');
  assert.match(trackingSrc, /auth:\s*\(cb\)\s*=>/);

  const layoutSrc = await fs.readFile(path.resolve('src/app/layout.tsx'), 'utf8');
  assert.match(layoutSrc, /LazyChatbotWidget/);
});
