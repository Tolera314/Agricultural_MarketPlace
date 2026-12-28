import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';

// Ensure PrismaClient constructor has a connection string when imported in offline tests
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/agrimarket_offline_test';

import {
  verifyChapaWebhookSignature,
  verifyTransactionWithChapaApi,
  isPaymentSandboxEnabled,
  isPaymentSimulationEnabled,
} from '../services/payment.service.js';
import { handleSimulatePayment } from '../controllers/payment.controller.js';
import { isDevBypassAuthorized, requireRole } from '../middleware/requireAuth.js';
import { NotificationService } from '../services/notification.service.js';
import { HybridRateLimiter } from '../middleware/rateLimiter.js';
import cacheService from '../config/redis.js';

function restoreEnv(snapshot: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(snapshot)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function createMockResponse() {
  const state: { statusCode: number; body: any } = { statusCode: 200, body: null };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(payload: any) {
      state.body = payload;
      return this;
    },
  } as unknown as Response;
  return { res, state };
}

test('SEC-001: verifyChapaWebhookSignature never falls back to hardcoded "dev" secret', () => {
  const prevWebhookSecret = process.env.CHAPA_WEBHOOK_SECRET;
  const prevSecretKey = process.env.CHAPA_SECRET_KEY;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    delete process.env.CHAPA_WEBHOOK_SECRET;
    delete process.env.CHAPA_SECRET_KEY;
    process.env.NODE_ENV = 'development';

    const payload = JSON.stringify({ tx_ref: 'AGRI-TEST-1', status: 'success' });
    const forgedDevSig = crypto.createHmac('sha256', 'dev').update(payload).digest('hex');

    assert.equal(verifyChapaWebhookSignature(payload, forgedDevSig), false);

    process.env.CHAPA_WEBHOOK_SECRET = 'phase0_real_webhook_secret_123';
    const validSig = crypto
      .createHmac('sha256', 'phase0_real_webhook_secret_123')
      .update(payload)
      .digest('hex');
    assert.equal(verifyChapaWebhookSignature(payload, validSig), true);
    assert.equal(verifyChapaWebhookSignature(payload, forgedDevSig), false);
  } finally {
    restoreEnv({
      CHAPA_WEBHOOK_SECRET: prevWebhookSecret,
      CHAPA_SECRET_KEY: prevSecretKey,
      NODE_ENV: prevNodeEnv,
    });
  }
});

test('SEC-001 / MOCK-002: Keyless Chapa verification fails closed unless non-prod PAYMENT_SANDBOX_MODE=true', async () => {
  const prevSecretKey = process.env.CHAPA_SECRET_KEY;
  const prevSandbox = process.env.PAYMENT_SANDBOX_MODE;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    delete process.env.CHAPA_SECRET_KEY;
    delete process.env.PAYMENT_SANDBOX_MODE;
    process.env.NODE_ENV = 'development';

    assert.equal(isPaymentSandboxEnabled(), false);
    const closedResult = await verifyTransactionWithChapaApi('AGRI-CHAPA-123', 100, 'ETB');
    assert.equal(closedResult.isVerified, false);

    process.env.PAYMENT_SANDBOX_MODE = 'true';
    assert.equal(isPaymentSandboxEnabled(), true);
    const openSandboxResult = await verifyTransactionWithChapaApi('AGRI-CHAPA-123', 100, 'ETB');
    assert.equal(openSandboxResult.isVerified, true);

    // Must STILL stay closed if NODE_ENV switches to production even when PAYMENT_SANDBOX_MODE=true
    process.env.NODE_ENV = 'production';
    assert.equal(isPaymentSandboxEnabled(), false);
    const prodResult = await verifyTransactionWithChapaApi('AGRI-CHAPA-123', 100, 'ETB');
    assert.equal(prodResult.isVerified, false);
  } finally {
    restoreEnv({
      CHAPA_SECRET_KEY: prevSecretKey,
      PAYMENT_SANDBOX_MODE: prevSandbox,
      NODE_ENV: prevNodeEnv,
    });
  }
});

