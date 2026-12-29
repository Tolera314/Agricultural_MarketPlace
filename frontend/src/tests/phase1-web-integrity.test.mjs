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

test('AUTH-CROSS-ORIGIN: resolveAuthUrl routes cookie-auth calls through same-origin proxy on hosted cross-origin & guards stale refresh race', async () => {
  const prevUrl = process.env.NEXT_PUBLIC_API_URL;
  const prevNodeEnv = process.env.NODE_ENV;
  const origFetch = globalThis.fetch;
  const origDocument = globalThis.document;
  globalThis.document = globalThis.document || { cookie: '' };

  try {
    process.env.NODE_ENV = 'production';
    process.env.NEXT_PUBLIC_API_URL = 'https://agricultural-marketplace-hthx.onrender.com';
    globalThis.window.location = {
      hostname: 'agricultural-market-place.vercel.app',
      protocol: 'https:',
      origin: 'https://agricultural-market-place.vercel.app',
    };

    const { rewriteSetCookieForFirstParty } = await import('../lib/authCookieProxy.ts');
    const rewritten = rewriteSetCookieForFirstParty(
      'agrimarket_refresh=tok123; Domain=agricultural-marketplace-hthx.onrender.com; Path=/; Expires=Wed, 01 Jan 2031 00:00:00 GMT; HttpOnly; Secure; SameSite=None',
      true
    );
    assert.equal(rewritten.includes('Domain='), false);
    assert.match(rewritten, /SameSite=Lax/);
    assert.match(rewritten, /HttpOnly/);
    assert.match(rewritten, /Secure/);

    const { resolveAuthUrl } = await import('../lib/apiConfig.ts');
    assert.equal(resolveAuthUrl('/api/auth/refresh'), '/api/auth/refresh');
    assert.equal(resolveAuthUrl('/api/auth/verify-otp'), '/api/auth/verify-otp');
    assert.equal(resolveAuthUrl('/api/auth/login'), '/api/auth/login');
    assert.equal(
      resolveAuthUrl('/api/auth/profile/avatar'),
      'https://agricultural-marketplace-hthx.onrender.com/api/auth/profile/avatar'
    );

    const {
      refreshSession,
      setAccessToken,
      setCurrentUser,
      getAccessToken,
      getCurrentUser,
      clearClientSessionState,
    } = await import('../lib/auth.ts');

    clearClientSessionState();

    // Simulate a slow stale /api/auth/refresh returning 401 AFTER verify-otp has already established a fresh token
    let releaseStaleRefresh;
    const staleRefreshBarrier = new Promise((resolve) => {
      releaseStaleRefresh = resolve;
    });

    globalThis.fetch = async (url) => {
      assert.equal(String(url), '/api/auth/refresh');
      await staleRefreshBarrier;
      return new Response(JSON.stringify({ success: false, error: { message: 'No active session found.' } }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    };

    const inFlightRefresh = refreshSession();

    const freshUser = {
      id: 'new-user-1',
      fullName: 'Abebe Signup',
      phone: '+251911223344',
      email: null,
      role: 'BUYER',
      isVerified: true,
      onboardingStatus: 'PENDING_ROLE',
    };
    setCurrentUser(freshUser, { rememberMe: true, silent: true });
    setAccessToken('fresh.jwt.token', 900, { rememberMe: true, silent: true });

    releaseStaleRefresh();
    const refreshResult = await inFlightRefresh;

    assert.equal(refreshResult, 'fresh.jwt.token');
    assert.equal(getAccessToken(), 'fresh.jwt.token');
    assert.equal(getCurrentUser()?.id, 'new-user-1');

    clearClientSessionState();

    // Verify Remember-Me cookie duration & password-change preservation
    const origWindow = globalThis.window;
    const store = new Map();
    const writtenCookies = [];
    const cookieJar = {
      get cookie() {
        return writtenCookies[writtenCookies.length - 1] || '';
      },
      set cookie(val) {
        writtenCookies.push(String(val));
      },
    };
    globalThis.document = cookieJar;
    globalThis.window = {
      location: { protocol: 'https:', pathname: '/dashboard/farmer' },
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    };
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
      clear: () => { store.clear(); },
    };

    const { loginWithCredentials, changeUserPassword } = await import('../lib/auth.ts');

    // Login with rememberMe=false -> session cookie (no max-age) + agrimarket_remember='0'
    globalThis.fetch = async (url) => {
      if (String(url).endsWith('/api/auth/login')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              accessToken: 'jwt.no.remember',
              rememberMe: false,
              user: freshUser,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Password updated',
          data: { accessToken: 'jwt.rotated', rememberMe: false },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };

    const noRem = await loginWithCredentials('0911223344', 'Pass1234!', false);
    assert.equal(noRem.success, true);
    assert.equal(store.get('agrimarket_remember'), '0');
    assert.doesNotMatch(writtenCookies[writtenCookies.length - 1], /max-age=2592000/);

    // Password change honors server rememberMe=false instead of forcing persistent cookie
    await changeUserPassword('Pass1234!', 'NewPass1234!');
    assert.equal(store.get('agrimarket_remember'), '0');
    assert.doesNotMatch(writtenCookies[writtenCookies.length - 1], /max-age=2592000/);

    // Login with rememberMe=true -> 30d max-age + agrimarket_remember='1'
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: { accessToken: 'jwt.remember', rememberMe: true, user: freshUser },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    const withRem = await loginWithCredentials('0911223344', 'NewPass1234!', true);
    assert.equal(withRem.success, true);
    assert.equal(store.get('agrimarket_remember'), '1');
    assert.match(writtenCookies[writtenCookies.length - 1], /max-age=2592000/);

    clearClientSessionState();
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;
  } finally {
    globalThis.fetch = origFetch;
    if (origDocument === undefined) delete globalThis.document;
    else globalThis.document = origDocument;
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = prevUrl;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
});
