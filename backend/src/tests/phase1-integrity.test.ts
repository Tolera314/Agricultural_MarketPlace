import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/agrimarket_offline_test';

import { extractOrderIdFromTxRef, getChapaWebhookUrl } from '../services/payment.service.js';
import {
  generateSecureOtpCode,
  hashOtpCode,
  verifyOtpDigest,
} from '../services/auth.service.js';
import { AdminService } from '../services/admin.service.js';

test('FUNC-004 / INTEG-003: extractOrderIdFromTxRef parses full UUIDs safely & webhook rejects http in production', () => {
  const sampleUuid = '123e4567-e89b-12d3-a456-426614174000';
  const txRef = `AGRI-${sampleUuid.replace(/-/g, '')}-m5abc`;
  assert.equal(extractOrderIdFromTxRef(txRef), sampleUuid);
  assert.equal(extractOrderIdFromTxRef(sampleUuid), sampleUuid);
  // Short 6-char suffixes must NOT resolve to arbitrary orders
  assert.equal(extractOrderIdFromTxRef('AGRI-CHAPA-174000-12345'), null);

  const prevNodeEnv = process.env.NODE_ENV;
  const prevWebhookUrl = process.env.CHAPA_WEBHOOK_URL;
  const prevBackendUrl = process.env.BACKEND_URL;
  try {
    process.env.NODE_ENV = 'production';
    process.env.CHAPA_WEBHOOK_URL = 'http://insecure.example.com/hook';
    assert.throws(() => getChapaWebhookUrl(), /must use HTTPS/i);

    process.env.CHAPA_WEBHOOK_URL = 'https://api.agrimarket.et/api/payment/chapa/webhook';
    assert.equal(getChapaWebhookUrl(), 'https://api.agrimarket.et/api/payment/chapa/webhook');
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevWebhookUrl === undefined) delete process.env.CHAPA_WEBHOOK_URL;
    else process.env.CHAPA_WEBHOOK_URL = prevWebhookUrl;
    if (prevBackendUrl === undefined) delete process.env.BACKEND_URL;
    else process.env.BACKEND_URL = prevBackendUrl;
  }
});

test('SEC-008 / DB-002: OTP codes are 6-digit crypto RNG and verified constant-time via SHA-256 digests', () => {
  const code = generateSecureOtpCode();
  assert.match(code, /^\d{6}$/);
  const digest = hashOtpCode(code);
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.notEqual(digest, code);
  assert.equal(verifyOtpDigest(code, digest), true);
  assert.equal(verifyOtpDigest('000000' === code ? '000001' : '000000', digest), false);
});

test('FUNC-002: AdminService.refundOrder validates required reason before DB mutation', async () => {
  await assert.rejects(
    () => AdminService.refundOrder('order-1', 'admin-1', { reason: 'x' }),
    /at least 3 characters/i
  );
});

test('FUNC-003 / DB-001 / DB-003 / DB-004 / MOCK-006: Concurrency guards, migrations & seed credential hardening exist', () => {
  const workerCtrl = fs.readFileSync(path.resolve('src/controllers/worker.controller.ts'), 'utf8');
  assert.match(workerCtrl, /activeJobCount:\s*\{\s*lt:\s*3\s*\}/);
  assert.match(workerCtrl, /assignedWorker:\s*null/);

  const dispatchSvc = fs.readFileSync(path.resolve('src/services/dispatch.service.ts'), 'utf8');
  assert.match(dispatchSvc, /activeJobCount:\s*\{\s*lte:\s*3 - realJobIds\.length\s*\}/);

  const paymentSvc = fs.readFileSync(path.resolve('src/services/payment.service.ts'), 'utf8');
  assert.match(paymentSvc, /status:\s*\{\s*not:\s*'COMPLETED'\s*\}/);

  const seedSrc = fs.readFileSync(path.resolve('src/scripts/seed.ts'), 'utf8');
  assert.doesNotMatch(seedSrc, /Admin@AgriMarket2026!/);
  assert.doesNotMatch(seedSrc, /User@AgriMarket2026!/);
  assert.doesNotMatch(seedSrc, /\(Pass:/);

  for (const mig of [
    'prisma/migrations/20261224_phase1_integrity_constraints/migration.sql',
    'prisma/migrations/20261224_phase1_hotpath_indexes/migration.sql',
    'prisma/migrations/20261224_phase1_push_tokens/migration.sql',
  ]) {
    assert.ok(fs.existsSync(path.resolve(mig)), `Missing migration ${mig}`);
  }
});
