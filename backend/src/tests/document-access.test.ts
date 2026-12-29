/**
 * Regression Test Suite: Protected Identity Document Access
 * Covers GET /api/onboarding/documents/:filename authorization:
 * 1. Missing, invalid, and expired tokens -> 401
 * 2. Non-owner FARMER / BUYER / DELIVERY_WORKER -> 403
 * 3. Document owner -> 200
 * 4. ADMIN and SUPERADMIN -> 200 with audit logging
 * 5. Query-token fallback for GET document requests
 * 6. Path traversal rejection -> 400
 */

import jwt from 'jsonwebtoken';
import http from 'http';
import app from '../app.js';
import prisma from '../config/prisma.js';
import { buildCloudinaryDocumentCandidateUrls } from '../controllers/onboarding.controller.js';
import { inMemoryAssetStore } from '../services/cloudinary.service.js';
import { AuditAction } from '@prisma/client';

const JWT_SECRET = process.env.JWT_SECRET || 'changeme_dev_secret';

function makeToken(userId: string, role: string, expiresIn: string | number = '1h'): string {
  return jwt.sign({ sub: userId, role }, JWT_SECRET, { expiresIn: expiresIn as any });
}

interface DocResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

function fetchDocument(
  server: http.Server,
  path: string,
  headers: Record<string, string> = {}
): Promise<DocResponse> {
  return new Promise((resolve, reject) => {
    const address = server.address() as { port: number };
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: address.port,
        path,
        method: 'GET',
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () =>
          resolve({ status: res.statusCode || 500, headers: res.headers, body: Buffer.concat(chunks) })
        );
      }
    );
    req.on('error', reject);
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

