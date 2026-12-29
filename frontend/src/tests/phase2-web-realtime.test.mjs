import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_SRC = path.resolve(__dirname, '..');

test('REALTIME-001: BuyerChatView & FarmerMessages connect authenticated Socket.IO with visibility fallback', () => {
  const buyerChat = fs.readFileSync(path.join(FE_SRC, 'components', 'chat', 'BuyerChatView.tsx'), 'utf8');
  const farmerMsgs = fs.readFileSync(
    path.join(FE_SRC, 'app', 'dashboard', 'farmer', 'messages', 'page.tsx'),
    'utf8'
  );

  for (const src of [buyerChat, farmerMsgs]) {
    assert.match(src, /createAuthenticatedSocket/);
    assert.match(src, /chat:join/);
    assert.match(src, /chat:message/);
    assert.match(src, /chat:read/);
    assert.equal(src.includes(', 4000)'), false, 'Unconditional 4s chat polling must be removed');
  }
});

test('FE-PERF-003 & REALTIME-001: Farmer layout gates metric polling by visibility & auth session', () => {
  const layoutSrc = fs.readFileSync(
    path.join(FE_SRC, 'app', 'dashboard', 'farmer', 'layout.tsx'),
    'utf8'
  );
  assert.match(layoutSrc, /useAuth/);
  assert.match(layoutSrc, /visibilityState/);
  assert.match(layoutSrc, /notification:new/);
});

test('FE-PERF-005 & FE-PERF-006: SmartImage & marketplace pagination wired cleanly', () => {
  const cardSrc = fs.readFileSync(
    path.join(FE_SRC, 'components', 'marketplace', 'ProductShowcaseCard.tsx'),
    'utf8'
  );
  const productsSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'products', 'page.tsx'), 'utf8');
  assert.match(cardSrc, /SmartImage/);
  assert.match(productsSrc, /SmartImage/);
  assert.match(productsSrc, /PaginationBar/);
});

test('FE-MOCK-005: Farmer earnings modal binds saved payoutDestination and honest confirmation copy', () => {
  const earningsSrc = fs.readFileSync(
    path.join(FE_SRC, 'app', 'dashboard', 'farmer', 'earnings', 'page.tsx'),
    'utf8'
  );
  assert.match(earningsSrc, /payoutDestination/);
  assert.match(earningsSrc, /Withdrawal Request Submitted \(Pending Admin Verification\)/);
  assert.equal(earningsSrc.includes('Withdrawal Initiated!'), false);
});
