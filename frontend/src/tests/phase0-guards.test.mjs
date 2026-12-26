import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

test('FE-SEC-005: simulate-chapa removes fabricated defaults and disables UI in production', async () => {
  const src = await fs.readFile(path.resolve('src/app/checkout/simulate-chapa/page.tsx'), 'utf8');
  assert.doesNotMatch(src, /1,250\.00/);
  assert.doesNotMatch(src, /0911000111/);
  assert.doesNotMatch(src, /AGRI-TEST-\$/);
  assert.match(src, /NEXT_PUBLIC_PAYMENT_SIMULATION_ENABLED/);
  assert.match(src, /allowedRoles=\{\['ADMIN', 'SUPERADMIN'\]\}/);
});

test('FE-FUNC-001: farmer orders dashboard rolls back failed status updates cleanly', async () => {
  const src = await fs.readFile(path.resolve('src/app/dashboard/farmer/orders/page.tsx'), 'utf8');
  assert.match(src, /previousOrders/);
  assert.match(src, /setOrders\(previousOrders\)/);
  assert.match(src, /setOrdersActionError/);
  assert.match(src, /await loadOrders\(\)/);
});

test('FE-PERF-001: buyer dashboard splits heavy MapLibre views & tabs via next/dynamic', async () => {
  const buyerSrc = await fs.readFile(path.resolve('src/app/dashboard/buyer/page.tsx'), 'utf8');
  assert.match(buyerSrc, /import dynamic from 'next\/dynamic'/);
  assert.doesNotMatch(buyerSrc, /from '@\/components\/map';/);
  assert.match(buyerSrc, /BuyerOrdersTab/);
  assert.match(buyerSrc, /BuyerCommunityLocationsTabs/);
  assert.match(buyerSrc, /BuyerProfileSettingsTab/);
  assert.match(buyerSrc, /BuyerDeliveryTrackingModal/);
  assert.match(buyerSrc, /BuyerAddAddressModal/);

  const lineCount = buyerSrc.split(/\r?\n/).length;
  assert.ok(lineCount < 3000, `Expected split buyer page < 3000 lines, got ${lineCount}`);
});

test('OAUTH-001: next.config drops hardcoded Google Client ID fallback and mobile wires redirect URI', async () => {
  const nextCfg = await fs.readFile(path.resolve('next.config.ts'), 'utf8');
  assert.doesNotMatch(nextCfg, /223577954617-t6a485t3ej0cgjjkiks5s4oggigoku80/);

  const easConfig = JSON.parse(await fs.readFile(path.resolve('../mobile/eas.json'), 'utf8'));
  for (const profile of ['development', 'preview', 'production']) {
    const redirectUri = easConfig.build[profile].env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI;
    assert.match(redirectUri, /^https:\/\/.+\/api\/auth\/google\/mobile-callback$/);
  }
});
