/**
 * Security Headers Test Suite
 * Verifies that API responses carry strict anti-clickjacking, CORP, CSP, COOP,
 * and HSTS (in production) security headers while allowing explicit cross-origin
 * public fallback media assets (`/api/posts/media/*`).
 */

import app from '../app.js';
import http from 'http';
import { inMemoryAssetStore } from '../services/cloudinary.service.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, desc: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${desc}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${desc}`);
    failed++;
  }
}

async function runSecurityHeaderTests() {
  console.log('\n🧪 Starting Security Headers Test Suite...\n');

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const prevNodeEnv = process.env.NODE_ENV;
  try {
    const address = server.address() as { port: number };
    const res = await fetch(`http://127.0.0.1:${address.port}/health`);
    const headers = res.headers;

    assert(res.status === 200, 'Health endpoint returns 200');
    assert(
      headers.get('x-content-type-options') === 'nosniff',
      'X-Content-Type-Options: nosniff present'
    );
    assert(
      headers.get('x-frame-options') === 'DENY',
      'Strict X-Frame-Options: DENY present'
    );
    assert(
      headers.get('referrer-policy') === 'strict-origin-when-cross-origin',
      'Referrer-Policy: strict-origin-when-cross-origin present'
    );
    assert(
      headers.get('permissions-policy') === 'camera=(), microphone=(), geolocation=(self)',
      'Permissions-Policy restricts camera and microphone'
    );
    assert(
      headers.get('x-powered-by') === null,
      'X-Powered-By header suppressed'
    );
    assert(
      Boolean(headers.get('content-security-policy')),
      'Application-managed Content-Security-Policy preserved'
    );
    assert(
      headers.get('cross-origin-opener-policy') === 'same-origin-allow-popups',
      'Cross-Origin-Opener-Policy preserved for Chapa popups'
    );
    assert(
      headers.get('cross-origin-resource-policy') === 'same-site',
      'Strict Cross-Origin-Resource-Policy: same-site applied to API responses'
    );

    // Production mode must emit Strict-Transport-Security
    process.env.NODE_ENV = 'production';
    const prodRes = await fetch(`http://127.0.0.1:${address.port}/health`);
    assert(
      Boolean(prodRes.headers.get('strict-transport-security')?.includes('max-age=31536000')),
      'Strict-Transport-Security emitted in production mode'
    );
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;

    // Public post fallback image route explicitly relaxes CORP to cross-origin
    inMemoryAssetStore.set('agrimarket/posts/security_header_probe', {
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      mime: 'image/png',
      bytes: 4,
      createdAt: new Date().toISOString(),
    });
    try {
      const publicMediaRes = await fetch(`http://127.0.0.1:${address.port}/api/posts/media/security_header_probe.png`);
      assert(
        publicMediaRes.status === 200 &&
          publicMediaRes.headers.get('cross-origin-resource-policy') === 'cross-origin',
        'Public post fallback media serves Cross-Origin-Resource-Policy: cross-origin'
      );
    } finally {
      inMemoryAssetStore.delete('agrimarket/posts/security_header_probe');
    }

    // Strict security headers must also apply on 404 responses
    const notFound = await fetch(`http://127.0.0.1:${address.port}/api/definitely-not-a-route`);
    assert(
      notFound.headers.get('x-content-type-options') === 'nosniff' &&
        notFound.headers.get('cross-origin-resource-policy') === 'same-site',
      'Strict security headers present on 404 JSON responses'
    );
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log(`\n📋 Security Headers Results: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

runSecurityHeaderTests().catch((err) => {
  console.error('Security headers test failed:', err);
  process.exit(1);
});