async function runDocumentAccessTests() {
  console.log('\n🧪 Starting Protected Identity Document Access Suite...\n');

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const filename = `test-fayda-${suffix}.pdf`;
  const documentPath = `/api/onboarding/documents/${filename}`;
  const publicId = `agrimarket/documents/test-fayda-${suffix}`;
  const pdfBytes = Buffer.from(`%PDF-1.4\n% document-access-test ${suffix}\n%%EOF`);

  inMemoryAssetStore.set(publicId, {
    buffer: pdfBytes,
    mime: 'application/pdf',
    bytes: pdfBytes.length,
    createdAt: new Date().toISOString(),
  });

  const createdUserIds: string[] = [];

  async function createUser(fullName: string, role: string) {
    const phone = `+251925${Math.floor(100000 + Math.random() * 900000)}`;
    const user = await prisma.user.create({
      data: {
        fullName,
        phone,
        passwordHash: 'dummy_hash',
        role: role as any,
        onboardingStatus: 'COMPLETED',
        isActive: true,
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  try {
    // Owner farmer whose profile references the document
    const farmer = await createUser('Doc Owner Farmer', 'FARMER');
    await prisma.farmerProfile.create({
      data: {
        userId: farmer.id,
        farmName: 'Document Access Test Farm',
        farmLatitude: 9.0,
        farmLongitude: 38.7,
        verificationStatus: 'PENDING' as any,
        verificationDocuments: {
          identityType: 'National Fayda ID',
          identityNumber: 'FIN-TEST-001',
          faydaNumber: 'FAYDA-TEST-001',
          faydaDocUrl: documentPath,
          submittedAt: new Date().toISOString(),
        } as any,
      },
    });

    const otherFarmer = await createUser('Non Owner Farmer', 'FARMER');
    await prisma.farmerProfile.create({
      data: {
        userId: otherFarmer.id,
        farmName: 'Other Farm',
        farmLatitude: 9.0,
        farmLongitude: 38.7,
        verificationDocuments: {
          identityDocUrl: '/api/onboarding/documents/someone-else.pdf',
        } as any,
      },
    });

    const buyer = await createUser('Doc Buyer', 'BUYER');
    const driver = await createUser('Doc Driver', 'DELIVERY_WORKER');
    const admin = await createUser('Doc Admin', 'ADMIN');
    const superAdmin = await createUser('Doc Superadmin', 'SUPERADMIN');

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      // 1. Missing authentication -> 401 AUTH_REQUIRED
      const noAuth = await fetchDocument(server, documentPath);
      assert(noAuth.status === 401, '1. Document request without token returns 401');
      const noAuthBody = JSON.parse(noAuth.body.toString('utf8'));
      assert(noAuthBody?.error?.code === 'AUTH_REQUIRED', '1b. Error code is AUTH_REQUIRED');

      // 2. Invalid token -> 401
      const invalid = await fetchDocument(server, documentPath, {
        Authorization: 'Bearer not.a.real.token',
      });
      assert(invalid.status === 401, '2. Document request with invalid token returns 401');

      // 3. Expired token -> 401
      const expiredToken = makeToken(admin.id, 'ADMIN', '-10s');
      const expired = await fetchDocument(server, documentPath, {
        Authorization: `Bearer ${expiredToken}`,
      });
      assert(expired.status === 401, '3. Document request with expired token returns 401');

      // 4. Non-privileged roles cannot read another user\'s document -> 403
      for (const [label, user] of [
        ['BUYER', buyer],
        ['FARMER (non-owner)', otherFarmer],
        ['DELIVERY_WORKER', driver],
      ] as const) {
        const token = makeToken(user.id, user.role);
        const res = await fetchDocument(server, documentPath, {
          Authorization: `Bearer ${token}`,
        });
        assert(res.status === 403, `4. ${label} cannot access another user document (403)`);
      }

      // 5. Document owner can read their own Fayda document -> 200
      const ownerToken = makeToken(farmer.id, 'FARMER');
      const ownerRes = await fetchDocument(server, documentPath, {
        Authorization: `Bearer ${ownerToken}`,
      });
      assert(ownerRes.status === 200, '5. Owning farmer can open their own Fayda document (200)');
      assert(
        ownerRes.body.equals(pdfBytes),
        '5b. Served bytes match the uploaded document'
      );
      assert(
        String(ownerRes.headers['content-type'] || '').includes('application/pdf'),
        '5c. PDF response serves application/pdf Content-Type'
      );
      assert(
        String(ownerRes.headers['content-disposition'] || '').includes('inline'),
        '5d. PDF response uses inline Content-Disposition for browser viewing'
      );
      assert(
        String(ownerRes.headers['cache-control'] || '').includes('no-store'),
        '5e. Document response is marked private/no-store'
      );

      // 5f. Cloudinary PDF candidate builder prefers extensionless raw publicId first and includes fallbacks
      const pdfCandidates = buildCloudinaryDocumentCandidateUrls({
        publicId,
        filename,
        isPdf: true,
        cloudName: 'ci-test-cloud',
      });
      assert(
        pdfCandidates.length >= 3 &&
          pdfCandidates.some((u) => u.includes('/raw/upload/') && !u.endsWith('.pdf')) &&
          pdfCandidates.some((u) => u.includes('/image/upload/')),
        '5f. Cloudinary PDF candidate URLs include extensionless raw, formatted raw, and image fallbacks'
      );

      // 6. ADMIN can inspect the document -> 200
      const adminToken = makeToken(admin.id, 'ADMIN');
      const adminRes = await fetchDocument(server, documentPath, {
        Authorization: `Bearer ${adminToken}`,
      });
      assert(adminRes.status === 200, '6. ADMIN can open farmer Fayda document (200)');
      assert(adminRes.body.equals(pdfBytes), '6b. Admin receives the document bytes');

      // 7. SUPERADMIN can inspect the document -> 200
      const superToken = makeToken(superAdmin.id, 'SUPERADMIN');
      const superRes = await fetchDocument(server, documentPath, {
        Authorization: `Bearer ${superToken}`,
      });
      assert(superRes.status === 200, '7. SUPERADMIN can open farmer Fayda document (200)');

      // 8. Privileged access is audit-logged
      const auditEntry = await prisma.auditLog.findFirst({
        where: {
          actorId: admin.id,
          action: AuditAction.VIEW,
          entityType: 'VerificationDocument',
          entityId: publicId,
        },
        orderBy: { occurredAt: 'desc' },
      });
      assert(!!auditEntry, '8. Privileged document access writes an audit log entry');

      const superAudit = await prisma.auditLog.findFirst({
        where: {
          actorId: superAdmin.id,
          action: AuditAction.VIEW,
          entityId: publicId,
        },
      });
      assert(!!superAudit, '8b. SUPERADMIN document access is audit-logged');

      // 9. Query-token fallback works for GET document endpoints
      const queryRes = await fetchDocument(server, `${documentPath}?token=${encodeURIComponent(adminToken)}`);
      assert(queryRes.status === 200, '9. GET document endpoint accepts ?token= fallback (200)');

      // 9b. Query-token fallback is restricted to document endpoints
      const statusRes = await fetchDocument(server, `/api/onboarding/status?token=${encodeURIComponent(adminToken)}`);
      assert(statusRes.status === 401, '9b. ?token= is not accepted on non-document endpoints (401)');

      // 10. Path traversal / invalid filenames rejected -> 400
      const traversal = await fetchDocument(server, '/api/onboarding/documents/..%2Fsecret.pdf', {
        Authorization: `Bearer ${adminToken}`,
      });
      assert(traversal.status === 400, '10. Traversal filename rejected with 400');

      // 11. Missing document -> 404 (authorized but absent)
      const missing = await fetchDocument(server, '/api/onboarding/documents/does-not-exist-12345.pdf', {
        Authorization: `Bearer ${adminToken}`,
      });
      assert(missing.status === 404, '11. Authorized request for missing document returns 404');
    } finally {
      server.close();
    }
  } finally {
    inMemoryAssetStore.delete(publicId);
    await prisma.farmerProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.auditLog.deleteMany({
      where: { entityType: 'VerificationDocument', entityId: publicId },
    });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.$disconnect();
    if (failed > 0) process.exit(1);
  }

  console.log(`\n--- Document Access Test Results: ${passed} passed, ${failed} failed ---`);
}

runDocumentAccessTests().catch((err) => {
  console.error('Document access test execution error:', err);
  process.exit(1);
});
