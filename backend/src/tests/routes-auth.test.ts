/**
 * Comprehensive Integration Test Suite: Route Protection, RBAC, and Authentication Enforcement
 * ==============================================================================================
 * Tests:
 * 1. Anonymous Request Rejection (401 across Admin, Superadmin, Worker, Buyer, Onboarding, Location)
 * 2. Role-Based Access Control (403 Forbidden across cross-role operations)
 * 3. Strict Superadmin Privilege Gate (Ordinary Admin cannot access Superadmin endpoints)
 * 4. Token Validation & Tamper Rejection (Garbage tokens, expired tokens)
 * 5. Cookie-Based Access Token Extraction (Cookie header authentication fallback)
 * 6. Production Dev Bypass Hardening (Bypass header strictly ignored when disabled)
 * 7. Open Redirect Prevention (Sanitizing safe redirect destinations)
 */

import http from 'http';
import jwt from 'jsonwebtoken';
import app from '../app.js';
import prisma from '../config/prisma.js';

const JWT_SECRET = process.env.JWT_SECRET || 'changeme_dev_secret';

function makeToken(userId: string, role: string, expiresIn: any = '1h'): string {
  return jwt.sign({ sub: userId, role }, JWT_SECRET, { expiresIn });
}

function makeRequest(
  server: http.Server,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: any
): Promise<{ status: number; body: any; setCookies: string[] }> {
  return new Promise((resolve, reject) => {
    const address = server.address() as { port: number };
    const payload = body ? JSON.stringify(body) : undefined;

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: address.port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          const rawSetCookies = res.headers['set-cookie'];
          const setCookies = Array.isArray(rawSetCookies) ? rawSetCookies : rawSetCookies ? [rawSetCookies] : [];
          resolve({ status: res.statusCode || 500, body: parsed, setCookies });
        });
      }
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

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

// Redirect sanitization test helper matching frontend middleware
function sanitizeRedirect(pathname: string, search = ''): string {
  if (pathname.startsWith('/') && !pathname.startsWith('//') && !pathname.startsWith('/\\') && !pathname.includes('://')) {
    return pathname + (search || '');
  }
  return '/dashboard';
}

