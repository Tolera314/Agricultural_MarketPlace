import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ApiClientError,
  apiFetch,
  getAccessToken,
  getRefreshToken,
  resolveApiBaseUrl,
  setAccessToken,
  setRefreshToken,
  setSessionExpiredHandler,
  setTokensRefreshedHandler,
} from '../services/api.ts';
import { authApi } from '../services/authApi.ts';
import { workerApi } from '../services/workerApi.ts';
import { farmerApi } from '../services/farmerApi.ts';

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('resolveApiBaseUrl rejects insecure remote http:// in production while allowing https and loopback', () => {
  assert.throws(
    () => resolveApiBaseUrl('http://api.agrimarket.et', false),
    /Production API URL must use HTTPS/
  );
  assert.equal(resolveApiBaseUrl('https://api.agrimarket.et/', false), 'https://api.agrimarket.et');
  assert.equal(resolveApiBaseUrl('http://10.0.2.2:5000', false), 'http://10.0.2.2:5000');
  assert.equal(resolveApiBaseUrl('http://localhost:5000', false), 'http://localhost:5000');
  assert.equal(resolveApiBaseUrl('http://192.168.1.25:5000', true), 'http://192.168.1.25:5000');
});

test('apiFetch deduplicates concurrent 401 refresh calls, rotates tokens, and retries safely', async () => {
  const originalFetch = globalThis.fetch;
  let refreshCount = 0;
  let rotatedTokens = null;
  const authHeadersSeen = [];

  setAccessToken('expired-access');
  setRefreshToken('valid-refresh');
  setSessionExpiredHandler(null);
  setTokensRefreshedHandler(async (tokens) => {
    rotatedTokens = tokens;
  });

  globalThis.fetch = async (url, init) => {
    const endpoint = String(url);
    const headers = init?.headers || {};
    authHeadersSeen.push({ endpoint, auth: headers.Authorization || null });

    if (endpoint.endsWith('/api/auth/refresh')) {
      refreshCount += 1;
      return jsonResponse(200, {
        success: true,
        data: { accessToken: 'fresh-access', refreshToken: 'rotated-refresh' },
      });
    }

    if (headers.Authorization === 'Bearer expired-access') {
      return jsonResponse(401, { success: false, error: { message: 'Token expired' } });
    }

    return jsonResponse(200, { success: true, data: { ok: endpoint } });
  };

  try {
    const [a, b] = await Promise.all([
      apiFetch('/api/buyer/orders'),
      apiFetch('/api/buyer/addresses'),
    ]);
    assert.deepEqual(a, { success: true, data: { ok: `${resolveApiBaseUrl()}/api/buyer/orders` } });
    assert.deepEqual(b, { success: true, data: { ok: `${resolveApiBaseUrl()}/api/buyer/addresses` } });
    assert.equal(refreshCount, 1);
    assert.deepEqual(rotatedTokens, {
      accessToken: 'fresh-access',
      refreshToken: 'rotated-refresh',
    });
    assert.equal(getAccessToken(), 'fresh-access');
    assert.equal(getRefreshToken(), 'rotated-refresh');
  } finally {
    globalThis.fetch = originalFetch;
    setAccessToken(null);
    setRefreshToken(null);
    setTokensRefreshedHandler(null);
  }
});

test('apiFetch clears credentials and triggers session expiration handler when refresh fails', async () => {
  const originalFetch = globalThis.fetch;
  let expiredCalls = 0;

  setAccessToken('expired-access');
  setRefreshToken('revoked-refresh');
  setSessionExpiredHandler(() => {
    expiredCalls += 1;
  });

  globalThis.fetch = async () =>
    jsonResponse(401, { success: false, error: { message: 'Unauthorized' } });

  try {
    await assert.rejects(
      () => apiFetch('/api/auth/me'),
      (err) => err instanceof ApiClientError && err.status === 401 && err.code === 'SESSION_EXPIRED'
    );
    assert.equal(expiredCalls, 1);
    assert.equal(getAccessToken(), null);
    assert.equal(getRefreshToken(), null);
  } finally {
    globalThis.fetch = originalFetch;
    setSessionExpiredHandler(null);
  }
});

test('authApi.logout forwards refreshToken so server revokes token cleanly', async () => {
  const originalFetch = globalThis.fetch;
  const captured = [];

  setAccessToken('active-access');
  setRefreshToken('active-refresh');

  globalThis.fetch = async (url, init) => {
    captured.push({ url: String(url), method: init?.method, body: init?.body });
    return jsonResponse(200, { success: true, message: 'Logged out' });
  };

  try {
    await authApi.logout();
    assert.equal(captured.length, 1);
    assert.match(captured[0].url, /\/api\/auth\/logout$/);
    assert.equal(captured[0].method, 'POST');
    assert.deepEqual(JSON.parse(String(captured[0].body)), { refreshToken: 'active-refresh' });
  } finally {
    globalThis.fetch = originalFetch;
    setAccessToken(null);
    setRefreshToken(null);
  }
});

test('workerApi.earnings uses supported month period and farmerApi uses backend-valid status', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];

  setAccessToken('worker-token');
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || 'GET', body: init?.body });
    return jsonResponse(200, { success: true, data: {} });
  };

  try {
    await workerApi.earnings();
    await farmerApi.updateOrderStatus('ord-1', 'READY_FOR_PICKUP');

    assert.match(calls[0].url, /\/api\/worker\/earnings\?period=month$/);
    assert.match(calls[1].url, /\/api\/farmer\/orders\/ord-1\/status$/);
    assert.equal(calls[1].method, 'PATCH');
    assert.deepEqual(JSON.parse(String(calls[1].body)), { status: 'READY_FOR_PICKUP' });
  } finally {
    globalThis.fetch = originalFetch;
    setAccessToken(null);
  }
});
