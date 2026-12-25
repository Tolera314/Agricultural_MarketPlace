import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { FarmerCard, OrderCard, ProductCard } from '../components/cards.tsx';
import { FloatingTabBar } from '../components/FloatingTabBar.tsx';
import { StatusBadge } from '../components/ui.tsx';
import { ThemeProvider } from '../contexts/ThemeContext.tsx';
import { homeRouteForRole } from '../app/index.tsx';

test('FarmerCard shows "No ratings yet" when there are zero reviews and real average when rated', () => {
  const unratedHtml = renderToStaticMarkup(
    React.createElement(FarmerCard, {
      farmer: {
        id: 'f1',
        name: 'Dawit Kebede',
        farmName: 'Rift Valley Farm',
        rating: 0,
        reviewsCount: 0,
      },
    })
  );
  assert.match(unratedHtml, /No ratings yet/);
  assert.doesNotMatch(unratedHtml, /0\.0/);

  const ratedHtml = renderToStaticMarkup(
    React.createElement(FarmerCard, {
      farmer: {
        id: 'f2',
        name: 'Abebe Tadesse',
        farmName: 'Green Highlands',
        averageRating: 4.8,
        reviewsCount: 12,
      },
    })
  );
  assert.match(ratedHtml, /4\.8 \(12\)/);
  assert.doesNotMatch(ratedHtml, /No ratings yet/);
});