test('SEC-006: Payment simulation rejects buyers via RBAC and requires PAYMENT_SIMULATION_ENABLED=true', async () => {
  const prevSim = process.env.PAYMENT_SIMULATION_ENABLED;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    delete process.env.PAYMENT_SIMULATION_ENABLED;
    process.env.NODE_ENV = 'development';

    assert.equal(isPaymentSimulationEnabled(), false);

    // RBAC middleware rejects BUYER cleanly
    const { res: rbacRes, state: rbacState } = createMockResponse();
    let nextCalled = false;
    requireRole('ADMIN', 'SUPERADMIN')(
      { auth: { sub: 'buyer-1', role: 'BUYER' } } as unknown as Request,
      rbacRes,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, false);
    assert.equal(rbacState.statusCode, 403);

    // Controller rejects admin call if PAYMENT_SIMULATION_ENABLED is not explicitly 'true'
    const { res: simRes, state: simState } = createMockResponse();
    await handleSimulatePayment(
      { auth: { sub: 'admin-1', role: 'ADMIN' }, body: { txRef: 'tx-1' } } as unknown as Request,
      simRes,
      () => {}
    );
    assert.equal(simState.statusCode, 403);
    assert.equal(simState.body?.error?.code, 'SIMULATION_DISABLED');
  } finally {
    restoreEnv({
      PAYMENT_SIMULATION_ENABLED: prevSim,
      NODE_ENV: prevNodeEnv,
    });
  }
});

test('SEC-002: Dev admin bypass has no hardcoded fallback and enforces >=32 char secret outside production', () => {
  const prevBypass = process.env.ENABLE_DEV_ADMIN_BYPASS;
  const prevSecret = process.env.DEV_BYPASS_SECRET;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'development';
    process.env.ENABLE_DEV_ADMIN_BYPASS = 'true';
    delete process.env.DEV_BYPASS_SECRET;

    assert.equal(isDevBypassAuthorized('agrimarket_dev_2026'), false);

    process.env.DEV_BYPASS_SECRET = 'short-secret';
    assert.equal(isDevBypassAuthorized('short-secret'), false);

    const strongSecret = 'phase0_strong_dev_bypass_secret_at_least_32_chars!';
    process.env.DEV_BYPASS_SECRET = strongSecret;
    assert.equal(isDevBypassAuthorized(strongSecret), true);
    assert.equal(isDevBypassAuthorized('wrong_secret_with_equal_length_value_000000000000'), false);

    process.env.NODE_ENV = 'production';
    assert.equal(isDevBypassAuthorized(strongSecret), false);
  } finally {
    restoreEnv({
      ENABLE_DEV_ADMIN_BYPASS: prevBypass,
      DEV_BYPASS_SECRET: prevSecret,
      NODE_ENV: prevNodeEnv,
    });
  }
});

test('MOCK-001: Unconfigured Brevo/Geez notifications fail closed in production without personal Gmail fallback', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevBrevoKey = process.env.BREVO_API_KEY;
  const prevSender = process.env.BREVO_SENDER_EMAIL;
  const prevGeezApiKey = process.env.GEEZ_SMS_API_KEY;
  const prevGeez = process.env.GEEZ_SMS_TOKEN;
  const prevEthio = process.env.ETHIO_TELECOM_SMS_API_KEY;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.BREVO_API_KEY;
    delete process.env.BREVO_SENDER_EMAIL;
    delete process.env.GEEZ_SMS_API_KEY;
    delete process.env.GEEZ_SMS_TOKEN;
    delete process.env.ETHIO_TELECOM_SMS_API_KEY;

    // Missing BREVO_SENDER_EMAIL fails closed in production instead of using personal Gmail
    const emailNoSender = await NotificationService.sendEmail({
      to: 'buyer@example.com',
      subject: 'Test',
      htmlContent: '<p>Hello</p>',
    });
    assert.equal(emailNoSender.success, false);
    assert.equal(emailNoSender.error, 'INVALID_SENDER');

    process.env.BREVO_SENDER_EMAIL = 'noreply@agrimarket.et';
    const emailNoKey = await NotificationService.sendEmail({
      to: 'buyer@example.com',
      subject: 'Test',
      htmlContent: '<p>Hello</p>',
    });
    assert.equal(emailNoKey.success, false);
    assert.equal(emailNoKey.mocked, false);
    assert.equal(emailNoKey.error, 'BREVO_NOT_CONFIGURED');

    const smsNoKey = await NotificationService.sendSMS({
      phone: '+251911223344',
      message: 'Test code 123456',
    });
    assert.equal(smsNoKey.success, false);
    assert.equal(smsNoKey.mocked, false);
    assert.equal(smsNoKey.error, 'SMS_GATEWAY_NOT_CONFIGURED');
  } finally {
    restoreEnv({
      NODE_ENV: prevNodeEnv,
      BREVO_API_KEY: prevBrevoKey,
      BREVO_SENDER_EMAIL: prevSender,
      GEEZ_SMS_API_KEY: prevGeezApiKey,
      GEEZ_SMS_TOKEN: prevGeez,
      ETHIO_TELECOM_SMS_API_KEY: prevEthio,
    });
  }
});

