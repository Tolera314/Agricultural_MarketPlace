import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { ThemeProvider } from '../contexts/ThemeContext.tsx';
import { ToastProvider } from '../contexts/ToastContext.tsx';
import { GateHandoverModal } from '../components/farmer/GateHandoverModal.tsx';
import { ProductForm } from '../components/farmer/ProductForm.tsx';
import { FarmerPostComposer } from '../components/social/FarmerPostComposer.tsx';
import { farmerApi } from '../services/farmerApi.ts';
import { logisticsApi } from '../services/logisticsApi.ts';
import { socialApi } from '../services/socialApi.ts';
import {
  FARMER_ACTIVITY_CATEGORIES,
  formatEarningsCsvStatement,
  HANDLING_REQUIREMENT_OPTIONS,
  normalizeQualityGrade,
  QUALITY_GRADE_OPTIONS,
  validateGateHandover,
  validatePostComposer,
  validateProductForm,
  validateWithdrawal,
} from '../utils/farmerValidation.ts';

test('Farmer enums match backend Prisma & PostService schemas', () => {
  assert.deepEqual(
    FARMER_ACTIVITY_CATEGORIES.map((c) => c.value).sort(),
    [
      'CROP_MANAGEMENT',
      'FERTILIZING',
      'GENERAL',
      'HARVESTING',
      'IRRIGATION',
      'LAND_PREPARATION',
      'PLANTING',
      'PRODUCT_PREPARATION',
      'PROGRESS',
    ]
  );

  assert.deepEqual(
    QUALITY_GRADE_OPTIONS.map((q) => q.value),
    ['A', 'B', 'C', 'UNGRADED']
  );

  assert.deepEqual(
    HANDLING_REQUIREMENT_OPTIONS.map((h) => h.value),
    [
      'STANDARD_DRY',
      'VENTILATED_CRATE',
      'COLD_CHAIN_REFRIGERATED',
      'FRAGILE_PERISHABLE',
      'BULK_GRAIN_SACK',
    ]
  );

  assert.equal(normalizeQualityGrade('Grade A'), 'A');
  assert.equal(normalizeQualityGrade('b'), 'B');
  assert.equal(normalizeQualityGrade('unknown'), 'UNGRADED');
});

test('ProductForm, PostComposer, GateHandover, and Withdrawal validators enforce all bounds', () => {
  assert.match(String(validateProductForm({ name: '', pricePerUnit: 50, stockQuantity: 10 })), /required/);
  assert.match(String(validateProductForm({ name: 'Teff', pricePerUnit: 0, stockQuantity: 10 })), /positive/);
  assert.match(String(validateProductForm({ name: 'Teff', pricePerUnit: 120, stockQuantity: -1 })), /negative/);
  assert.match(
    String(
      validateProductForm({
        name: 'Teff',
        pricePerUnit: 120,
        stockQuantity: 100,
        intercityEligible: true,
        minBulkOrderQty: 0,
      })
    ),
    /bulk order/
  );
  assert.equal(
    validateProductForm({
      name: 'Red Onion',
      pricePerUnit: 85,
      stockQuantity: 500,
      minOrderQty: 5,
      intercityEligible: true,
      minBulkOrderQty: 100,
      cargoVolumePerUnitM3: 0.004,
    }),
    null
  );

  assert.match(
    String(validatePostComposer({ contentType: 'TEXT', textContent: '   ', hasImage: false })),
    /Write a farm update/
  );
  assert.match(
    String(validatePostComposer({ contentType: 'IMAGE', textContent: 'Fresh harvest', hasImage: false })),
    /Select or capture/
  );
  assert.equal(validatePostComposer({ contentType: 'IMAGE', textContent: '', hasImage: true }), null);

  assert.match(
    String(validateGateHandover({ collectedQuantityKg: 0, packageCount: 5, farmerConfirmed: true })),
    /weight/
  );
  assert.match(
    String(validateGateHandover({ collectedQuantityKg: 400, packageCount: 8, farmerConfirmed: false })),
    /Confirm physical scale/
  );
  assert.equal(validateGateHandover({ collectedQuantityKg: 400, packageCount: 8, farmerConfirmed: true }), null);

  assert.match(
    String(validateWithdrawal({ amount: 5000, availableBalance: 3200, destination: 'Telebirr', accountNumber: '0911223344' })),
    /exceeds available/
  );
  assert.match(
    String(validateWithdrawal({ amount: 500, availableBalance: 3200, destination: 'Telebirr', accountNumber: '12' })),
    /account number/
  );
  assert.equal(
    validateWithdrawal({ amount: 1500, availableBalance: 3200, destination: 'Telebirr', accountNumber: '+251911223344' }),
    null
  );

  const csv = formatEarningsCsvStatement(
    [{ id: 't1', type: 'Order Payout', orderId: '#AG-1234', date: 'Dec 23', amount: '+ETB 1500', status: 'COMPLETED' }],
    { availableBalance: 1500, pendingSettlement: 400, lifetimeRevenue: 9000 }
  );
  assert.match(csv, /Available Balance: ETB 1,500/);
  assert.match(csv, /"Order Payout","#AG-1234"/);
});

