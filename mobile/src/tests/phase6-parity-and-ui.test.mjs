import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOB_SRC = path.resolve(__dirname, '..');

function listScreenFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listScreenFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

test('Mobile farmer earnings & buyer multi-farmer order screens match V1 backend contracts', () => {
  const earningsSrc = fs.readFileSync(path.join(MOB_SRC, 'app', '(farmer)', 'earnings.tsx'), 'utf8');
  const orderDetailSrc = fs.readFileSync(path.join(MOB_SRC, 'app', 'shared', 'order', '[id].tsx'), 'utf8');
  const orderCardSrc = fs.readFileSync(path.join(MOB_SRC, 'components', 'cards.tsx'), 'utf8');
  const loginSrc = fs.readFileSync(path.join(MOB_SRC, 'app', '(auth)', 'login.tsx'), 'utf8');

  assert.match(earningsSrc, /submitted for admin verification/i);
  assert.match(earningsSrc, /Submit Request/);
  assert.match(earningsSrc, /pendingWithdrawals/);
  assert.match(orderDetailSrc, /Per-Farm Shipments/);
  assert.match(orderDetailSrc, /Manage \/ Track Shipment/);
  assert.match(orderCardSrc, /childCount > 1/);
  assert.equal(loginSrc.includes('/* language toggle */'), false);
  assert.equal(loginSrc.includes('/* theme toggle */'), false);
  assert.match(loginSrc, /cycleLanguage/);
  assert.match(loginSrc, /toggleTheme/);
});

test('V1 notification scope keeps remote push registration optional/deferred without expo-notifications dependency', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(MOB_SRC, '..', 'package.json'), 'utf8'));
  const pushSrc = fs.readFileSync(path.join(MOB_SRC, 'services', 'pushNotifications.ts'), 'utf8');

  assert.equal(Boolean(pkg.dependencies?.['expo-notifications']), false);
  assert.match(pushSrc, /Degrades cleanly to no-op/);
});

test('All mobile app screens implement dynamic theme tokens and safe-area awareness', () => {
  const screens = listScreenFiles(path.join(MOB_SRC, 'app'));
  assert.ok(screens.length >= 50);

  for (const filePath of screens) {
    const src = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(MOB_SRC, filePath);
    assert.match(
      src,
      /useThemeColors|useTheme\(|ConversationListView|Redirect/,
      `Screen missing dynamic theme hook: ${rel}`
    );
    assert.match(
      src,
      /useSafeAreaInsets|SafeAreaView|ConversationListView|Redirect|Stack|Tabs/,
      `Screen missing safe area handling: ${rel}`
    );
  }
});

test('Mobile header uses globe-only compact LanguageSelector and circle-only HeaderProfileAvatar', async () => {
  const { LanguageSelector } = await import('../components/LanguageSelector.tsx');
  const { HeaderProfileAvatar } = await import('../components/HeaderProfileAvatar.tsx');

  const langHtml = renderToStaticMarkup(React.createElement(LanguageSelector, { variant: 'compact' }));
  const visibleLangText = langHtml.replace(/<[^>]+>/g, '').trim();
  assert.match(langHtml, /globe-outline/);
  assert.equal(visibleLangText, '');
  assert.equal(langHtml.includes('chevron'), false);

  const avatarHtml = renderToStaticMarkup(React.createElement(HeaderProfileAvatar));
  const visibleAvatarText = avatarHtml.replace(/<[^>]+>/g, '').trim();
  assert.match(avatarHtml, /Open profile menu/);
  assert.match(visibleAvatarText, /^[A-Z]{1,2}$/);
  assert.equal(avatarHtml.includes('chevron'), false);
  assert.equal(visibleAvatarText.includes('Sign Out'), false);

  const dashDesignSrc = fs.readFileSync(path.join(MOB_SRC, 'components', 'DashboardDesign.tsx'), 'utf8');
  const buyerHomeSrc = fs.readFileSync(path.join(MOB_SRC, 'app', '(buyer)', 'home.tsx'), 'utf8');
  assert.match(dashDesignSrc, /HeaderProfileAvatar/);
  assert.match(dashDesignSrc, /LanguageSelector/);
  assert.match(dashDesignSrc, /HeaderNotificationBell/);
  assert.match(buyerHomeSrc, /HeaderProfileAvatar/);
  assert.match(buyerHomeSrc, /LanguageSelector/);
  assert.match(buyerHomeSrc, /HeaderNotificationBell/);
});

test('Mobile notification bell dropdown includes See more, Mark all read, and role deep-link routing', async () => {
  const { resolveMobileNotificationRoute, getMobileNotificationsPageRoute } = await import(
    '../utils/notificationLinks.ts'
  );

  assert.equal(getMobileNotificationsPageRoute('BUYER'), '/shared/notifications');
  assert.equal(getMobileNotificationsPageRoute('FARMER'), '/(farmer)/notifications');
  assert.equal(getMobileNotificationsPageRoute('DELIVERY_WORKER'), '/(driver)/notifications');

  assert.deepEqual(
    resolveMobileNotificationRoute({ type: 'ORDER_SHIPPED', metadata: { orderId: 'ord-9' } }, 'BUYER'),
    { pathname: '/shared/order/[id]', params: { id: 'ord-9' } }
  );
  assert.equal(
    resolveMobileNotificationRoute({ type: 'FARMER_WITHDRAWAL' }, 'FARMER'),
    '/(farmer)/earnings'
  );
  assert.deepEqual(
    resolveMobileNotificationRoute({ type: 'DIRECT_MESSAGE', metadata: { conversationId: 'conv-7' } }, 'FARMER'),
    { pathname: '/shared/messages/[id]', params: { id: 'conv-7' } }
  );
  assert.equal(
    resolveMobileNotificationRoute({ type: 'SHIPMENT_ASSIGNED' }, 'DELIVERY_WORKER'),
    '/(driver)/intercity'
  );

  const bellSrc = fs.readFileSync(path.join(MOB_SRC, 'components', 'HeaderNotificationBell.tsx'), 'utf8');
  assert.match(bellSrc, /See more notifications/);
  assert.match(bellSrc, /Mark all read/);
  assert.match(bellSrc, /resolveMobileNotificationRoute/);

  const screenSrc = fs.readFileSync(path.join(MOB_SRC, 'components', 'MobileNotificationsScreen.tsx'), 'utf8');
  assert.match(screenSrc, /markAllRead/);
  assert.match(screenSrc, /resolveMobileNotificationRoute/);
});

test('Mobile buyer checkout supports optional Delivery needed toggle and Free Self-Pickup pricing', () => {
  const checkoutSrc = fs.readFileSync(path.join(MOB_SRC, 'app', '(buyer)', 'checkout.tsx'), 'utf8');
  const buyerApiSrc = fs.readFileSync(path.join(MOB_SRC, 'services', 'buyerApi.ts'), 'utf8');
  const typesSrc = fs.readFileSync(path.join(MOB_SRC, 'types', 'index.ts'), 'utf8');

  assert.match(checkoutSrc, /requiresDelivery/);
  assert.match(checkoutSrc, /Delivery needed/);
  assert.match(checkoutSrc, /Free Self-Pickup/);
  assert.match(checkoutSrc, /Free \(ETB 0\)/);
  assert.match(checkoutSrc, /Customer Farm Self-Pickup/);
  assert.match(buyerApiSrc, /requiresDelivery\?: boolean/);
  assert.match(typesSrc, /requiresDelivery\?: boolean/);
});
