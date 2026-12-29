import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/agrimarket_offline_test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_SRC = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_SRC, '../..');

test('Step 2.1: Wildcard subdomain CORS suffix removed & CSP hardened in app.ts and socket.ts', () => {
  const appSrc = fs.readFileSync(path.join(BACKEND_SRC, 'app.ts'), 'utf8');
  const socketSrc = fs.readFileSync(path.join(BACKEND_SRC, 'socket.ts'), 'utf8');

  assert.equal(appSrc.includes("endsWith('.' + configuredHost)"), false);
  assert.equal(socketSrc.includes("endsWith('.' + configuredHost)"), false);
  assert.match(appSrc, /frame-ancestors 'none'/);
  assert.match(appSrc, /X-Content-Type-Options/);
  assert.equal(/\s'https:'[;\s]/.test(appSrc), false);
  assert.equal(/\s'wss:'[;\s]/.test(appSrc), false);
});

test('Step 2.1: Anonymous AI chatbot enforces 500-char prompt limit & guest concurrency slot guard', async () => {
  const { validateIncomingChatMessage } = await import('../services/ai/response-validator.js');
  const {
    tryAcquireGuestAiSlot,
    releaseGuestAiSlot,
  } = await import('../middleware/rateLimiter.js');

  const overGuestLimit = 'a'.repeat(501);
  const guestResult = validateIncomingChatMessage(overGuestLimit, { maxLength: 500 });
  assert.equal(guestResult.ok, false);

  const authedResult = validateIncomingChatMessage(overGuestLimit, { maxLength: 2000 });
  assert.equal(authedResult.ok, true);

  for (let i = 0; i < 10; i++) {
    assert.equal(tryAcquireGuestAiSlot(), true);
  }
  assert.equal(tryAcquireGuestAiSlot(), false);
  for (let i = 0; i < 10; i++) {
    releaseGuestAiSlot();
  }
});

test('Step 2.1: In-memory media fallback disabled in production & filenames strictly sanitized', async () => {
  const origNodeEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    const { isMemoryMediaFallbackAllowed } = await import('../services/cloudinary.service.js');
    assert.equal(isMemoryMediaFallbackAllowed(), false);

    const { PostService } = await import('../services/post.service.js');
    assert.equal(PostService.getFallbackMediaAsset('../secret.png'), null);
    assert.equal(PostService.getFallbackMediaAsset('safe-image.jpg'), null);
  } finally {
    if (origNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = origNodeEnv;
  }

  const onboardingSrc = fs.readFileSync(
    path.join(BACKEND_SRC, 'controllers', 'onboarding.controller.ts'),
    'utf8'
  );
  assert.equal(onboardingSrc.includes('draftString.includes(filename)'), false);
  assert.match(onboardingSrc, /SAFE_DOCUMENT_FILENAME_REGEX/);
  assert.match(onboardingSrc, /onboardingDocument\.findUnique/);
});

test('Step 2.1: Buyer default-buyer fallback & POD verification code logging eliminated', () => {
  const buyerCtrl = fs.readFileSync(path.join(BACKEND_SRC, 'controllers', 'buyer.controller.ts'), 'utf8');
  const workerCtrl = fs.readFileSync(path.join(BACKEND_SRC, 'controllers', 'worker.controller.ts'), 'utf8');

  assert.equal(buyerCtrl.includes('default-buyer'), false);
  assert.equal(workerCtrl.includes('[Verification Code:'), false);
});

test('Step 2.2: Agricultural cargoWeight utility accurately converts units to kilograms', async () => {
  const { estimateUnitWeightKg, estimateItemWeightKg } = await import('../utils/cargoWeight.js');
  assert.equal(estimateUnitWeightKg('kg'), 1);
  assert.equal(estimateUnitWeightKg('quintal'), 100);
  assert.equal(estimateUnitWeightKg('ton'), 1000);
  assert.equal(estimateUnitWeightKg('sack'), 50);
  assert.equal(estimateUnitWeightKg('crate'), 20);
  assert.equal(estimateItemWeightKg(3, 'quintal'), 300);
});

test('Step 2.2 & 2.4: Mocked product thumbnails, hardcoded Hawassa/Shewa labels & localhost assumptions removed', () => {
  const buyerSvc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'buyer.service.ts'), 'utf8');
  const adminSvc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'admin.service.ts'), 'utf8');
  const dispatchSvc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'dispatch.service.ts'), 'utf8');

  assert.equal(buyerSvc.includes('/images/prod_'), false);
  assert.equal(buyerSvc.includes('/images/cat_'), false);
  assert.equal(adminSvc.includes('/images/prod_'), false);
  assert.equal(adminSvc.includes('/images/cat_'), false);
  assert.equal(dispatchSvc.includes('Shewa / Oromia Agricultural Belt'), false);
  assert.equal(dispatchSvc.includes('Metropolitan Commercial Core'), false);
  assert.equal(dispatchSvc.includes('Addis Ababa Hub'), false);
});

test('Step 2.3 & Step 2.4: Phase 2 migrations and API/Socket contracts exist cleanly', async () => {
  const predeployUrl = pathToFileURL(path.resolve(BACKEND_SRC, '..', 'scripts', 'predeploy-db.mjs')).href;
  const { ORDERED_IDEMPOTENT_MIGRATIONS } = (await import(predeployUrl)) as {
    ORDERED_IDEMPOTENT_MIGRATIONS: string[];
  };
  for (const rel of ORDERED_IDEMPOTENT_MIGRATIONS) {
    assert.equal(fs.existsSync(path.resolve(BACKEND_SRC, '..', rel)), true, `Missing migration ${rel}`);
  }
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'docs', 'contracts', 'openapi.yaml')), true);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'docs', 'contracts', 'socket-events.ts')), true);
});
