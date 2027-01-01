import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import express from 'express';
import http from 'node:http';

process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/agrimarket_offline_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase6_test_jwt_secret_key_123456';

import prisma from '../config/prisma.js';
import { requireAuth, getJwtSecret } from '../middleware/requireAuth.js';
import {
  allocateChildOrderShares,
  allocateRefundAcrossFarmers,
  FinancialLedgerService,
} from '../services/financial-ledger.service.js';
import {
  computeParentOrderRollupStatus,
  computeParentPaymentRollupStatus,
} from '../services/order-hierarchy.service.js';
import { calculateOrderPricingBreakdown, invalidateSettingsCache } from '../services/governance.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_SRC = path.resolve(__dirname, '..');
const BACKEND_ROOT = path.resolve(BACKEND_SRC, '..');

test('Decision 2: allocateRefundAcrossFarmers computes proportional debits capped by produce subtotal', () => {
  // Single farmer: 1000 ETB produce + 150 ETB delivery/fee = 1150 payment
  const singleHalf = allocateRefundAcrossFarmers({
    paymentAmount: 1150,
    cumulativeRefundAmount: 575,
    farmerSubtotals: [{ farmerId: 'f1', subtotal: 1000 }],
  });
  assert.equal(singleHalf.get('f1'), 500);

  const singleFull = allocateRefundAcrossFarmers({
    paymentAmount: 1150,
    cumulativeRefundAmount: 1150,
    farmerSubtotals: [{ farmerId: 'f1', subtotal: 1000 }],
  });
  // Full refund deducts exact earned produce subtotal (never over-deducts shipping/platform commission)
  assert.equal(singleFull.get('f1'), 1000);

  // Multi-farmer: 600 + 400 produce = 1000 (+150 fee = 1150 total payment), 50% refund = 575
  const multiHalf = allocateRefundAcrossFarmers({
    paymentAmount: 1150,
    cumulativeRefundAmount: 575,
    farmerSubtotals: [
      { farmerId: 'farmer-a', subtotal: 600 },
      { farmerId: 'farmer-b', subtotal: 400 },
    ],
  });
  assert.equal(multiHalf.get('farmer-a'), 300);
  assert.equal(multiHalf.get('farmer-b'), 200);

  // Guard: non-positive values yield empty allocations
  assert.equal(
    allocateRefundAcrossFarmers({
      paymentAmount: 0,
      cumulativeRefundAmount: 100,
      farmerSubtotals: [{ farmerId: 'f1', subtotal: 500 }],
    }).size,
    0
  );
});

