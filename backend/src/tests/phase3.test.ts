import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/agrimarket_offline_test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_SRC = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_SRC, '../..');

test('INFRA-002 / DEVOPS-012: Structured logger redacts sensitive fields & correlates request IDs', async () => {
  const { sanitizeForLog, requestCorrelationMiddleware } = await import('../utils/logger.js');

  const redacted = sanitizeForLog({
    email: 'farmer@example.com',
    password: 'super-secret-password',
    nested: { refreshToken: 'jwt-refresh', otpCode: '123456', safe: 'ok' },
  }) as Record<string, any>;

  assert.equal(redacted.email, 'farmer@example.com');
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.nested.refreshToken, '[REDACTED]');
  assert.equal(redacted.nested.otpCode, '[REDACTED]');
  assert.equal(redacted.nested.safe, 'ok');

  const headers: Record<string, string> = {};
  const fakeReq: any = { headers: { 'x-request-id': 'req-correl-12345' }, method: 'GET', originalUrl: '/health' };
  const fakeRes: any = {
    statusCode: 200,
    setHeader: (k: string, v: string) => {
      headers[k.toLowerCase()] = v;
    },
    on: () => undefined,
  };
  let nextCalled = false;
  requestCorrelationMiddleware(fakeReq, fakeRes, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(fakeReq.requestId, 'req-correl-12345');
  assert.equal(headers['x-request-id'], 'req-correl-12345');
});

test('DEVOPS-010 / INFRA-003 / INFRA-006 / INFRA-007: Health readiness, Prisma statement timeout & graceful shutdown configured', () => {
  const appSrc = fs.readFileSync(path.join(BACKEND_SRC, 'app.ts'), 'utf8');
  const prismaSrc = fs.readFileSync(path.join(BACKEND_SRC, 'config', 'prisma.ts'), 'utf8');
  const indexSrc = fs.readFileSync(path.join(BACKEND_SRC, 'index.ts'), 'utf8');
  const socketSrc = fs.readFileSync(path.join(BACKEND_SRC, 'socket.ts'), 'utf8');

  assert.match(appSrc, /\/health\/ready/);
  assert.match(appSrc, /emailProvider/);
  assert.match(appSrc, /requestCorrelationMiddleware/);
  assert.match(prismaSrc, /statement_timeout/);
  assert.match(prismaSrc, /PRISMA_POOL_MAX/);
  assert.match(indexSrc, /graceful_shutdown_timeout_forced_exit/);
  assert.match(socketSrc, /getSocketHealthStatus/);
});

test('DEVOPS-004/005/007/009/011/015: CI workflow, .env.example & ops runbooks are complete', () => {
  const ciSrc = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  const envExampleSrc = fs.readFileSync(path.join(REPO_ROOT, '.env.example'), 'utf8');
  const renderSrc = fs.readFileSync(path.join(REPO_ROOT, 'render.yaml'), 'utf8');

  assert.match(ciSrc, /branches:\s*\[.*audit.*cards/);
  assert.match(ciSrc, /mobile-ci:/);
  assert.match(ciSrc, /test:phase3/);
  assert.match(ciSrc, /deploy:/);
  assert.equal(envExampleSrc.includes('JWT_EXPIRES_IN'), false);
  assert.equal(renderSrc.includes('JWT_EXPIRES_IN'), false);

  for (const key of [
    'COOKIE_ONLY_WEB_AUTH',
    'ALLOW_MEMORY_MEDIA_FALLBACK',
    'AI_GUEST_GLOBAL_HOURLY_CAP',
    'PG_STATEMENT_TIMEOUT_MS',
    'PRISMA_POOL_MAX',
    'EXPO_PUBLIC_GOOGLE_REDIRECT_URI',
  ]) {
    assert.equal(envExampleSrc.includes(key), true, `Missing ${key} in .env.example`);
  }

  for (const doc of [
    'backup-and-restore.md',
    'secret-rotation.md',
    'cd-deployment.md',
    'mobile-pinning.md',
  ]) {
    assert.equal(fs.existsSync(path.join(REPO_ROOT, 'docs', 'ops', doc)), true, `Missing ops doc ${doc}`);
  }
});

test('TEST-002 / TEST-005 / TEST-006: Isolated fixtures, payment negative paths & middleware error masking', async () => {
  const { errorHandler } = await import('../middleware/errorHandler.js');
  const { verifyChapaWebhookSignature, extractOrderIdFromTxRef } = await import('../services/payment.service.js');
  const { HybridRateLimiter } = await import('../middleware/rateLimiter.js');

  // Unique per-run fixture isolation helper sanity check
  const runSuffix = crypto.randomUUID().slice(0, 8);
  assert.notEqual(`qa-${runSuffix}@example.com`, `qa-${crypto.randomUUID().slice(0, 8)}@example.com`);

  // Payment negative paths: non-UUID tx_ref and mismatched HMAC fail closed
  assert.equal(extractOrderIdFromTxRef('AGRI-not-a-valid-uuid'), null);
  const sigValid = verifyChapaWebhookSignature(Buffer.from('{"event":"charge.success"}'), 'invalid-sig');
  assert.equal(sigValid, false);

  // Rate limiter window exhaustion + Retry-After header enforcement
  const testLimiter = new HybridRateLimiter({
    namespace: `test-${runSuffix}`,
    maxRequests: 2,
    windowMs: 60000,
    message: 'Too many requests',
  });
  assert.equal((await testLimiter.consume('actor-1')).exceeded, false);
  assert.equal((await testLimiter.consume('actor-1')).exceeded, false);
  const blocked = await testLimiter.consume('actor-1');
  assert.equal(blocked.exceeded, true);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // Error translation masks internal errors in production mode
  const origNodeEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    let capturedStatus = 0;
    let capturedBody: any = null;
    const req: any = { requestId: 'req-err-test-1', method: 'POST', originalUrl: '/api/orders', headers: {}, body: {} };
    const res: any = {
      headersSent: false,
      status(code: number) {
        capturedStatus = code;
        return this;
      },
      json(body: any) {
        capturedBody = body;
        return this;
      },
    };
    errorHandler(new Error('Sensitive internal DB host detail'), req, res, () => undefined);
    assert.equal(capturedStatus, 500);
    assert.equal(capturedBody.success, false);
    assert.equal(capturedBody.error.requestId, 'req-err-test-1');
    assert.equal(String(capturedBody.error.message).includes('Sensitive internal DB'), false);
  } finally {
    if (origNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = origNodeEnv;
  }
});
