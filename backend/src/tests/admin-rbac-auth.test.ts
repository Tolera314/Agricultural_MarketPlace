import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';

process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/agrimarket_offline_test';

import app from '../app.js';
import prisma from '../config/prisma.js';
import {
  ADMIN_PERMISSIONS,
  SUPERADMIN_PERMISSIONS,
  getEffectivePermissions,
  hasPermission,
  sanitizeAdminPermissionOverrides,
} from '../config/permissions.js';
import { getJwtSecret, requireAuth, requirePermission } from '../middleware/requireAuth.js';
import { AdminService } from '../services/admin.service.js';
import { loginUser, rotateRefreshToken } from '../services/auth.service.js';
import { runWithRequestMeta } from '../utils/requestMeta.js';
import bcrypt from 'bcryptjs';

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

function makeSignedToken(payload: Record<string, unknown>): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '15m' });
}

async function httpRequest(
  server: http.Server,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: unknown
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const addr = server.address() as { port: number };
    const rawBody = body !== undefined ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(rawBody ? { 'Content-Length': String(Buffer.byteLength(rawBody)) } : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 500, body: data ? JSON.parse(data) : null });
          } catch {
            resolve({ status: res.statusCode || 500, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (rawBody) req.write(rawBody);
    req.end();
  });
}

test('RBAC-001: Least-privilege matrix isolates marketplace roles and blocks privilege escalation in adminPermissions JSON', () => {
  for (const role of ['FARMER', 'BUYER', 'DELIVERY_WORKER']) {
    const perms = getEffectivePermissions(role);
    assert.ok(perms.length > 0);
    for (const adminPerm of ADMIN_PERMISSIONS) {
      assert.equal(hasPermission(role, null, adminPerm), false);
    }
    for (const superPerm of SUPERADMIN_PERMISSIONS) {
      assert.equal(hasPermission(role, null, superPerm), false);
    }
  }

  // Attempting to smuggle superadmin permissions into ADMIN JSON overrides must be stripped
  const sanitized = sanitizeAdminPermissionOverrides([
    'admin:dashboard:read',
    'superadmin:admins:manage',
    'superadmin:financials:adjust',
    'invalid:perm',
  ]);
  assert.deepEqual(sanitized, ['admin:dashboard:read']);
  assert.equal(hasPermission('ADMIN', ['superadmin:admins:manage'], 'superadmin:admins:manage'), false);
  assert.equal(hasPermission('ADMIN', ['admin:dashboard:read'], 'admin:users:manage'), false);
  assert.equal(hasPermission('SUPERADMIN', null, 'superadmin:financials:adjust'), true);
});

