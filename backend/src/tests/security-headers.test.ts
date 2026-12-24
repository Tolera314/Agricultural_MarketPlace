/**
 * Security Headers Test Suite (Helmet baseline)
 * Verifies that API responses carry baseline browser security headers while
 * preserving the application's dynamic Content-Security-Policy and COOP/CORP
 * headers required by the Chapa checkout flow.
 */

import app from '../app.js';
import http from 'http';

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
      headers.get('x-frame-options') === 'SAMEORIGIN',
      'X-Frame-Options: SAMEORIGIN present'
    );
    assert(
      Boolean(headers.get('strict-transport-security')),
      'Strict-Transport-Security present'
    );
    assert(
      Boolean(headers.get('referrer-policy')),
      'Referrer-Policy present'
    );
    assert(
      headers.get('x-powered-by') === null,
      'X-Powered-By header suppressed'
    );

    // Dynamic application-managed headers must be preserved, not clobbered by Helmet
    assert(
      Boolean(headers.get('content-security-policy')),
      'Application-managed Content-Security-Policy preserved'
    );
    assert(
      headers.get('cross-origin-opener-policy') === 'same-origin-allow-popups',
      'Cross-Origin-Opener-Policy preserved for Chapa popups'
    );
    assert(
      headers.get('cross-origin-resource-policy') === 'cross-origin',
      'Cross-Origin-Resource-Policy preserved'
    );

    // Headers must also apply on error responses
    const notFound = await fetch(`http://127.0.0.1:${address.port}/api/definitely-not-a-route`);
    assert(
      notFound.headers.get('x-content-type-options') === 'nosniff',
      'Security headers present on 404 JSON responses'
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log(`\n📋 Security Headers Results: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

runSecurityHeaderTests().catch((err) => {
  console.error('Security headers test failed:', err);
  process.exit(1);
});
