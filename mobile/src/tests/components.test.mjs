import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { FarmerCard, OrderCard, ProductCard } from '../components/cards.tsx';
import { NearestFarmersLocationModal } from '../components/location/NearestFarmersLocationModal.tsx';
import { StatusBadge } from '../components/ui.tsx';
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

test('NearestFarmersLocationModal prompts to enable location when off and shows nearest farmers header when on', () => {
  const enableHtml = renderToStaticMarkup(
    React.createElement(NearestFarmersLocationModal, {
      gps: null,
      permissionStatus: 'undetermined',
      enablePromptOpen: true,
      nearestPopupOpen: false,
      onEnableLocation: () => {},
      onDismissEnablePrompt: () => {},
      onCloseNearestPopup: () => {},
    })
  );
  assert.match(enableHtml, /Enable Your Location/);
  assert.match(enableHtml, /Enable Location/);

  const nearestHtml = renderToStaticMarkup(
    React.createElement(NearestFarmersLocationModal, {
      gps: { latitude: 9.01, longitude: 38.76, timestamp: Date.now() },
      permissionStatus: 'granted',
      enablePromptOpen: false,
      nearestPopupOpen: true,
      onEnableLocation: () => {},
      onDismissEnablePrompt: () => {},
      onCloseNearestPopup: () => {},
    })
  );
  assert.match(nearestHtml, /Nearest Verified Farmers/);
  assert.match(nearestHtml, /Shop Nearest/);
});
