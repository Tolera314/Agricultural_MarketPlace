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

test('Payment transactions filter uses canonical CASH_ON_DELIVERY, About CMS uses MediaPickerDrawer, and Testimonials UI renders rich community voices', async () => {
  const paymentsSrc = fs.readFileSync(
    path.join(FE_SRC, 'app', 'dashboard', 'admin', 'transactions', 'payments', 'page.tsx'),
    'utf8'
  );
  assert.match(paymentsSrc, /value="CASH_ON_DELIVERY"/);
  assert.equal(paymentsSrc.includes('value="COD"'), false);
  assert.match(paymentsSrc, /formatPaymentMethodLabel/);

  const aboutAdminSrc = fs.readFileSync(
    path.join(FE_SRC, 'app', 'dashboard', 'superadmin', 'about', 'page.tsx'),
    'utf8'
  );
  assert.match(aboutAdminSrc, /MediaPickerDrawer/);
  assert.match(aboutAdminSrc, /Choose or Upload Photo/);
  assert.match(aboutAdminSrc, /Choose or Upload Image/);

  const { Testimonials } = await import('../components/landing/Testimonials.tsx');
  const html = renderToStaticMarkup(
    React.createElement(Testimonials, {
      summary: { averageRating: 4.8, totalReviews: 6, verifiedCount: 6 },
      testimonials: [
        {
          id: 't1',
          name: 'Kidist Haile',
          role: 'Verified Buyer',
          reviewerRole: 'BUYER',
          location: 'Addis Ababa',
          rating: 5,
          quote: 'Fresh tomatoes delivered cleanly with OTP check.',
          avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798635479/agrimarket/avatars/seed_avatar_kidist_hd.jpg',
          isVerified: true,
          contextLabel: 'Fresh Red Tomatoes',
          farmerReply: 'Thank you for supporting local farmers!',
          createdAt: '2026-12-20T10:00:00.000Z',
        },
        {
          id: 't2',
          name: 'Abebe Tadesse',
          role: 'Sheger Fresh Valley Farm',
          reviewerRole: 'FARMER',
          location: 'Bishoftu, Oromia',
          rating: 5,
          quote: 'Fair farm pricing and rapid urban buyers.',
          avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798531002/agrimarket/avatars/seed_avatar_abebe_hd.jpg',
          isVerified: true,
          contextLabel: 'Delivery Service',
          createdAt: '2026-12-18T10:00:00.000Z',
        },
        {
          id: 't3',
          name: 'Mekonnen Birhanu',
          role: 'Kaffa Forest Coffee Estate',
          reviewerRole: 'FARMER',
          location: 'Jimma, Oromia',
          rating: 5,
          quote: 'Direct intercity coffee trade with escrow safety.',
          avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798531003/agrimarket/avatars/seed_avatar_mekonnen_hd.jpg',
          isVerified: true,
          createdAt: '2026-12-16T10:00:00.000Z',
        },
        {
          id: 't4',
          name: 'Haile Gebre',
          role: 'Logistics Partner',
          reviewerRole: 'DELIVERY_WORKER',
          location: 'Addis Ababa',
          rating: 4,
          quote: 'Accurate pickup pins and clear handover OTP.',
          avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798635482/agrimarket/avatars/seed_avatar_haile_hd.jpg',
          isVerified: true,
          createdAt: '2026-12-15T10:00:00.000Z',
        },
      ],
    })
  );

  assert.match(html, /4\.8/);
  assert.match(html, /Verified Order/);
  assert.match(html, /Fresh Red Tomatoes/);
  assert.match(html, /Partner Reply:/);
  assert.match(html, /seed_avatar_kidist_hd\.jpg/);
  assert.match(html, /All Voices/);
  assert.match(html, /Buyers/);
  assert.match(html, /Farmers/);
  assert.match(html, /Logistics/);
  assert.match(html, /Go to slide 2/);
});