test('Decision 2: recordRefundDebitsInTx applies incremental deltas without duplicate refund deductions', async () => {
  const insertedEntries: any[] = [];
  const fakeLedgerRows: any[] = [
    {
      id: 'sale-1',
      farmerId: 'farmer-1',
      orderId: 'order-1',
      paymentId: null,
      entryType: 'ORDER_SALE_CREDIT',
      direction: 'CREDIT',
      amount: 1000,
      idempotencyKey: 'sale:order-1:farmer-1',
    },
  ];

  const lockQueries: string[] = [];
  const mockTx: any = {
    $queryRaw: async (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      lockQueries.push(sql);
      return [{ acquired: 1 }];
    },
    orderItem: {
      findMany: async () => [],
    },
    farmerWithdrawal: {
      findMany: async () => [],
    },
    financialLedgerEntry: {
      findMany: async ({ where }: any) => {
        return fakeLedgerRows.filter((r) => r.farmerId === where.farmerId);
      },
      findFirst: async ({ where }: any) => {
        return (
          fakeLedgerRows.find(
            (r) =>
              r.farmerId === where.farmerId &&
              r.entryType === where.entryType &&
              (!where.orderId?.in || where.orderId.in.includes(r.orderId))
          ) || null
        );
      },
      findUnique: async ({ where }: any) => {
        return fakeLedgerRows.find((r) => r.idempotencyKey === where.idempotencyKey) || null;
      },
      aggregate: async ({ where }: any) => {
        const types: string[] = where.entryType?.in || [];
        const sum = fakeLedgerRows
          .filter(
            (r) =>
              r.farmerId === where.farmerId &&
              r.paymentId === where.paymentId &&
              types.includes(r.entryType)
          )
          .reduce((acc, r) => acc + Number(r.amount), 0);
        return { _sum: { amount: sum } };
      },
      create: async ({ data }: any) => {
        const row = { id: `ent-${fakeLedgerRows.length + 1}`, ...data };
        fakeLedgerRows.push(row);
        insertedEntries.push(row);
        return row;
      },
    },
  };

  // First partial refund: 200 of 1000 -> 200 debit
  await FinancialLedgerService.recordRefundDebitsInTx(mockTx, {
    paymentId: 'pay-1',
    paymentAmount: 1000,
    cumulativeRefundAmount: 200,
    refundChunkAmount: 200,
    isFullRefund: false,
    orderIdsForCreditedCheck: ['order-1'],
    farmerShares: [{ farmerId: 'farmer-1', subtotal: 1000 }],
    targetOrderIdForEntry: 'order-1',
    reason: 'Partial damage on tomato crate 1',
  });
  assert.equal(insertedEntries.length, 1);
  assert.equal(insertedEntries[0].amount, 200);
  assert.equal(insertedEntries[0].entryType, 'PARTIAL_REFUND_DEBIT');

  // Retrying same cumulative refund amount must be a complete NO-OP (zero double-deduction)
  await FinancialLedgerService.recordRefundDebitsInTx(mockTx, {
    paymentId: 'pay-1',
    paymentAmount: 1000,
    cumulativeRefundAmount: 200,
    refundChunkAmount: 200,
    isFullRefund: false,
    orderIdsForCreditedCheck: ['order-1'],
    farmerShares: [{ farmerId: 'farmer-1', subtotal: 1000 }],
    targetOrderIdForEntry: 'order-1',
    reason: 'Duplicate retry',
  });
  assert.equal(insertedEntries.length, 1);

  // Second sequential partial refund (+300 => cumulative 500) deducts ONLY the delta (300)
  await FinancialLedgerService.recordRefundDebitsInTx(mockTx, {
    paymentId: 'pay-1',
    paymentAmount: 1000,
    cumulativeRefundAmount: 500,
    refundChunkAmount: 300,
    isFullRefund: false,
    orderIdsForCreditedCheck: ['order-1'],
    farmerShares: [{ farmerId: 'farmer-1', subtotal: 1000 }],
    targetOrderIdForEntry: 'order-1',
    reason: 'Second damaged box',
  });
  assert.equal(insertedEntries.length, 2);
  assert.equal(insertedEntries[1].amount, 300);

  // Pre-delivery order without ORDER_SALE_CREDIT must NOT debit unrelated earnings
  await FinancialLedgerService.recordRefundDebitsInTx(mockTx, {
    paymentId: 'pay-uncredited',
    paymentAmount: 500,
    cumulativeRefundAmount: 500,
    isFullRefund: true,
    orderIdsForCreditedCheck: ['order-uncredited'],
    farmerShares: [{ farmerId: 'farmer-no-credit', subtotal: 500 }],
    targetOrderIdForEntry: 'order-uncredited',
    reason: 'Pre-delivery cancel refund',
  });
  assert.equal(insertedEntries.length, 2);
  assert.ok(
    lockQueries.length > 0 && lockQueries.every((q) => /SELECT\s+1\s+AS\s+acquired\s+FROM\s+pg_advisory_xact_lock/i.test(q)),
    'Advisory lock query selects int4 column from pg_advisory_xact_lock instead of void'
  );
});

test('Decision 1: Admin withdrawal decision requires externalTransferRef on approve and reason on reject', async () => {
  await assert.rejects(
    () =>
      FinancialLedgerService.decideFarmerWithdrawal({
        withdrawalId: 'wd-1',
        decision: 'APPROVE',
        externalTransferRef: '',
        adminId: 'admin-1',
      }),
    /external transfer reference/i
  );

  await assert.rejects(
    () =>
      FinancialLedgerService.decideFarmerWithdrawal({
        withdrawalId: 'wd-1',
        decision: 'REJECT',
        notes: 'no',
        adminId: 'admin-1',
      }),
    /rejection reason/i
  );
});

