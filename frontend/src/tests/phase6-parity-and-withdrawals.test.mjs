import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_SRC = path.resolve(__dirname, '..');

test('Farmer earnings & Admin transactions expose V1 manual payout verification without false instant completion', () => {
  const adminApi = fs.readFileSync(path.join(FE_SRC, 'lib', 'adminApi.ts'), 'utf8');
  const adminWithdrawals = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'admin', 'transactions', 'withdrawals', 'page.tsx'), 'utf8');
  const farmerEarnings = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'farmer', 'earnings', 'page.tsx'), 'utf8');

  assert.match(adminApi, /\/api\/admin\/withdrawals/);
  assert.match(adminApi, /decideWithdrawal/);
  assert.match(adminWithdrawals, /externalTransferRef/);
  assert.match(adminWithdrawals, /Record Transfer/);
  assert.match(adminWithdrawals, /Reject & Release Funds/);
  assert.match(farmerEarnings, /Pending Admin Verification/);
  assert.match(farmerEarnings, /Submit Withdrawal Request/);
  assert.equal(farmerEarnings.includes('Confirm Transfer'), false);
  assert.equal(farmerEarnings.includes('Ready for instant withdrawal'), false);
});

test('Web buyer orders dashboard renders parent checkout groups and per-farm child actions cleanly', () => {
  const buyerOrdersTab = fs.readFileSync(path.join(FE_SRC, 'components', 'buyer', 'BuyerOrdersTab.tsx'), 'utf8');
  const buyerPage = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'buyer', 'page.tsx'), 'utf8');

  assert.match(buyerOrdersTab, /order\.isParentOrder/);
  assert.match(buyerOrdersTab, /order\.childOrders\.map/);
  assert.match(buyerOrdersTab, /Split Fulfillment/);
  assert.match(buyerOrdersTab, /Track Farm Order/);
  assert.match(buyerOrdersTab, /Cancel Farm Order/);
  assert.match(buyerPage, /o\.childOrders \|\| \[\]/);
});

test('Web headers use circle-only avatar & globe-only language triggers; sidebars expose expandable Users group smoothly; Admin Farmers shows farmer name only', async () => {
  const { ProfileAvatarMenu } = await import('../components/layout/ProfileAvatarMenu.tsx');
  const closedMenuHtml = renderToStaticMarkup(
    React.createElement(ProfileAvatarMenu, {
      name: 'Abebe Bikila',
      subtitle: 'abebe@example.com',
      badge: 'Farmer',
      actions: [{ label: 'Profile', href: '/dashboard/farmer/profile', icon: () => null }],
      onSignOut: () => {},
    })
  );
  const visibleClosedText = closedMenuHtml.replace(/<[^>]+>/g, '').trim();
  assert.match(closedMenuHtml, /aria-haspopup="menu"/);
  assert.equal(visibleClosedText, 'AB');
  assert.equal(closedMenuHtml.includes('chevron'), false);

  const langSelectorSrc = fs.readFileSync(path.join(FE_SRC, 'components', 'layout', 'LanguageSelector.tsx'), 'utf8');
  const compactReturn = langSelectorSrc.slice(langSelectorSrc.lastIndexOf('<div ref={containerRef}'));
  assert.match(compactReturn, /<Globe/);
  assert.equal(compactReturn.includes('ChevronDown'), false);
  assert.equal(compactReturn.includes('currentLanguageMeta.shortLabel'), false);

  for (const relHeader of [
    ['components', 'layout', 'Header.tsx'],
    ['components', 'admin', 'AdminHeader.tsx'],
    ['components', 'superadmin', 'SuperadminHeader.tsx'],
    ['components', 'farmer', 'FarmerHeaderControls.tsx'],
    ['app', 'dashboard', 'buyer', 'page.tsx'],
    ['app', 'dashboard', 'worker', 'page.tsx'],
  ]) {
    const src = fs.readFileSync(path.join(FE_SRC, ...relHeader), 'utf8');
    assert.match(src, /ProfileAvatarMenu/, `Expected circle-only ProfileAvatarMenu in ${relHeader.join('/')}`);
  }

  const adminSidebarSrc = fs.readFileSync(path.join(FE_SRC, 'components', 'admin', 'AdminSidebar.tsx'), 'utf8');
  const superSidebarSrc = fs.readFileSync(path.join(FE_SRC, 'components', 'superadmin', 'SuperadminSidebar.tsx'), 'utf8');
  for (const [name, src] of [
    ['AdminSidebar', adminSidebarSrc],
    ['SuperadminSidebar', superSidebarSrc],
  ]) {
    assert.match(src, /groupId:\s*'users'/, `${name} missing Users group`);
    assert.match(src, /\/dashboard\/admin\/farmers|\?role=FARMER/, `${name} missing Farmers item`);
    assert.match(src, /\/dashboard\/admin\/buyers|\?role=BUYER/, `${name} missing Buyers item`);
    assert.match(src, /\/dashboard\/admin\/workers|\?role=DELIVERY_WORKER/, `${name} missing Delivery Workers item`);
    assert.match(src, /scroll-smooth overscroll-contain/, `${name} missing smooth scroll container`);
    assert.match(src, /stopPropagation/, `${name} missing drawer backdrop click isolation`);
  }

  const adminFarmersSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'admin', 'farmers', 'page.tsx'), 'utf8');
  assert.equal(adminFarmersSrc.includes('Farmer & Farm Name'), false);
  assert.equal(adminFarmersSrc.includes('farmName'), false);
  assert.match(adminFarmersSrc, />Farmer</);
});
