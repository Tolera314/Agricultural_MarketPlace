import test from 'node:test';
import assert from 'node:assert/strict';

// --- Browser environment stubs -------------------------------------------------
const openedTabs = [];
const memoryStorage = new Map();

globalThis.window = {
  location: { hostname: 'localhost', protocol: 'http:', href: 'http://localhost:3000/' },
  open: (url) => {
    const tab = {
      url,
      closed: false,
      location: { href: url },
      close() {
        this.closed = true;
      },
    };
    openedTabs.push(tab);
    return tab;
  },
  localStorage: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
};
if (!globalThis.document) {
  globalThis.document = { cookie: '' };
}
if (!globalThis.localStorage) {
  globalThis.localStorage = {
    getItem: (k) => (memoryStorage.has(k) ? memoryStorage.get(k) : null),
    setItem: (k, v) => memoryStorage.set(k, String(v)),
    removeItem: (k) => memoryStorage.delete(k),
    clear: () => memoryStorage.clear(),
  };
}
globalThis.window.localStorage = globalThis.localStorage;

// --- Helpers --------------------------------------------------------------------
function makeJwt(payload = {}) {
  const enc = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${enc({ alg: 'none', typ: 'JWT' })}.${enc({ sub: 'user-1', role: 'ADMIN', exp, ...payload })}.sig`;
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const DOC_PATH = '/api/onboarding/documents/fayda-test.pdf';
const API_ORIGIN = 'http://localhost:5000';

// --- Tests ----------------------------------------------------------------------
test('toDocumentApiPath resolves relative, same-origin, and foreign URLs', async () => {
  const { toDocumentApiPath, isProtectedDocumentUrl } = await import('../lib/documentAccess.ts');

  assert.equal(toDocumentApiPath('/api/onboarding/documents/a.pdf'), '/api/onboarding/documents/a.pdf');
  assert.equal(
    toDocumentApiPath(`${API_ORIGIN}/api/onboarding/documents/a.pdf`),
    '/api/onboarding/documents/a.pdf'
  );
  assert.equal(
    toDocumentApiPath('https://res.cloudinary.com/demo/image/upload/x.pdf'),
    'https://res.cloudinary.com/demo/image/upload/x.pdf'
  );
  assert.equal(isProtectedDocumentUrl(DOC_PATH), true);
  assert.equal(isProtectedDocumentUrl('/api/products/1'), false);
});

test('openProtectedDocument attaches Bearer token and opens authenticated blob', async () => {
  const { setAccessToken, clearClientSessionState } = await import('../lib/auth.ts');
  const { openProtectedDocument } = await import('../lib/documentAccess.ts');

  const token = makeJwt();
  setAccessToken(token, 3600, { silent: true });

  const calls = [];
  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), headers: options.headers });
    return new Response(pdfBytes, {
      status: 200,
      headers: { 'content-type': 'application/pdf' },
    });
  };

  const before = openedTabs.length;
  await openProtectedDocument(DOC_PATH);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${API_ORIGIN}${DOC_PATH}`);
  const authHeader = calls[0].headers?.get?.('Authorization') ?? calls[0].headers?.Authorization;
  assert.equal(authHeader, `Bearer ${token}`);

  assert.equal(openedTabs.length, before + 1);
  const tab = openedTabs[openedTabs.length - 1];
  assert.equal(tab.url, 'about:blank');
  assert.ok(tab.location.href.startsWith('blob:'));

  clearClientSessionState();
});

