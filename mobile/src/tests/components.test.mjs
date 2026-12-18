import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { FarmerCard, OrderCard } from '../components/cards.tsx';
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