test('Decision 4: allocateChildOrderShares and parent status rollups remain exact and consistent', () => {
  const shares = allocateChildOrderShares({
    totalProductSubtotal: 1000,
    deliveryFee: 100,
    transportFee: 200,
    loadingFee: 30,
    platformCommission: 50,
    logisticsCommission: 20,
    taxAmount: 150,
    discountAmount: 40,
    farmerSubtotals: [
      { farmerId: 'f1', subtotal: 333.33 },
      { farmerId: 'f2', subtotal: 333.33 },
      { farmerId: 'f3', subtotal: 333.34 },
    ],
  });

  assert.equal(shares.length, 3);
  const sumProducts = Number(shares.reduce((s, c) => s + c.productSubtotal, 0).toFixed(2));
  const sumDelivery = Number(shares.reduce((s, c) => s + c.deliveryFee, 0).toFixed(2));
  const sumTransport = Number(shares.reduce((s, c) => s + c.transportFee, 0).toFixed(2));
  const sumGrand = Number(shares.reduce((s, c) => s + c.totalAmount, 0).toFixed(2));
  assert.equal(sumProducts, 1000);
  assert.equal(sumDelivery, 100);
  assert.equal(sumTransport, 200);
  // 1000 + 100 + 200 + 30 + 50 + 20 + 150 - 40 = 1510
  assert.equal(sumGrand, 1510);

  assert.equal(computeParentOrderRollupStatus(['CONFIRMED', 'CONFIRMED']), 'CONFIRMED');
  assert.equal(computeParentOrderRollupStatus(['CONFIRMED', 'PREPARING']), 'PREPARING');
  assert.equal(computeParentOrderRollupStatus(['READY_FOR_PICKUP', 'IN_TRANSIT']), 'IN_TRANSIT');
  assert.equal(computeParentOrderRollupStatus(['DELIVERED', 'PREPARING']), 'PARTIALLY_DELIVERED');
  assert.equal(computeParentOrderRollupStatus(['DELIVERED', 'CANCELLED']), 'PARTIALLY_DELIVERED');
  assert.equal(computeParentOrderRollupStatus(['DELIVERED', 'DELIVERED']), 'DELIVERED');
  assert.equal(computeParentOrderRollupStatus(['CANCELLED', 'CANCELLED']), 'CANCELLED');
  assert.equal(computeParentOrderRollupStatus(['REFUNDED', 'REFUNDED']), 'REFUNDED');

  assert.equal(
    computeParentPaymentRollupStatus([
      { status: 'DELIVERED', paymentStatus: 'COMPLETED' },
      { status: 'PREPARING', paymentStatus: 'PENDING' },
    ]),
    null
  );
  assert.equal(
    computeParentPaymentRollupStatus([
      { status: 'DELIVERED', paymentStatus: 'COMPLETED' },
      { status: 'CANCELLED', paymentStatus: 'PENDING' },
    ]),
    'COMPLETED'
  );
});