test('openProtectedDocument retries once after silent token refresh on 401', async () => {
  const { setAccessToken, clearClientSessionState } = await import('../lib/auth.ts');
  const { openProtectedDocument } = await import('../lib/documentAccess.ts');

  const expiredToken = makeJwt({ exp: Math.floor(Date.now() / 1000) - 10 });
  const freshToken = makeJwt({ sub: 'user-1', role: 'SUPERADMIN' });
  setAccessToken(expiredToken, 3600, { silent: true });

  const authHeaders = [];
  let docCalls = 0;
  globalThis.fetch = async (url, options = {}) => {
    const u = String(url);
    if (u.endsWith('/api/auth/refresh')) {
      return jsonResponse(200, { success: true, data: { accessToken: freshToken, user: null } });
    }
    if (u.includes('/api/onboarding/documents/')) {
      docCalls += 1;
      authHeaders.push(options.headers?.get?.('Authorization') ?? options.headers?.Authorization);
      if (docCalls === 1) {
        return jsonResponse(401, {
          success: false,
          error: { code: 'TOKEN_EXPIRED', message: 'expired' },
        });
      }
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-type': 'application/pdf' },
      });
    }
    return jsonResponse(404, {});
  };

  await openProtectedDocument(DOC_PATH);

  assert.equal(docCalls, 2, 'document request retried after refresh');
  assert.equal(authHeaders[1], `Bearer ${freshToken}`);

  clearClientSessionState();
});

test('openProtectedDocument surfaces 401, 403, and 404 errors and closes the tab', async () => {
  const { setAccessToken, clearClientSessionState } = await import('../lib/auth.ts');
  const { openProtectedDocument } = await import('../lib/documentAccess.ts');
  const { ApiClientError } = await import('../lib/errorHandler.ts');

  setAccessToken(makeJwt(), 3600, { silent: true });

  const scenarios = [
    { status: 401, code: 'AUTH_REQUIRED', message: 'Your session has expired. Please sign in again.', match: /session has expired/i },
    { status: 403, code: 'FORBIDDEN', message: 'You do not have permission to view this document.', match: /permission/i },
    { status: 404, code: 'DOCUMENT_ERROR', message: 'This document could not be found.', match: /could not be found/i },
  ];

  for (const s of scenarios) {
    globalThis.fetch = async () =>
      jsonResponse(s.status, { success: false, error: { code: s.code, message: s.message } });

    const before = openedTabs.length;
    await assert.rejects(
      () => openProtectedDocument(DOC_PATH),
      (err) => {
        assert.ok(err instanceof ApiClientError);
        assert.equal(err.status, s.status);
        assert.match(err.message, s.match);
        return true;
      }
    );
    const tab = openedTabs[openedTabs.length - 1];
    assert.equal(tab.closed, true, `placeholder tab closed on ${s.status}`);
    assert.equal(openedTabs.length, before + 1);
  }

  clearClientSessionState();
});

test('openProtectedDocument opens external absolute URLs directly without fetch', async () => {
  const { openProtectedDocument } = await import('../lib/documentAccess.ts');

  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return jsonResponse(500, {});
  };

  const external = 'https://res.cloudinary.com/demo/image/upload/v1/doc.pdf';
  await openProtectedDocument(external);

  assert.equal(fetchCalled, false);
  const tab = openedTabs[openedTabs.length - 1];
  assert.equal(tab.url, external);
});

test('fetchProtectedDocument normalizes application/octet-stream PDF responses using %PDF magic bytes & extension', async () => {
  const { setAccessToken, clearClientSessionState } = await import('../lib/auth.ts');
  const { fetchProtectedDocument } = await import('../lib/documentAccess.ts');

  setAccessToken(makeJwt(), 3600, { silent: true });

  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // %PDF-1.4
  globalThis.fetch = async () =>
    new Response(pdfBytes, {
      status: 200,
      headers: { 'content-type': 'application/octet-stream' },
    });

  const asset = await fetchProtectedDocument('/api/onboarding/documents/land-deed-scan.pdf');
  assert.equal(asset.isPdf, true);
  assert.equal(asset.isImage, false);
  assert.equal(asset.mimeType, 'application/pdf');
  assert.equal(asset.blob.type, 'application/pdf');
  assert.equal(asset.fileName, 'land-deed-scan.pdf');
  assert.ok(asset.objectUrl.startsWith('blob:'));
  asset.revoke();

  clearClientSessionState();
});