async function runRouteProtectionTests() {
  console.log('\n🛡️  Starting Route Protection, RBAC & CI/CD Security Test Suite...\n');

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  // Create real DB test actors (requireAuth fails closed for nonexistent users)
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const [buyerUser, farmerUser, workerUser, adminUser, superadminUser] = await Promise.all([
    prisma.user.create({
      data: {
        fullName: 'Route Test Buyer',
        phone: `+251941${Math.floor(100000 + Math.random() * 900000)}`,
        email: `routes.buyer.${suffix}@agrimarket.local`,
        role: 'BUYER',
        isActive: true,
        isVerified: true,
      },
    }),
    prisma.user.create({
      data: {
        fullName: 'Route Test Farmer',
        phone: `+251942${Math.floor(100000 + Math.random() * 900000)}`,
        email: `routes.farmer.${suffix}@agrimarket.local`,
        role: 'FARMER',
        isActive: true,
        isVerified: true,
      },
    }),
    prisma.user.create({
      data: {
        fullName: 'Route Test Worker',
        phone: `+251943${Math.floor(100000 + Math.random() * 900000)}`,
        email: `routes.worker.${suffix}@agrimarket.local`,
        role: 'DELIVERY_WORKER',
        isActive: true,
        isVerified: true,
      },
    }),
    prisma.user.create({
      data: {
        fullName: 'Route Test Admin',
        phone: `+251944${Math.floor(100000 + Math.random() * 900000)}`,
        email: `routes.admin.${suffix}@agrimarket.local`,
        role: 'ADMIN',
        isActive: true,
        isVerified: true,
      },
    }),
    prisma.user.create({
      data: {
        fullName: 'Route Test SuperAdmin',
        phone: `+251945${Math.floor(100000 + Math.random() * 900000)}`,
        email: `routes.super.${suffix}@agrimarket.local`,
        role: 'SUPERADMIN',
        isActive: true,
        isVerified: true,
      },
    }),
  ]);

  const buyerId = buyerUser.id;
  const farmerId = farmerUser.id;
  const workerId = workerUser.id;
  const adminId = adminUser.id;
  const superadminId = superadminUser.id;

  const buyerToken = makeToken(buyerId, 'BUYER');
  const farmerToken = makeToken(farmerId, 'FARMER');
  const workerToken = makeToken(workerId, 'DELIVERY_WORKER');
  const adminToken = makeToken(adminId, 'ADMIN');
  const superadminToken = makeToken(superadminId, 'SUPERADMIN');

  try {
    // =========================================================================
    // 1. ANONYMOUS ACCESS REJECTION (401 across all sensitive endpoints)
    // =========================================================================
    console.log('--- 1. Anonymous Access Rejection (401) ---');

    const unauthAdmin = await makeRequest(server, 'GET', '/api/admin/dashboard');
    assert(unauthAdmin.status === 401, 'Rejects unauthenticated GET /api/admin/dashboard with 401');

    const unauthSuperadmin = await makeRequest(server, 'GET', '/api/superadmin/dashboard');
    assert(unauthSuperadmin.status === 401, 'Rejects unauthenticated GET /api/superadmin/dashboard with 401');

    const unauthWorker = await makeRequest(server, 'GET', '/api/worker/deliveries');
    assert(unauthWorker.status === 401, 'Rejects unauthenticated GET /api/worker/deliveries with 401');

    const unauthBuyerOrders = await makeRequest(server, 'GET', '/api/buyer/orders');
    assert(unauthBuyerOrders.status === 401, 'Rejects unauthenticated GET /api/buyer/orders with 401');

    const unauthCreateOrder = await makeRequest(server, 'POST', '/api/buyer/orders', {}, { listingId: 'any' });
    assert(unauthCreateOrder.status === 401, 'Rejects unauthenticated POST /api/buyer/orders with 401');

    const unauthOnboarding = await makeRequest(server, 'GET', '/api/onboarding/status');
    assert(unauthOnboarding.status === 401, 'Rejects unauthenticated GET /api/onboarding/status with 401');

    const unauthLocation = await makeRequest(server, 'POST', '/api/location/share', {}, { latitude: 9.0, longitude: 38.7 });
    assert(unauthLocation.status === 401, 'Rejects unauthenticated POST /api/location/share with 401');

    // =========================================================================
    // 2. ROLE-BASED ACCESS CONTROL (403 Forbidden across cross-role operations)
    // =========================================================================
    console.log('\n--- 2. Role-Based Access Control (403 Forbidden) ---');

    // Buyer trying to access Admin
    const buyerToAdmin = await makeRequest(server, 'GET', '/api/admin/dashboard', {
      Authorization: `Bearer ${buyerToken}`,
    });
    assert(buyerToAdmin.status === 403, 'Rejects BUYER attempting to access /api/admin/dashboard with 403 Forbidden');
    assert(buyerToAdmin.body?.error?.code === 'FORBIDDEN_ROLE', 'Returns error code FORBIDDEN_ROLE');

    // Buyer trying to access Worker deliveries
    const buyerToWorker = await makeRequest(server, 'GET', '/api/worker/deliveries', {
      Authorization: `Bearer ${buyerToken}`,
    });
    assert(buyerToWorker.status === 403, 'Rejects BUYER attempting to access /api/worker/deliveries with 403 Forbidden');

    // Farmer trying to access SuperAdmin governance
    const farmerToSuper = await makeRequest(server, 'GET', '/api/superadmin/dashboard', {
      Authorization: `Bearer ${farmerToken}`,
    });
    assert(farmerToSuper.status === 403, 'Rejects FARMER attempting to access /api/superadmin/dashboard with 403 Forbidden');

    // Delivery Worker trying to perform Buyer checkout
    const workerToOrder = await makeRequest(server, 'POST', '/api/buyer/orders', {
      Authorization: `Bearer ${workerToken}`,
    }, { items: [] });
    assert(workerToOrder.status === 403, 'Rejects DELIVERY_WORKER attempting to access /api/buyer/orders with 403 Forbidden');

    // =========================================================================
    // 3. STRICT SUPERADMIN PRIVILEGE GATE
    // =========================================================================
    console.log('\n--- 3. Strict Superadmin Privilege Gate ---');

    // Ordinary ADMIN trying to access SuperAdmin endpoints
    const adminToSuper = await makeRequest(server, 'GET', '/api/superadmin/dashboard', {
      Authorization: `Bearer ${adminToken}`,
    });
    assert(adminToSuper.status === 403, 'Rejects ordinary ADMIN accessing /api/superadmin/dashboard with 403 Forbidden');

    const adminToSettings = await makeRequest(server, 'PATCH', '/api/superadmin/settings', {
      Authorization: `Bearer ${adminToken}`,
    }, { maxTransactionAmount: 50000 });
    assert(adminToSettings.status === 403, 'Rejects ordinary ADMIN modifying /api/superadmin/settings with 403 Forbidden');

    // SUPERADMIN can access both admin and superadmin endpoints
    const superToAdmin = await makeRequest(server, 'GET', '/api/admin/dashboard', {
      Authorization: `Bearer ${superadminToken}`,
    });
    assert(superToAdmin.status === 200, 'Allows SUPERADMIN access to /api/admin/dashboard');

    const superToSuper = await makeRequest(server, 'GET', '/api/superadmin/dashboard', {
      Authorization: `Bearer ${superadminToken}`,
    });
    assert(superToSuper.status === 200, 'Allows SUPERADMIN access to /api/superadmin/dashboard');

    // =========================================================================
    // 4. TOKEN VALIDATION & TAMPER REJECTION
    // =========================================================================
    console.log('\n--- 4. Token Validation & Tamper Rejection ---');

    const garbageRes = await makeRequest(server, 'GET', '/api/onboarding/status', {
      Authorization: 'Bearer invalid.tampered.token',
    });
    assert(garbageRes.status === 401, 'Rejects malformed token with 401');
    assert(garbageRes.body?.error?.code === 'INVALID_TOKEN', 'Identifies code as INVALID_TOKEN');

    const expiredToken = makeToken(buyerId, 'BUYER', '-1s');
    const expiredRes = await makeRequest(server, 'GET', '/api/onboarding/status', {
      Authorization: `Bearer ${expiredToken}`,
    });
    assert(expiredRes.status === 401, 'Rejects expired token with 401');
    assert(expiredRes.body?.error?.code === 'TOKEN_EXPIRED', 'Identifies code as TOKEN_EXPIRED');

    // =========================================================================
    // 5. COOKIE-BASED ACCESS TOKEN AUTHENTICATION
    // =========================================================================
    console.log('\n--- 5. Cookie-Based Access Token Authentication ---');

    const cookieAuthRes = await makeRequest(server, 'GET', '/api/onboarding/status', {
      Cookie: `accessToken=${buyerToken}`,
    });
    assert(cookieAuthRes.status === 200 || cookieAuthRes.status === 404, 'Accepts access token from HttpOnly Cookie header');

    // =========================================================================
    // 6. PRODUCTION DEV BYPASS HARDENING
    // =========================================================================
    console.log('\n--- 6. Dev Bypass Header Security ---');

    const originalEnv = process.env.NODE_ENV;
    const originalBypass = process.env.ENABLE_DEV_ADMIN_BYPASS;

    try {
      // In production, bypass must be strictly ignored
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_DEV_ADMIN_BYPASS = 'true';

      const prodBypassRes = await makeRequest(server, 'GET', '/api/admin/dashboard', {
        'x-dev-admin-bypass': 'agrimarket_dev_2026',
      });
      assert(prodBypassRes.status === 401, 'Strictly ignores dev bypass header in production (401)');
    } finally {
      if (originalEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalEnv;
      if (originalBypass === undefined) delete process.env.ENABLE_DEV_ADMIN_BYPASS;
      else process.env.ENABLE_DEV_ADMIN_BYPASS = originalBypass;
    }

    // =========================================================================
    // 7. OPEN REDIRECT SANITIZATION
    // =========================================================================
    console.log('\n--- 7. Open Redirect Sanitization Logic ---');

    assert(sanitizeRedirect('/dashboard/farmer') === '/dashboard/farmer', 'Preserves internal relative path');
    assert(sanitizeRedirect('/dashboard/buyer/products', '?q=tomatoes') === '/dashboard/buyer/products?q=tomatoes', 'Preserves internal path with query parameters');
    assert(sanitizeRedirect('//evil.com') === '/dashboard', 'Rejects protocol-relative //evil.com -> defaults to /dashboard');
    assert(sanitizeRedirect('/\\evil.com') === '/dashboard', 'Rejects backslash evasion /\\evil.com -> defaults to /dashboard');
    assert(sanitizeRedirect('https://attacker.com/malicious') === '/dashboard', 'Rejects absolute external URL -> defaults to /dashboard');
    assert(sanitizeRedirect('javascript:alert(1)') === '/dashboard', 'Rejects javascript: scheme -> defaults to /dashboard');

    // =========================================================================
    // 8. ONBOARDING JWT LIFETIME, COOKIE POLICY & TOKEN VERSION REVOCATION
    // =========================================================================
    console.log('\n--- 8. Session Cookies, Onboarding JWT Lifetime & Revocation ---');

    const bcrypt = (await import('bcryptjs')).default;
    const secPhone = `+251922${Math.floor(100000 + Math.random() * 900000)}`;
    const secPassHash = await bcrypt.hash('TestSecPass2026!', 10);
    const secUser = await prisma.user.create({
      data: {
        fullName: 'Session Security Tester',
        phone: secPhone,
        email: `sec.${Date.now()}@agrimarket.et`,
        passwordHash: secPassHash,
        role: 'BUYER',
        isActive: true,
        isVerified: true,
        onboardingStatus: 'PENDING_ROLE',
        tokenVersion: 1,
      },
    });

    try {
      // Standard login (rememberMe = false) sets session-only refresh cookie + 15m accessToken cookie
      const stdLoginRes = await makeRequest(server, 'POST', '/api/auth/login', {}, {
        identifier: secPhone,
        password: 'TestSecPass2026!',
        rememberMe: false,
      });
      assert(stdLoginRes.status === 200, 'Login succeeds for security test user');
      const stdRefreshCookie = stdLoginRes.setCookies.find((c) => c.startsWith('agrimarket_refresh='));
      const stdAccessCookie = stdLoginRes.setCookies.find((c) => c.startsWith('accessToken='));
      assert(Boolean(stdRefreshCookie) && !stdRefreshCookie!.includes('Expires=') && !stdRefreshCookie!.includes('Max-Age='), 'rememberMe=false issues browser session refresh cookie (no Max-Age/Expires)');
      assert(Boolean(stdAccessCookie) && stdAccessCookie!.includes('Max-Age=900'), 'accessToken cookie has 15m Max-Age=900');

      // Persistent login (rememberMe = true) sets Expires on refresh cookie
      const remLoginRes = await makeRequest(server, 'POST', '/api/auth/login', {}, {
        identifier: secPhone,
        password: 'TestSecPass2026!',
        rememberMe: true,
      });
      const remRefreshCookie = remLoginRes.setCookies.find((c) => c.startsWith('agrimarket_refresh='));
      assert(Boolean(remRefreshCookie) && (remRefreshCookie!.includes('Expires=') || remRefreshCookie!.includes('Max-Age=')), 'rememberMe=true issues persistent refresh cookie');

      const loginToken = remLoginRes.body?.data?.accessToken;
      // Select role issues short-lived (15m) JWT with tokenVersion & syncs accessToken cookie
      const roleRes = await makeRequest(server, 'POST', '/api/onboarding/select-role', {
        Authorization: `Bearer ${loginToken}`,
      }, { role: 'FARMER' });
      assert(roleRes.status === 200, 'select-role succeeds with authenticated token');
      const onboardingJwt = roleRes.body?.data?.accessToken || roleRes.body?.data?.token;
      const decodedOnb = jwt.decode(onboardingJwt) as { role: string; tokenVersion: number; exp: number; iat: number };
      assert(decodedOnb?.role === 'FARMER', 'select-role JWT carries updated FARMER role');
      assert(decodedOnb?.tokenVersion === 1, 'select-role JWT includes tokenVersion claim');
      assert(decodedOnb?.exp - decodedOnb?.iat === 900, 'select-role JWT expires in 15m (not 7d)');
      const onbCookie = roleRes.setCookies.find((c) => c.startsWith('accessToken='));
      assert(Boolean(onbCookie), 'select-role syncs HttpOnly accessToken cookie');

      // Global logout-all increments tokenVersion and immediately invalidates BOTH login & onboarding JWTs + versionless tokens
      const logoutAllRes = await makeRequest(server, 'POST', '/api/auth/logout-all', {
        Authorization: `Bearer ${onboardingJwt}`,
      });
      assert(logoutAllRes.status === 200, 'logout-all succeeds with 200');

      const revokedOnbCheck = await makeRequest(server, 'GET', '/api/onboarding/status', {
        Authorization: `Bearer ${onboardingJwt}`,
      });
      assert(revokedOnbCheck.status === 401 && revokedOnbCheck.body?.error?.code === 'TOKEN_REVOKED', 'Rejects onboarding JWT after logout-all (TOKEN_REVOKED)');

      const versionlessToken = makeToken(secUser.id, 'FARMER', '1h');
      const revokedLegacyCheck = await makeRequest(server, 'GET', '/api/onboarding/status', {
        Authorization: `Bearer ${versionlessToken}`,
      });
      assert(revokedLegacyCheck.status === 401 && revokedLegacyCheck.body?.error?.code === 'TOKEN_REVOKED', 'Rejects versionless token once tokenVersion > 1');
    } finally {
      await prisma.refreshToken.deleteMany({ where: { userId: secUser.id } });
      await prisma.user.delete({ where: { id: secUser.id } });
    }

    // =========================================================================
    // 9. ADMIN & SUPERADMIN CATEGORY CRUD, RBAC & PUBLIC SYNC
    // =========================================================================
    console.log('\n--- 9. Admin & SuperAdmin Category Management CRUD + Sync ---');
    const catSuffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const catBuyer = await prisma.user.create({
      data: {
        fullName: 'Category Test Buyer',
        phone: `+251931${Math.floor(100000 + Math.random() * 900000)}`,
        email: `cat.buyer.${catSuffix}@agrimarket.local`,
        role: 'BUYER',
        isActive: true,
        isVerified: true,
        tokenVersion: 1,
      },
    });
    const catAdmin = await prisma.user.create({
      data: {
        fullName: 'Category Test Admin',
        phone: `+251932${Math.floor(100000 + Math.random() * 900000)}`,
        email: `cat.admin.${catSuffix}@agrimarket.local`,
        role: 'ADMIN',
        isActive: true,
        isVerified: true,
        tokenVersion: 1,
      },
    });
    const catSuperadmin = await prisma.user.create({
      data: {
        fullName: 'Category Test SuperAdmin',
        phone: `+251933${Math.floor(100000 + Math.random() * 900000)}`,
        email: `cat.super.${catSuffix}@agrimarket.local`,
        role: 'SUPERADMIN',
        isActive: true,
        isVerified: true,
        tokenVersion: 1,
      },
    });

    const createdCatIds: string[] = [];
    try {
      const buyerCatTok = jwt.sign({ sub: catBuyer.id, role: 'BUYER', tokenVersion: 1 }, JWT_SECRET, { expiresIn: '1h' });
      const adminCatTok = jwt.sign({ sub: catAdmin.id, role: 'ADMIN', tokenVersion: 1 }, JWT_SECRET, { expiresIn: '1h' });
      const superCatTok = jwt.sign({ sub: catSuperadmin.id, role: 'SUPERADMIN', tokenVersion: 1 }, JWT_SECRET, { expiresIn: '1h' });

      const anonAdminCats = await makeRequest(server, 'GET', '/api/admin/categories');
      assert(anonAdminCats.status === 401, 'Anonymous GET /api/admin/categories rejected with 401');

      const buyerCreateCat = await makeRequest(
        server,
        'POST',
        '/api/admin/categories',
        { Authorization: `Bearer ${buyerCatTok}` },
        { name: `Forbidden Herb ${catSuffix}` }
      );
      assert(buyerCreateCat.status === 403, 'BUYER blocked from POST /api/admin/categories with 403');

      const adminSuperCats = await makeRequest(server, 'GET', '/api/superadmin/categories', {
        Authorization: `Bearer ${adminCatTok}`,
      });
      assert(adminSuperCats.status === 403, 'Ordinary ADMIN blocked from /api/superadmin/categories with 403');

      // Admin cannot assign local /images/ fallback paths to categories
      const rejectedLocalCat = await makeRequest(
        server,
        'POST',
        '/api/admin/categories',
        { Authorization: `Bearer ${adminCatTok}` },
        {
          name: `LocalFallback Herb ${catSuffix}`,
          iconUrl: '/images/cat_coffee_spices.jpg',
          isActive: true,
        }
      );
      assert(rejectedLocalCat.status === 400, 'Rejects legacy /images/ path for category image (400)');

      // Admin creates category -> visible in public /api/buyer/categories
      const createdByAdmin = await makeRequest(
        server,
        'POST',
        '/api/admin/categories',
        { Authorization: `Bearer ${adminCatTok}` },
        {
          name: `Test Herbs ${catSuffix}`,
          description: 'Fresh aromatic herbs for testing',
          iconUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530992/agrimarket/categories/seed_coffee_spices.jpg',
          isActive: true,
        }
      );
      assert(createdByAdmin.status === 201 && Boolean(createdByAdmin.body?.data?.id), 'Admin can create category (201)');
      const testCatId = createdByAdmin.body?.data?.id;
      if (testCatId) createdCatIds.push(testCatId);

      const publicCatsAfterCreate = await makeRequest(server, 'GET', '/api/buyer/categories');
      const visibleInPublic =
        Array.isArray(publicCatsAfterCreate.body?.data) &&
        publicCatsAfterCreate.body.data.some((c: any) => c.id === testCatId);
      assert(visibleInPublic, 'Created category immediately syncs to public /api/buyer/categories');
      const noLegacyCategoryUrls =
        Array.isArray(publicCatsAfterCreate.body?.data) &&
        publicCatsAfterCreate.body.data.every((c: any) => !String(c.image || '').startsWith('/images/'));
      assert(noLegacyCategoryUrls, 'Public /api/buyer/categories contains zero /images/ fallback paths');

      // RBAC & validation on category image upload endpoints
      const buyerUploadCatImg = await makeRequest(
        server,
        'POST',
        '/api/admin/categories/upload-image',
        { Authorization: `Bearer ${buyerCatTok}` },
        {}
      );
      assert(buyerUploadCatImg.status === 403, 'BUYER blocked from POST /api/admin/categories/upload-image with 403');

      const adminUploadMissingFile = await makeRequest(
        server,
        'POST',
        '/api/admin/categories/upload-image',
        { Authorization: `Bearer ${adminCatTok}` },
        {}
      );
      assert(adminUploadMissingFile.status === 400, 'POST /api/admin/categories/upload-image validates missing file with 400');

      const superUploadMissingFile = await makeRequest(
        server,
        'POST',
        '/api/superadmin/categories/upload-image',
        { Authorization: `Bearer ${superCatTok}` },
        {}
      );
      assert(superUploadMissingFile.status === 400, 'POST /api/superadmin/categories/upload-image validates missing file with 400');

      // SuperAdmin updates same category to inactive + clears image -> hidden from public buyer catalog, still visible in admin list with image: null
      const updatedBySuper = await makeRequest(
        server,
        'PATCH',
        `/api/superadmin/categories/${testCatId}`,
        { Authorization: `Bearer ${superCatTok}` },
        { name: `Test Herbs Updated ${catSuffix}`, iconUrl: null, isActive: false }
      );
      assert(
        updatedBySuper.status === 200 &&
          updatedBySuper.body?.data?.isActive === false &&
          updatedBySuper.body?.data?.image === null,
        'SuperAdmin updates unified category visibility and clears image to null cleanly (200)'
      );

      const publicCatsAfterHide = await makeRequest(server, 'GET', '/api/buyer/categories');
      const hiddenFromPublic =
        Array.isArray(publicCatsAfterHide.body?.data) &&
        !publicCatsAfterHide.body.data.some((c: any) => c.id === testCatId);
      assert(hiddenFromPublic, 'Deactivated category disappears from public /api/buyer/categories');

      // Admin lists categories including inactive -> finds updated record
      const adminListRes = await makeRequest(server, 'GET', '/api/admin/categories', {
        Authorization: `Bearer ${adminCatTok}`,
      });
      const visibleInAdmin =
        Array.isArray(adminListRes.body?.data) &&
        adminListRes.body.data.some(
          (c: any) => c.id === testCatId && c.name === `Test Herbs Updated ${catSuffix}` && c.isActive === false
        );
      assert(visibleInAdmin, 'Admin sees inactive category updates made by SuperAdmin');

      // SuperAdmin deletes unused category cleanly
      const deleteBySuper = await makeRequest(server, 'DELETE', `/api/superadmin/categories/${testCatId}`, {
        Authorization: `Bearer ${superCatTok}`,
      });
      assert(deleteBySuper.status === 200 && deleteBySuper.body?.data?.deletedId === testCatId, 'SuperAdmin deletes unused category cleanly (200)');
    } finally {
      if (createdCatIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { entityType: 'Category', entityId: { in: createdCatIds } } }).catch(() => {});
        await prisma.category.deleteMany({ where: { id: { in: createdCatIds } } }).catch(() => {});
      }
      await prisma.user.deleteMany({ where: { id: { in: [catBuyer.id, catAdmin.id, catSuperadmin.id] } } }).catch(() => {});
    }

    console.log(`\n📋 Route Protection & RBAC Results: ${passed} passed, ${failed} failed.\n`);
    if (failed > 0) process.exit(1);
  } finally {
    await prisma.user.deleteMany({
      where: { id: { in: [buyerId, farmerId, workerId, adminId, superadminId] } },
    }).catch(() => {});
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
}

runRouteProtectionTests();