test('RBAC-002: requirePermission enforces 401 when unauthenticated and 403 when permission missing', () => {
  const mw = requirePermission('admin:users:manage');

  // Unauthenticated
  const unauth = createMockResponse();
  let nextCalled = false;
  mw({} as Request, unauth.res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(unauth.state.statusCode, 401);

  // Restricted ADMIN without admin:users:manage
  const denied = createMockResponse();
  mw(
    {
      auth: {
        sub: 'admin-1',
        role: 'ADMIN',
        adminPermissions: ['admin:dashboard:read'],
      },
    } as unknown as Request,
    denied.res,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(denied.state.statusCode, 403);
  assert.equal(denied.state.body?.error?.code, 'FORBIDDEN_PERMISSION');

  // Authorized ADMIN
  const allowed = createMockResponse();
  let allowedNext = false;
  mw(
    {
      auth: {
        sub: 'admin-2',
        role: 'ADMIN',
        adminPermissions: ['admin:users:manage'],
      },
    } as unknown as Request,
    allowed.res,
    () => {
      allowedNext = true;
    }
  );
  assert.equal(allowedNext, true);
});

test('RBAC-003: HTTP route guards enforce 401, role barriers, DB-backed adminPermissions, and SuperAdmin-only pricing mutations', async () => {
  const origFindUnique = prisma.user.findUnique;
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    (prisma.user as any).findUnique = async ({ where }: any) => {
      if (where?.id === 'restricted-admin') {
        return {
          isActive: true,
          tokenVersion: 1,
          role: 'ADMIN',
          adminPermissions: ['admin:dashboard:read'],
        };
      }
      if (where?.id === 'standard-admin') {
        return {
          isActive: true,
          tokenVersion: 1,
          role: 'ADMIN',
          adminPermissions: null,
        };
      }
      if (where?.id === 'farmer-user') {
        return {
          isActive: true,
          tokenVersion: 1,
          role: 'FARMER',
          adminPermissions: null,
        };
      }
      return null;
    };

    // 1. Unauthenticated blocked
    const noAuth = await httpRequest(server, 'GET', '/api/admin/dashboard');
    assert.equal(noAuth.status, 401);

    // 2. FARMER blocked from admin routes
    const farmerToken = makeSignedToken({ sub: 'farmer-user', role: 'FARMER', tokenVersion: 1 });
    const farmerRes = await httpRequest(server, 'GET', '/api/admin/dashboard', {
      Authorization: `Bearer ${farmerToken}`,
    });
    assert.equal(farmerRes.status, 403);

    // 3. Ordinary ADMIN blocked from SuperAdmin routes even with tampered JWT claims
    const tamperedAdminToken = makeSignedToken({
      sub: 'standard-admin',
      role: 'ADMIN',
      tokenVersion: 1,
      adminPermissions: ['superadmin:admins:manage'],
      permissions: ['superadmin:admins:manage'],
    });
    const superRouteRes = await httpRequest(server, 'GET', '/api/superadmin/security', {
      Authorization: `Bearer ${tamperedAdminToken}`,
    });
    assert.equal(superRouteRes.status, 403);

    // 4. Ordinary ADMIN blocked from mutating global pricing rules via /api/admin/settings/pricing-rules/:id
    const pricingMutationRes = await httpRequest(
      server,
      'PATCH',
      '/api/admin/settings/pricing-rules/rule-1',
      { Authorization: `Bearer ${tamperedAdminToken}` },
      { value: 12, isActive: true }
    );
    assert.equal(pricingMutationRes.status, 403);

    // 5. Restricted ADMIN without admin:farmers:verify receives 403 FORBIDDEN_PERMISSION on /api/admin/farmers
    const restrictedAdminToken = makeSignedToken({
      sub: 'restricted-admin',
      role: 'ADMIN',
      tokenVersion: 1,
      permissions: ['admin:farmers:verify'], // tampered JWT claim must be ignored!
    });
    const deniedFarmers = await httpRequest(server, 'GET', '/api/admin/farmers', {
      Authorization: `Bearer ${restrictedAdminToken}`,
    });
    assert.equal(deniedFarmers.status, 403);
    assert.equal(deniedFarmers.body?.error?.code, 'FORBIDDEN_PERMISSION');
  } finally {
    (prisma.user as any).findUnique = origFindUnique;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('RBAC-004: requireAuth strips tampered permissions on synthetic tokens and rejects deactivated accounts', async () => {
  const origFindUnique = prisma.user.findUnique;
  try {
    (prisma.user as any).findUnique = async ({ where }: any) => {
      if (where?.id === 'inactive-admin') {
        return { isActive: false, tokenVersion: 1, role: 'ADMIN', adminPermissions: null };
      }
      return null;
    };

    const synthToken = makeSignedToken({
      sub: 'synthetic-id',
      role: 'BUYER',
      adminPermissions: ['superadmin:admins:manage'],
      permissions: ['superadmin:admins:manage'],
    });
    const req1 = { headers: { authorization: `Bearer ${synthToken}` } } as unknown as Request;
    const res1 = createMockResponse();
    let passed = false;
    await requireAuth(req1, res1.res, () => {
      passed = true;
    });
    assert.equal(passed, true);
    assert.equal(req1.auth?.adminPermissions, undefined);
    assert.ok(!req1.auth?.permissions?.includes('superadmin:admins:manage'));

    const inactiveToken = makeSignedToken({ sub: 'inactive-admin', role: 'ADMIN', tokenVersion: 1 });
    const req2 = { headers: { authorization: `Bearer ${inactiveToken}` } } as unknown as Request;
    const res2 = createMockResponse();
    let passed2 = false;
    await requireAuth(req2, res2.res, () => {
      passed2 = true;
    });
    assert.equal(passed2, false);
    assert.equal(res2.state.statusCode, 401);
  } finally {
    (prisma.user as any).findUnique = origFindUnique;
  }
});

test('VAL-001: updateProductStatus rejects invalid statuses and updatePricingRule enforces percentage bounds', async () => {
  await assert.rejects(
    () => AdminService.updateProductStatus('prod-1', 'NOT_A_STATUS' as any, 'test', 'admin-1'),
    (err: any) => err.statusCode === 400
  );

  await assert.rejects(
    () => AdminService.updatePricingRule('rule-1', -5, true, 'super-1'),
    (err: any) => err.statusCode === 400
  );

  const origFindRule = prisma.pricingRule.findUnique;
  try {
    (prisma.pricingRule as any).findUnique = async () => ({
      id: 'rule-1',
      type: 'COMMISSION_PERCENTAGE',
      value: 5,
      isActive: true,
    });
    await assert.rejects(
      () => AdminService.updatePricingRule('rule-1', 120, true, 'super-1'),
      (err: any) => err.statusCode === 400
    );
  } finally {
    (prisma.pricingRule as any).findUnique = origFindRule;
  }
});

test('AUD-001: Authentication events record security audit logs with request IP and User-Agent metadata', async () => {
  const origUserFindFirst = prisma.user.findFirst;
  const origRefreshFindUnique = prisma.refreshToken.findUnique;
  const origRefreshUpdateMany = prisma.refreshToken.updateMany;
  const origRefreshCreate = prisma.refreshToken.create;
  const origAuditCreate = prisma.auditLog.create;

  const auditCalls: any[] = [];
  const passwordHash = await bcrypt.hash('StrongPass#2026', 4);

  try {
    (prisma.auditLog as any).create = async ({ data }: any) => {
      auditCalls.push(data);
      return { id: `audit-${auditCalls.length}`, ...data };
    };
    (prisma.refreshToken as any).create = async () => ({ id: 'rt-1' });
    (prisma.user as any).findFirst = async () => ({
      id: 'user-auth-1',
      fullName: 'Audit Admin',
      phone: '+251911000001',
      email: 'audit-admin@agrimarket.et',
      role: 'ADMIN',
      isActive: true,
      isVerified: true,
      tokenVersion: 1,
      passwordHash,
      adminPermissions: null,
      userProfile: null,
    });

    await runWithRequestMeta({ ipAddress: '203.0.113.45', userAgent: 'AuditBrowser/1.0' }, async () => {
      // Failed password login -> SECURITY_EVENT
      await assert.rejects(() => loginUser('+251911000001', 'WrongPassword!1'));

      // Successful password login -> LOGIN
      const ok = await loginUser('+251911000001', 'StrongPass#2026');
      assert.ok(ok.accessToken);
      assert.ok(Array.isArray(ok.user.permissions));
    });

    // Token reuse detection -> SECURITY_EVENT
    (prisma.refreshToken as any).findUnique = async () => ({
      id: 'rt-old',
      userId: 'user-auth-1',
      family: 'fam-1',
      isRevoked: true,
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
      user: {},
    });
    (prisma.refreshToken as any).updateMany = async () => ({ count: 2 });

    await assert.rejects(() =>
      rotateRefreshToken('raw-reused-token', { ipAddress: '198.51.100.9', userAgent: 'Attacker/2.0' })
    );

    assert.equal(auditCalls.length, 3);
    assert.equal(auditCalls[0].action, 'SECURITY_EVENT');
    assert.equal(auditCalls[0].ipAddress, '203.0.113.45');
    assert.equal(auditCalls[1].action, 'LOGIN');
    assert.equal(auditCalls[1].userAgent, 'AuditBrowser/1.0');
    assert.equal(auditCalls[2].action, 'SECURITY_EVENT');
    assert.equal(auditCalls[2].entityType, 'RefreshToken');
    assert.equal(auditCalls[2].ipAddress, '198.51.100.9');
  } finally {
    (prisma.user as any).findFirst = origUserFindFirst;
    (prisma.refreshToken as any).findUnique = origRefreshFindUnique;
    (prisma.refreshToken as any).updateMany = origRefreshUpdateMany;
    (prisma.refreshToken as any).create = origRefreshCreate;
    (prisma.auditLog as any).create = origAuditCreate;
  }
});
