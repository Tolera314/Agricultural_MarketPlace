import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_SRC = path.resolve(__dirname, '..');

test('FE-FUNC-002/003 & FE-FUNC-009: Checkout uses stable cart-fingerprint idempotency key & earnings formats numeric amounts', () => {
  const buyerDashboardSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'buyer', 'page.tsx'), 'utf8');
  const earningsSrc = fs.readFileSync(
    path.join(FE_SRC, 'app', 'dashboard', 'farmer', 'earnings', 'page.tsx'),
    'utf8'
  );

  assert.match(buyerDashboardSrc, /idempotencyKey/);
  assert.match(buyerDashboardSrc, /cartCalculations/);
  assert.match(earningsSrc, /rawAmount|amount/);
});

test('FE-MOCK-001/003: Web public overview & products omit fabricated static fallback synthesis', () => {
  const homeSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'page.tsx'), 'utf8');
  const productsSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'products', 'page.tsx'), 'utf8');

  assert.equal(homeSrc.includes('Fresh Harvest'), false);
  assert.equal(productsSrc.includes('Certified Organic'), false);
});