test('Security: requireAuth rejects nonexistent DB user even when NODE_ENV is development', async () => {
  const prevEnv = process.env.NODE_ENV;
  const origFindUnique = prisma.user.findUnique;
  process.env.NODE_ENV = 'development';

  (prisma.user as any).findUnique = async () => null;

  const testApp = express();
  testApp.get('/probe', requireAuth, (req, res) => {
    res.json({ ok: true, auth: req.auth });
  });

  const server = http.createServer(testApp);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const address = server.address() as { port: number };
    const token = jwt.sign({ sub: 'synthetic-nonexistent-id', role: 'ADMIN' }, getJwtSecret(), {
      expiresIn: '1h',
    });
    const res = await fetch(`http://127.0.0.1:${address.port}/probe`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = (await res.json()) as any;
    assert.equal(res.status, 401);
    assert.equal(body?.error?.code, 'ACCOUNT_NOT_FOUND');
  } finally {
    (prisma.user as any).findUnique = origFindUnique;
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Schema, migration, and controller invariants guarantee V1 manual withdrawals & ledger constraints', () => {
  const schemaSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'prisma', 'schema.prisma'), 'utf8');
  const migSrc = fs.readFileSync(
    path.join(
      BACKEND_ROOT,
      'prisma',
      'migrations',
      '20261226_phase6_ledger_withdrawals_child_orders',
      'migration.sql'
    ),
    'utf8'
  );
  const predeploySrc = fs.readFileSync(path.join(BACKEND_ROOT, 'scripts', 'predeploy-db.mjs'), 'utf8');
  const farmerCtrl = fs.readFileSync(path.join(BACKEND_SRC, 'controllers', 'farmer.controller.ts'), 'utf8');
  const ledgerSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'financial-ledger.service.ts'), 'utf8');

  assert.match(schemaSrc, /model FinancialLedgerEntry/);
  assert.match(schemaSrc, /parentOrderId\s+String\?/);
  assert.match(schemaSrc, /status\s+FarmerWithdrawalStatus @default\(PENDING\)/);
  assert.match(migSrc, /ALTER COLUMN "status" SET DEFAULT 'PENDING'/);
  assert.match(migSrc, /financial_ledger_entries_amount_positive/);
  assert.match(predeploySrc, /20261226_phase6_ledger_withdrawals_child_orders\/migration\.sql/);
  const withdrawalHandler = farmerCtrl.slice(
    farmerCtrl.indexOf('export async function requestFarmerWithdrawal'),
    farmerCtrl.indexOf('export async function getFarmerDeliveries')
  );
  assert.match(withdrawalHandler, /FinancialLedgerService\.createPendingWithdrawal/);
  assert.equal(withdrawalHandler.includes("status: 'COMPLETED'"), false);
  assert.match(ledgerSrc, /SELECT 1 AS acquired FROM pg_advisory_xact_lock/);
  assert.doesNotMatch(ledgerSrc, /tx\.\$queryRaw`SELECT pg_advisory_xact_lock/);
});

test('Checkout Delivery Toggle: requiresDelivery=false waives deliveryFee, skips dispatch, and enables farmer self-pickup completion', async () => {
  const origPricingRuleFindMany = (prisma.pricingRule as any).findMany;
  const origSettingsFindUnique = (prisma.platformSettings as any).findUnique;
  const origSettingsUpsert = (prisma.platformSettings as any).upsert;
  invalidateSettingsCache();
  (prisma.pricingRule as any).findMany = async () => [];
  (prisma.platformSettings as any).findUnique = async () => null;
  (prisma.platformSettings as any).upsert = async () => ({ id: 'default' });

  try {
    const pickupPricing = await calculateOrderPricingBreakdown({
      items: [{ subtotal: 1000 }],
      fulfillmentType: 'LOCAL_DELIVERY',
      requiresDelivery: false,
    });
    assert.equal(pickupPricing.deliveryFee, 0);
    assert.equal(pickupPricing.productSubtotal, 1000);
    assert.equal(
      pickupPricing.totalAmount,
      Number(
        (
          pickupPricing.productSubtotal +
          pickupPricing.deliveryFee +
          pickupPricing.platformCommission +
          pickupPricing.taxAmount -
          pickupPricing.discountAmount
        ).toFixed(2)
      )
    );

    const deliveryPricing = await calculateOrderPricingBreakdown({
      items: [{ subtotal: 1000 }],
      fulfillmentType: 'LOCAL_DELIVERY',
      requiresDelivery: true,
    });
    assert.ok(deliveryPricing.deliveryFee > 0, 'Expected positive deliveryFee when requiresDelivery=true');
  } finally {
    (prisma.pricingRule as any).findMany = origPricingRuleFindMany;
    (prisma.platformSettings as any).findUnique = origSettingsFindUnique;
    (prisma.platformSettings as any).upsert = origSettingsUpsert;
    invalidateSettingsCache();
  }

  const schemaSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'prisma', 'schema.prisma'), 'utf8');
  const predeploySrc = fs.readFileSync(path.join(BACKEND_ROOT, 'scripts', 'predeploy-db.mjs'), 'utf8');
  const migSrc = fs.readFileSync(
    path.join(BACKEND_ROOT, 'prisma', 'migrations', '20270101_add_order_requires_delivery', 'migration.sql'),
    'utf8'
  );
  const dispatchSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'dispatch.service.ts'), 'utf8');
  const buyerServiceSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'buyer.service.ts'), 'utf8');
  const paymentServiceSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'payment.service.ts'), 'utf8');
  const farmerCtrlSrc = fs.readFileSync(path.join(BACKEND_SRC, 'controllers', 'farmer.controller.ts'), 'utf8');

  assert.match(schemaSrc, /requiresDelivery\s+Boolean\s+@default\(true\)/);
  assert.match(migSrc, /ADD COLUMN IF NOT EXISTS "requiresDelivery" BOOLEAN NOT NULL DEFAULT true/);
  assert.match(predeploySrc, /20270101_add_order_requires_delivery\/migration\.sql/);
  assert.match(dispatchSrc, /requiresDelivery === false/);
  assert.match(buyerServiceSrc, /requiresDelivery/);
  assert.match(paymentServiceSrc, /requiresDelivery === false/);
  assert.match(farmerCtrlSrc, /READY_FOR_PICKUP/);
  assert.match(farmerCtrlSrc, /requiresDelivery/);
});