test('OrderCard renders multi-item orders and farmer single-item productName summaries', () => {
  const farmerOrderHtml = renderToStaticMarkup(
    React.createElement(OrderCard, {
      order: {
        id: 'ord-123456',
        orderNumber: '#AGRI-123456',
        status: 'READY_FOR_PICKUP',
        productName: 'Fresh Tomatoes',
        quantity: 25,
        totalAmount: 1500,
      },
    })
  );
  assert.match(farmerOrderHtml, /#AGRI-123456/);
  assert.match(farmerOrderHtml, /Fresh Tomatoes ×25/);
  assert.match(farmerOrderHtml, /Ready For Pickup/);
  assert.match(farmerOrderHtml, /1,500/);
});

test('StatusBadge formats backend delivery and order lifecycle statuses', () => {
  const headingHtml = renderToStaticMarkup(
    React.createElement(StatusBadge, { status: 'HEADING_TO_PICKUP' })
  );
  assert.match(headingHtml, /Heading To Pickup/);

  const transitHtml = renderToStaticMarkup(
    React.createElement(StatusBadge, { status: 'EN_ROUTE' })
  );
  assert.match(transitHtml, /En Route/);
});

test('homeRouteForRole maps each platform role to its expected mobile entry route', () => {
  assert.equal(homeRouteForRole('FARMER'), '/(farmer)/dashboard');
  assert.equal(homeRouteForRole('BUYER'), '/(buyer)/home');
  assert.equal(homeRouteForRole('DELIVERY_WORKER'), '/(driver)/dashboard');
  assert.equal(homeRouteForRole('ADMIN'), '/admin-blocked');
  assert.equal(homeRouteForRole('SUPERADMIN'), '/admin-blocked');
  assert.equal(homeRouteForRole(null), '/(auth)/login');
});

test('ProductCard renders minimalist collapsed state with details tucked behind chevron', () => {
  const html = renderToStaticMarkup(
    React.createElement(ProductCard, {
      product: {
        id: 'p1',
        name: 'Fresh Red Tomatoes',
        pricePerUnit: 120,
        unit: 'kg',
        stockQuantity: 45,
        farmerName: 'Abebe',
        farmName: 'Sheger Farm',
        originCity: 'Addis Ababa',
        distanceKm: 1.8,
        imageUrl: 'https://example.com/t.jpg',
      },
      showFarmer: true,
      onAddToCart: () => {},
    })
  );
  assert.match(html, /Fresh Red Tomatoes/);
  assert.match(html, /ETB 120/);
  assert.match(html, /\/kg/);
  assert.match(html, /Add to Cart/);
  assert.match(html, /Details/);
  assert.doesNotMatch(html, /Location:/);
  assert.doesNotMatch(html, /Stock:/);
  assert.doesNotMatch(html, /Sheger Farm/);
});

test('FloatingTabBar moves elevated active focus orb to whichever tab is selected across role layouts', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { SafeAreaProvider } = await import('react-native-safe-area-context');

  const routes = [
    { key: 'k-home', name: 'dashboard' },
    { key: 'k-products', name: 'products' },
    { key: 'k-orders', name: 'orders' },
    { key: 'k-messages', name: 'messages' },
    { key: 'k-profile', name: 'profile' },
  ];
  const items = [
    { name: 'dashboard', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
    { name: 'products', label: 'Products', icon: 'leaf-outline', activeIcon: 'leaf' },
    { name: 'orders', label: 'Orders', icon: 'bag-handle-outline', activeIcon: 'bag-handle', isCenter: true, badgeCount: 2 },
    { name: 'messages', label: 'Messages', icon: 'chatbubbles-outline', activeIcon: 'chatbubbles', badgeCount: 3 },
    { name: 'profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' },
  ];

  const renderTabBar = (index) =>
    renderToStaticMarkup(
      React.createElement(
        SafeAreaProvider,
        null,
        React.createElement(
          ThemeProvider,
          null,
          React.createElement(FloatingTabBar, {
            state: { index, routes },
            emitter: { emit: () => ({ defaultPrevented: false }) },
            navigateToTab: () => {},
            insets: { bottom: 16 },
            items,
          })
        )
      )
    );

  const homeActiveHtml = renderTabBar(0);
  assert.match(homeActiveHtml, /Home/);
  assert.match(homeActiveHtml, /Products/);
  assert.match(homeActiveHtml, /Messages/);
  assert.match(homeActiveHtml, /Profile/);
  assert.match(homeActiveHtml, />3</);
  assert.match(homeActiveHtml, />2</);
  assert.match(homeActiveHtml, /data-icon="home"/);
  assert.match(homeActiveHtml, /data-icon="bag-handle-outline"/);

  const ordersActiveHtml = renderTabBar(2);
  assert.match(ordersActiveHtml, /data-icon="home-outline"/);
  assert.match(ordersActiveHtml, /data-icon="bag-handle"/);

  const buyerHome = await fs.readFile(path.resolve('src/app/(buyer)/home.tsx'), 'utf8');
  const buyerBrowse = await fs.readFile(path.resolve('src/app/(buyer)/browse.tsx'), 'utf8');
  const floatingTabBarSrc = await fs.readFile(path.resolve('src/components/FloatingTabBar.tsx'), 'utf8');
  assert.doesNotMatch(buyerHome, /NearestFarmersLocationModal/);
  assert.doesNotMatch(buyerBrowse, /NearestFarmersLocationModal/);
  assert.match(floatingTabBarSrc, /(?:if\s*\(isFocused\)|\{isFocused\s*\?)/);
  assert.doesNotMatch(floatingTabBarSrc, /if \(item\.isCenter\)/);
});

test('Mobile browse FlatLists use distinct column keys, AuthContext avoids require cycles, and shared layout exists', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');

  const browseSrc = await fs.readFile(path.resolve('src/app/(buyer)/browse.tsx'), 'utf8');
  assert.match(browseSrc, /key="browse-products-grid"/);
  assert.match(browseSrc, /key="browse-farmers-list"/);

  const authCtxSrc = await fs.readFile(path.resolve('src/contexts/AuthContext.tsx'), 'utf8');
  assert.doesNotMatch(authCtxSrc, /hooks\/useAutoLocationDiscovery/);
  assert.match(authCtxSrc, /services\/autoLocationSession/);

  const sharedLayoutSrc = await fs.readFile(path.resolve('src/app/shared/_layout.tsx'), 'utf8');
  assert.match(sharedLayoutSrc, /SharedLayout/);

  const motionSrc = await fs.readFile(path.resolve('src/utils/motion.ts'), 'utf8');
  assert.match(motionSrc, /nativeFabricUIManager/);
});
