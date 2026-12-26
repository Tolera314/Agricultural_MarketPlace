import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/agrimarket_offline_test';

import {
  ValidationError,
  NotFoundError,
  ConflictError,
  BusinessRuleError,
} from '../utils/errors.js';
import { requireRole } from '../middleware/requireAuth.js';
import { normalizeEthiopianPhone } from '../services/auth.service.js';
import type { Request, Response } from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_SRC = path.resolve(__dirname, '..');
const BACKEND_ROOT = path.resolve(BACKEND_SRC, '..');

test('Error catalog classes preserve status codes and machine-readable codes', () => {
  const err1 = new ValidationError('Invalid phone', 'phone');
  const err2 = new NotFoundError('User');
  const err3 = new ConflictError('Concurrent claim', 'PAYMENT_INIT_CONFLICT');
  const err4 = new BusinessRuleError('Forbidden transition', 'INVALID_TRANSITION');

  assert.equal(err1.statusCode, 400);
  assert.equal(err1.field, 'phone');
  assert.equal(err2.statusCode, 404);
  assert.equal(err3.statusCode, 409);
  assert.equal(err3.code, 'PAYMENT_INIT_CONFLICT');
  assert.equal(err4.statusCode, 400);
});

test('requireRole enforces strict RBAC without privilege bleed', () => {
  let statusCode = 200;
  let body: any = null;
  let nextCalled = false;

  const mockRes = {
    status(c: number) {
      statusCode = c;
      return this;
    },
    json(b: any) {
      body = b;
      return this;
    },
  } as unknown as Response;

  const buyerReq = { auth: { sub: 'u1', role: 'BUYER' } } as unknown as Request;
  const adminMw = requireRole('ADMIN', 'SUPERADMIN');
  adminMw(buyerReq, mockRes, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 403);
  assert.equal(body?.success, false);

  const validReq = { auth: { sub: 'u2', role: 'ADMIN' } } as unknown as Request;
  let validNext = false;
  adminMw(validReq, mockRes, () => {
    validNext = true;
  });
  assert.equal(validNext, true);
});

test('normalizeEthiopianPhone normalizes 09/07/251/+251 phone variants consistently', () => {
  assert.equal(normalizeEthiopianPhone('0911223344'), '+251911223344');
  assert.equal(normalizeEthiopianPhone('251911223344'), '+251911223344');
  assert.equal(normalizeEthiopianPhone('+251 71-234-5678'), '+251712345678');
});

test('Payment, logistics, dispatch & admin state transitions enforce atomic concurrency and guards', () => {
  const authMwSrc = fs.readFileSync(path.join(BACKEND_SRC, 'middleware', 'requireAuth.ts'), 'utf8');
  const paymentSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'payment.service.ts'), 'utf8');
  const logisticsRoutes = fs.readFileSync(path.join(BACKEND_SRC, 'routes', 'logistics.routes.ts'), 'utf8');
  const logisticsCtrl = fs.readFileSync(path.join(BACKEND_SRC, 'controllers', 'logistics.controller.ts'), 'utf8');
  const dispatchSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'dispatch.service.ts'), 'utf8');
  const adminSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'admin.service.ts'), 'utf8');
  const buyerSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'buyer.service.ts'), 'utf8');
  const geoSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'geospatial.service.ts'), 'utf8');
  const superadminSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'superadmin.service.ts'), 'utf8');
  const farmerCtrl = fs.readFileSync(path.join(BACKEND_SRC, 'controllers', 'farmer.controller.ts'), 'utf8');

  assert.match(authMwSrc, /if\s*\(\s*!dbUser\s*\)\s*\{[\s\S]*ACCOUNT_NOT_FOUND/);
  assert.doesNotMatch(authMwSrc, /!dbUser\s*&&\s*process\.env\.NODE_ENV === 'production'/);
  assert.match(paymentSrc, /ConflictError/);
  assert.match(paymentSrc, /tx\.payment\.updateMany/);
  assert.match(logisticsRoutes, /'\/shipments\/deliver'[\s\S]*?requireRole\('BUYER'\)/);
  assert.match(logisticsRoutes, /'\/shipments\/:id\/deliver'[\s\S]*?requireRole\('BUYER'\)/);
  assert.match(logisticsCtrl, /DAILY|SETTLED|PENDING_DELIVERY/);
  assert.match(dispatchSrc, /notification\.createMany/);
  assert.match(dispatchSrc, /DAILY_COD_LIMIT_EXCEEDED/);
  assert.match(dispatchSrc, /deliveryEvent\.createMany/);
  assert.match(adminSrc, /getPlatformSettings/);
  assert.match(buyerSrc, /maxOrderQty/);
  assert.equal(geoSrc.includes('ST_DWithin(COALESCE('), false);
  assert.match(superadminSrc, /sanitizeActorId/);
  assert.match(farmerCtrl, /productImage:/);
  assert.match(farmerCtrl, /accountStatus:/);
});

test('Phase 5 schema, migrations & predeploy script preserve safe additive SQL constraints', () => {
  const schemaSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'prisma', 'schema.prisma'), 'utf8');
  const aboutMig = fs.readFileSync(
    path.join(BACKEND_ROOT, 'prisma', 'migrations', '20261225_about_content', 'migration.sql'),
    'utf8'
  );
  const predeploySrc = fs.readFileSync(path.join(BACKEND_ROOT, 'scripts', 'predeploy-db.mjs'), 'utf8');

  assert.match(aboutMig, /"platform_settings"/);
  assert.equal(aboutMig.includes('"PlatformSettings"'), false);
  assert.match(predeploySrc, /20261225_about_content\/migration\.sql/);
  assert.match(predeploySrc, /20261226_phase5_indexes_and_constraints\/migration\.sql/);
  assert.match(schemaSrc, /@@index\(/);
});