test('MapLibre sprite missing resolver and cross-portal NotificationBellMenu with See more & deep links work across Web', async () => {
  const mapInnerSrc = fs.readFileSync(path.join(FE_SRC, 'components', 'map', 'LocationMapInner.tsx'), 'utf8');
  assert.match(mapInnerSrc, /setMissingStyleImageResolver/);
  assert.match(mapInnerSrc, /styleimagemissing/);
  assert.match(mapInnerSrc, /could not be loaded/);

  for (const relPath of [
    ['components', 'layout', 'Header.tsx'],
    ['components', 'admin', 'AdminHeader.tsx'],
    ['components', 'superadmin', 'SuperadminHeader.tsx'],
    ['components', 'farmer', 'FarmerHeaderControls.tsx'],
    ['app', 'dashboard', 'buyer', 'page.tsx'],
    ['app', 'dashboard', 'worker', 'page.tsx'],
  ]) {
    const src = fs.readFileSync(path.join(FE_SRC, ...relPath), 'utf8');
    assert.match(src, /NotificationBellMenu/, `Expected NotificationBellMenu in ${relPath.join('/')}`);
  }

  const bellSrc = fs.readFileSync(path.join(FE_SRC, 'components', 'layout', 'NotificationBellMenu.tsx'), 'utf8');
  assert.match(bellSrc, /See more notifications/);
  assert.match(bellSrc, /Mark all read/);

  const { resolveWebNotificationHref, getWebNotificationsPageHref } = await import('../lib/notificationApi.ts');
  assert.equal(getWebNotificationsPageHref('ADMIN'), '/dashboard/admin/notifications');
  assert.equal(getWebNotificationsPageHref('SUPERADMIN'), '/dashboard/superadmin/notifications');
  assert.equal(getWebNotificationsPageHref('FARMER'), '/dashboard/farmer/notifications');
  assert.equal(getWebNotificationsPageHref('DELIVERY_WORKER'), '/dashboard/worker/notifications');
  assert.equal(getWebNotificationsPageHref('BUYER'), '/dashboard/buyer/notifications');

  assert.equal(
    resolveWebNotificationHref({ type: 'ADMIN_WITHDRAWAL_REQUEST' }, 'ADMIN'),
    '/dashboard/admin/transactions/withdrawals'
  );
  assert.equal(
    resolveWebNotificationHref(
      { type: 'DIRECT_MESSAGE', metadata: { conversationId: 'c42', actionPath: '/shared/messages/c42' } },
      'BUYER'
    ),
    '/dashboard/buyer?tab=messages&conversationId=c42'
  );
  assert.equal(
    resolveWebNotificationHref({ type: 'FARMER_WITHDRAWAL' }, 'FARMER'),
    '/dashboard/farmer/earnings'
  );
  assert.equal(
    resolveWebNotificationHref({ type: 'DELIVERY_OFFER' }, 'DELIVERY_WORKER'),
    '/dashboard/worker?tab=offers'
  );
});

test('Web buyer checkout supports optional delivery toggle, self-pickup handover, and real Admin orders/moderation/reports contracts', () => {
  const buyerPage = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'buyer', 'page.tsx'), 'utf8');
  const buyerApi = fs.readFileSync(path.join(FE_SRC, 'lib', 'buyerApi.ts'), 'utf8');
  const buyerOrdersTab = fs.readFileSync(path.join(FE_SRC, 'components', 'buyer', 'BuyerOrdersTab.tsx'), 'utf8');
  const farmerOrdersPage = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'farmer', 'orders', 'page.tsx'), 'utf8');
  const adminOrdersPage = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'admin', 'orders', 'page.tsx'), 'utf8');
  const adminModPage = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'admin', 'moderation', 'page.tsx'), 'utf8');
  const adminReportsPage = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'admin', 'reports', 'page.tsx'), 'utf8');

  assert.match(buyerApi, /requiresDelivery\?: boolean/);
  assert.match(buyerPage, /Delivery needed/);
  assert.match(buyerPage, /Free \(ETB 0\)/);
  assert.match(buyerPage, /requiresDelivery/);
  assert.match(buyerOrdersTab, /Self-Pickup/);
  assert.match(farmerOrdersPage, /Self-Pickup/i);
  assert.match(farmerOrdersPage, /Complete Pickup/);
  assert.match(adminOrdersPage, /requiresDelivery/);
  assert.match(adminOrdersPage, /allowedNextStatuses/);
  assert.match(adminModPage, /AdminReviewModeration/);
  assert.match(adminReportsPage, /statusBreakdown/);
});
