import app from '../app.js';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';

const JWT_SECRET = process.env.JWT_SECRET || 'changeme_dev_secret';

type JsonValue = string | number | boolean | null | JsonObject | JsonValue[];
type JsonObject = { [key: string]: JsonValue };

function asJsonObject(value: unknown, label: string): JsonObject {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be a JSON object`);
  }
  return value as JsonObject;
}

function asJsonArray(value: unknown, label: string): JsonValue[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be a JSON array`);
  }
  return value;
}

function asJsonNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number`);
  }
  return value;
}

function asJsonString(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be a string`);
  }
  return value;
}

async function readJsonObject(response: Response, label: string): Promise<JsonObject> {
  return asJsonObject(await response.json(), label);
}

async function runSuperadminTests() {
  console.log('🧪 Starting Superadmin RBAC & Governance Test Suite...');

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as any;
  const baseUrl = `http://localhost:${address.port}`;

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      failed++;
    }
  }

  let tempAdminId: string | null = null;
  let tempBuyerId: string | null = null;

  try {
    // 1. Fetch SuperAdmin user
    const superadminUser = await prisma.user.findUnique({
      where: { phone: '+251911223344' },
    });
    assert(!!superadminUser, 'SuperAdmin user exists in database');
    assert(superadminUser?.role === 'SUPERADMIN', 'SuperAdmin has role=SUPERADMIN');

    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const ordinaryAdmin = await prisma.user.create({
      data: {
        fullName: 'Superadmin Test Ordinary Admin',
        phone: `+251992${Math.floor(100000 + Math.random() * 900000)}`,
        email: `superadmin.test.admin.${suffix}@agrimarket.local`,
        role: 'ADMIN',
        isActive: true,
        isVerified: true,
      },
    });
    tempAdminId = ordinaryAdmin.id;

    const ordinaryBuyer = await prisma.user.create({
      data: {
        fullName: 'Superadmin Test Buyer',
        phone: `+251993${Math.floor(100000 + Math.random() * 900000)}`,
        email: `superadmin.test.buyer.${suffix}@agrimarket.local`,
        role: 'BUYER',
        isActive: true,
        isVerified: true,
      },
    });
    tempBuyerId = ordinaryBuyer.id;

    // 2. Tokens
    const superadminToken = jwt.sign(
      { sub: superadminUser!.id, role: 'SUPERADMIN', tokenVersion: superadminUser!.tokenVersion },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    const adminToken = jwt.sign(
      { sub: ordinaryAdmin.id, role: 'ADMIN', tokenVersion: ordinaryAdmin.tokenVersion },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    const buyerToken = jwt.sign(
      { sub: ordinaryBuyer.id, role: 'BUYER', tokenVersion: ordinaryBuyer.tokenVersion },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    // ─── Test 1: Authentication enforcement (401) ───
    const unauthRes = await fetch(`${baseUrl}/api/superadmin/dashboard`);
    assert(unauthRes.status === 401, 'Unauthenticated request to /api/superadmin/dashboard returns 401');

    // ─── Test 2: Role boundary: ordinary ADMIN cannot access Superadmin (403) ───
    const adminForbiddenRes = await fetch(`${baseUrl}/api/superadmin/dashboard`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(adminForbiddenRes.status === 403, 'Ordinary ADMIN role is rejected with 403 Forbidden');

    // ─── Test 3: Role boundary: BUYER cannot access Superadmin (403) ───
    const buyerForbiddenRes = await fetch(`${baseUrl}/api/superadmin/settings`, {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    assert(buyerForbiddenRes.status === 403, 'BUYER role is rejected with 403 Forbidden');

    // ─── Test 4: Dashboard Overview returns 200 with platform growth & metrics ───
    const dashRes = await fetch(`${baseUrl}/api/superadmin/dashboard?period=30d`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(dashRes.status === 200, 'Superadmin Dashboard returns 200 OK');
    const dashData = asJsonObject((await readJsonObject(dashRes, 'Dashboard response')).data, 'Dashboard data');
    const metrics = asJsonObject(dashData.metrics, 'Dashboard metrics');
    assert(asJsonNumber(metrics.totalUsers, 'Total users') > 0, 'Total users count is positive');
    assert(asJsonNumber(metrics.totalFarmers, 'Total farmers') > 0, 'Total farmers count is positive');
    assert(asJsonNumber(metrics.totalBuyers, 'Total buyers') > 0, 'Total buyers count is positive');
    assert(asJsonArray(dashData.platformGrowth, 'Platform growth').length === 4, 'Platform growth contains 4 week intervals');
    assert(Array.isArray(dashData.cityTradeOverview), 'City trade overview is an array');
    assert(Array.isArray(dashData.recentActivities), 'Recent activities is an array');

    // ─── Test 5: Users list and filtering ───
    const usersRes = await fetch(`${baseUrl}/api/superadmin/users?limit=10`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(usersRes.status === 200, 'Superadmin Users endpoint returns 200 OK');
    const usersData = asJsonObject((await readJsonObject(usersRes, 'Users response')).data, 'Users data');
    const pagination = asJsonObject(usersData.pagination, 'Users pagination');
    assert(Array.isArray(usersData.users), 'Users data is an array');
    assert(asJsonNumber(pagination.total, 'Users total') > 0, 'User pagination returns total count');

    // ─── Test 6: Settings read & update ───
    const getSettingsRes = await fetch(`${baseUrl}/api/superadmin/settings`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(getSettingsRes.status === 200, 'Superadmin Settings GET returns 200 OK');
    const settingsData = asJsonObject((await readJsonObject(getSettingsRes, 'Settings response')).data, 'Settings data');
    const platformSettings = asJsonObject(settingsData.platform, 'Platform settings');
    assert(asJsonString(platformSettings.currency, 'Platform currency') === 'ETB', 'Settings currency is ETB');

    const patchSettingsRes = await fetch(`${baseUrl}/api/superadmin/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superadminToken}`,
      },
      body: JSON.stringify({
        patch: {
          limits: { localMaxOrderValue: 60000 },
        },
        reason: 'Automated test updating limit',
      }),
    });
    assert(patchSettingsRes.status === 200, 'Superadmin Settings PATCH returns 200 OK');
    const patchData = asJsonObject((await readJsonObject(patchSettingsRes, 'Settings update response')).data, 'Settings update data');
    const updatedLimits = asJsonObject(patchData.limits, 'Updated platform limits');
    assert(asJsonNumber(updatedLimits.localMaxOrderValue, 'Local maximum order value') === 60000, 'Updated limit is persisted');

    const dbSettingsRow = await prisma.platformSettings.findUnique({ where: { id: 'default' } });
    assert(
      Number(dbSettingsRow?.localMaxOrderValue) === 60000,
      'PlatformSettings record persisted cleanly inside PostgreSQL (not JSON)'
    );

    // Restore default limit cleanly
    await fetch(`${baseUrl}/api/superadmin/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superadminToken}`,
      },
      body: JSON.stringify({
        patch: { limits: { localMaxOrderValue: 50000 } },
        reason: 'Restore baseline limit after persistence check',
      }),
    });

    // ─── Test 7: Regions & Markets ───
    const marketsRes = await fetch(`${baseUrl}/api/superadmin/markets`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(marketsRes.status === 200, 'Superadmin Markets GET returns 200 OK');
    const marketsData = asJsonObject((await readJsonObject(marketsRes, 'Markets response')).data, 'Markets data');
    assert(Array.isArray(marketsData.markets), 'Markets data is an array');
    assert(Array.isArray(marketsData.cities), 'Cities data is an array');

    // ─── Test 8: Intercity Routes ───
    const routesRes = await fetch(`${baseUrl}/api/superadmin/routes`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(routesRes.status === 200, 'Superadmin Routes GET returns 200 OK');
    const routesData = asJsonObject((await readJsonObject(routesRes, 'Routes response')).data, 'Routes data');
    assert(Array.isArray(routesData.routes), 'Routes list is an array');

    // ─── Test 9: Commissions & Pricing Rules ───
    const commRes = await fetch(`${baseUrl}/api/superadmin/commissions`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(commRes.status === 200, 'Superadmin Commissions GET returns 200 OK');
    const commData = (await readJsonObject(commRes, 'Commissions response')).data;
    assert(Array.isArray(commData), 'Pricing rules is an array');

    // ─── Test 10: Reports & Analytics ───
    const repRes = await fetch(`${baseUrl}/api/superadmin/reports?period=30d`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(repRes.status === 200, 'Superadmin Reports GET returns 200 OK');
    const reportData = asJsonObject((await readJsonObject(repRes, 'Reports response')).data, 'Reports data');
    const reportFinancials = asJsonObject(reportData.financials, 'Report financials');
    assert(asJsonNumber(reportFinancials.grossVolume, 'Gross volume') >= 0, 'Reports gross volume is non-negative');
    assert(Array.isArray(reportData.userDistribution), 'User distribution breakdown exists');

    // ─── Test 11: Audit Logs ───
    const auditRes = await fetch(`${baseUrl}/api/superadmin/audit-logs?limit=5`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(auditRes.status === 200, 'Superadmin Audit Logs GET returns 200 OK');
    const auditData = asJsonObject((await readJsonObject(auditRes, 'Audit logs response')).data, 'Audit logs data');
    assert(Array.isArray(auditData.logs), 'Audit logs data is an array');

    // ─── Test 12: Security Overview ───
    const secRes = await fetch(`${baseUrl}/api/superadmin/security`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(secRes.status === 200, 'Superadmin Security Overview returns 200 OK');
    const securityData = asJsonObject((await readJsonObject(secRes, 'Security response')).data, 'Security data');
    const securityPosture = asJsonObject(securityData.posture, 'Security posture');
    assert(asJsonNumber(securityPosture.superadminCount, 'Superadmin count') >= 1, 'Security posture reports at least 1 superadmin');

    // ─── Test 13: Database Health & Backup Snapshot ───
    const healthRes = await fetch(`${baseUrl}/api/superadmin/backup/health`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(healthRes.status === 200, 'Superadmin Database Health returns 200 OK');
    const healthData = asJsonObject((await readJsonObject(healthRes, 'Database health response')).data, 'Database health data');
    assert(asJsonString(healthData.status, 'Database status') === 'HEALTHY', 'Database status is HEALTHY');
    assert(asJsonNumber(healthData.connectionLatencyMs, 'Database connection latency') >= 0, 'Connection latency is recorded');

    const backupRes = await fetch(`${baseUrl}/api/superadmin/backup/snapshot`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(backupRes.status === 200, 'Superadmin Backup Snapshot trigger returns 200 OK');
    const backupData = asJsonObject((await readJsonObject(backupRes, 'Backup response')).data, 'Backup data');
    assert(asJsonString(backupData.status, 'Backup status') === 'COMPLETED', 'Backup snapshot status is COMPLETED');

    // ─── Test 14: Safeguard: Cannot deactivate or demote last active Superadmin ───
    // Selamawit Assefa is the sole active superadmin in this test run
    const deactivateSoleSuperadminRes = await fetch(`${baseUrl}/api/superadmin/users/${superadminUser!.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superadminToken}`,
      },
      body: JSON.stringify({
        isActive: false,
        reason: 'Should fail safeguard check',
      }),
    });
    assert(
      deactivateSoleSuperadminRes.status === 400,
      'Safeguard protects sole active Superadmin from deactivation (400)'
    );

    // ─── Test 15: Superadmin Media Library Picker API & Privacy Boundary ───
    const mediaForbiddenRes = await fetch(`${baseUrl}/api/superadmin/media`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(mediaForbiddenRes.status === 403, 'Ordinary ADMIN cannot access Superadmin media library (403)');

    const mediaRes = await fetch(`${baseUrl}/api/superadmin/media?folder=all`, {
      headers: { Authorization: `Bearer ${superadminToken}` },
    });
    assert(mediaRes.status === 200, 'Superadmin Media Library returns 200 OK');
    const mediaItems = asJsonArray((await readJsonObject(mediaRes, 'Media response')).data, 'Media items');
    assert(
      mediaItems.every((item) => {
        const obj = asJsonObject(item, 'Media item');
        return !String(obj.publicId || '').includes('/documents/');
      }),
      'Superadmin Media Library excludes private KYC documents folder'
    );

    console.log(`\n📋 Superadmin Suite Results: ${passed} passed, ${failed} failed.`);
  } catch (err) {
    console.error('Test execution error:', err);
    failed++;
  } finally {
    const deleteIds = [tempAdminId, tempBuyerId].filter(Boolean) as string[];
    if (deleteIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: deleteIds } } }).catch(() => {});
    }
    server.close();
    await prisma.$disconnect();
    if (failed > 0) process.exit(1);
  }
}

runSuperadminTests();