test('Farmer, social post, and bulk gate handover API endpoints send expected methods and payloads', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', body: init.body });
    return new Response(
      JSON.stringify({ success: true, data: { id: 'ok-1', imageUrl: 'https://cdn.example/post.jpg' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    await socialApi.uploadPostImage({ uri: 'file:///tmp/farm.jpg', name: 'farm.jpg', type: 'image/jpeg' });
    await socialApi.createPost({
      contentType: 'IMAGE',
      activityCategory: 'PRODUCT_PREPARATION',
      textContent: 'Sorted and bagged at sunrise',
      imageUrl: 'https://cdn.example/post.jpg',
    });
    await logisticsApi.confirmFarmerAvailability('ord-45');
    await logisticsApi.confirmPickup('shp-9', 'pk-2', {
      collectedQuantityKg: 450,
      packageCount: 9,
      cargoCondition: 'PRIME_HARVEST',
      farmerConfirmed: true,
    });
    await farmerApi.requestWithdrawal({
      amount: 2000,
      destination: 'CBE',
      accountNumber: '1000123456789',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(calls.length, 5);
  assert.match(calls[0].url, /\/api\/posts\/upload-image$/);
  assert.match(calls[1].url, /\/api\/posts$/);
  assert.equal(JSON.parse(calls[1].body).activityCategory, 'PRODUCT_PREPARATION');
  assert.match(calls[2].url, /\/api\/logistics\/farmer\/orders\/ord-45\/confirm-availability$/);
  assert.equal(calls[2].method, 'PATCH');
  assert.match(calls[3].url, /\/api\/logistics\/shipments\/shp-9\/pickups\/pk-2\/confirm$/);
  assert.equal(JSON.parse(calls[3].body).farmerConfirmed, true);
  assert.match(calls[4].url, /\/api\/farmer\/withdraw$/);
  assert.equal(JSON.parse(calls[4].body).accountNumber, '1000123456789');
});

test('Farmer GateHandoverModal, FarmerPostComposer (locked & verified), and ProductForm render cleanly', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      { initialMode: 'light' },
      React.createElement(
        ToastProvider,
        null,
        React.createElement(GateHandoverModal, {
          visible: true,
          pickup: {
            id: 'pk-1',
            shipmentId: 'shp-1',
            pickupSequence: 2,
            pickupAddress: 'Ziway Cooperative Gate',
            collectedQuantityKg: 500,
            shipment: {
              trackingNumber: 'SHP-7788',
              worker: { fullName: 'Dawit Haile', deliveryProfile: { vehiclePlate: 'ET-9921' } },
            },
          },
          onClose: () => {},
          onConfirmed: () => {},
        }),
        React.createElement(FarmerPostComposer, {
          isVerified: false,
          verificationStatus: 'PENDING',
          onPostPublished: () => {},
        }),
        React.createElement(FarmerPostComposer, {
          isVerified: true,
          verificationStatus: 'VERIFIED',
          onPostPublished: () => {},
        }),
        React.createElement(ProductForm, {
          mode: 'edit',
          verificationStatus: 'VERIFIED',
          initialProduct: {
            id: 'prod-1',
            name: 'Roma Tomatoes',
            pricePerUnit: 75,
            unit: 'kg',
            stockQuantity: 400,
            qualityGrade: 'A',
            intercityEligible: true,
            minBulkOrderQty: 100,
            handlingRequirement: 'VENTILATED_CRATE',
          },
          onSaved: () => {},
        })
      )
    )
  );

  assert.match(html, /Gate Handover #SHP-7788/);
  assert.match(html, /Dawit Haile/);
  assert.match(html, /Farm Verification Required/);
  assert.match(html, /Share Farm Activity/);
  assert.match(html, /Roma Tomatoes/);
  assert.match(html, /Inter-City Bulk Logistics/);
  assert.match(html, /Ventilated Crate/);
});