test('SEC-005: HybridRateLimiter enforces thresholds in memory and via distributed Upstash Redis REST', async () => {
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const originalFetch = globalThis.fetch;

  try {
    // 1. Offline / Memory fallback mode
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    cacheService.clearMemoryCacheForTests();

    const memLimiter = new HybridRateLimiter({
      namespace: 'test-mem',
      maxRequests: 2,
      windowMs: 60_000,
      message: 'Blocked',
    });

    const r1 = await memLimiter.consume('127.0.0.1:buyer');
    const r2 = await memLimiter.consume('127.0.0.1:buyer');
    const r3 = await memLimiter.consume('127.0.0.1:buyer');
    assert.equal(r1.backend, 'memory');
    assert.equal(r1.exceeded, false);
    assert.equal(r2.exceeded, false);
    assert.equal(r3.exceeded, true);

    // 2. Distributed Upstash REST mode
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
    cacheService.clearMemoryCacheForTests();

    const remoteCounts = new Map<string, number>();
    const redisCommands: Array<Array<string | number>> = [];

    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const cmd = JSON.parse(String(init?.body || '[]')) as Array<string | number>;
      redisCommands.push(cmd);
      const op = cmd[0];
      const key = String(cmd[1]);

      if (op === 'INCR') {
        const nextVal = (remoteCounts.get(key) || 0) + 1;
        remoteCounts.set(key, nextVal);
        return new Response(JSON.stringify({ result: nextVal }), { status: 200 });
      }
      if (op === 'PEXPIRE') {
        return new Response(JSON.stringify({ result: 1 }), { status: 200 });
      }
      if (op === 'PTTL') {
        return new Response(JSON.stringify({ result: 59_500 }), { status: 200 });
      }
      return new Response(JSON.stringify({ result: null }), { status: 200 });
    }) as typeof fetch;

    const distLimiter = new HybridRateLimiter({
      namespace: 'test-dist',
      maxRequests: 2,
      windowMs: 60_000,
      message: 'Blocked',
    });

    const d1 = await distLimiter.consume('10.0.0.1');
    const d2 = await distLimiter.consume('10.0.0.1');
    const d3 = await distLimiter.consume('10.0.0.1');

    assert.equal(d1.backend, 'upstash_rest');
    assert.equal(d1.exceeded, false);
    assert.equal(d2.exceeded, false);
    assert.equal(d3.exceeded, true);
    assert.ok(redisCommands.some((c) => c[0] === 'PEXPIRE' && c[1] === 'rl:test-dist:10.0.0.1'));
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv({
      UPSTASH_REDIS_REST_URL: prevUrl,
      UPSTASH_REDIS_REST_TOKEN: prevToken,
    });
    cacheService.clearMemoryCacheForTests();
  }
});

test('DEVOPS-001/002/008: Predeploy migrations exist, Render binds PORT safely, and schema includes security columns', () => {
  const predeployPath = path.resolve('scripts/predeploy-db.mjs');
  const predeploySrc = fs.readFileSync(predeployPath, 'utf8');
  assert.match(predeploySrc, /20261224_add_phase0_security_columns/);
  assert.match(predeploySrc, /runPrisma\(\['db', 'push'\]\)/);
  assert.doesNotMatch(predeploySrc, /runPrisma\([^)]*--accept-data-loss/);
  assert.doesNotMatch(predeploySrc, /--skip-generate/);

  const ciYmlSrc = fs.readFileSync(path.resolve('../.github/workflows/ci.yml'), 'utf8');
  assert.doesNotMatch(ciYmlSrc, /--accept-data-loss/);
  assert.match(ciYmlSrc, /npm run db:predeploy/);

  const migrationPath = path.resolve('prisma/migrations/20261224_add_phase0_security_columns/migration.sql');
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');
  assert.match(migrationSql, /revokedAt/);
  assert.match(migrationSql, /otpFailedAttempts/);
  assert.match(migrationSql, /otpLockedUntil/);

  const renderSrc = fs.readFileSync(path.resolve('../render.yaml'), 'utf8');
  assert.match(renderSrc, /preDeployCommand:\s*npm run db:predeploy/);

  const frontendPkg = fs.readFileSync(path.resolve('../frontend/package.json'), 'utf8');
  assert.match(frontendPkg, /process\.env\.PORT/);
  assert.doesNotMatch(frontendPkg, /"start":\s*"next start --port 3000"/);
});
