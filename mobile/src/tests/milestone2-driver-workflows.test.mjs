import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { AuthProvider } from '../contexts/AuthContext.tsx';
import { ThemeProvider } from '../contexts/ThemeContext.tsx';
import { ToastProvider } from '../contexts/ToastContext.tsx';
import { PickupChecklistModal } from '../components/driver/PickupChecklistModal.tsx';
import { ProofOfDeliveryModal } from '../components/driver/ProofOfDeliveryModal.tsx';
import { ReportIncidentModal } from '../components/driver/ReportIncidentModal.tsx';
import { CodReconciliationModal } from '../components/driver/CodReconciliationModal.tsx';
import { ApiClientError } from '../services/api.ts';
import { logisticsApi } from '../services/logisticsApi.ts';
import { workerApi } from '../services/workerApi.ts';
import {
  clearOfflineActionsForUser,
  getQueuedOfflineActions,
  setOfflineActionQueueStorage,
} from '../services/offlineActionQueue.ts';
import { executeOrQueueOffline } from '../utils/offlineDispatch.ts';
import {
  computeCodSelectedTotal,
  computeOfferSecondsLeft,
  formatOfferCountdown,
  formatOtpErrorGuidance,
  NEXT_SHIPMENT_MILESTONE,
  validateCodRemittance,
  validatePodSubmission,
  WORKER_INCIDENT_REASONS,
} from '../utils/driverValidation.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: async (k) => (map.has(k) ? map.get(k) : null),
    setItem: async (k, v) => {
      map.set(k, String(v));
    },
    removeItem: async (k) => {
      map.delete(k);
    },
  };
}

test('Driver offer countdown math handles expiresAt, expiry clamping, and mm:ss formatting', () => {
  const base = 1_700_000_000_000;
  const activeOffer = {
    offerId: 'o1',
    jobId: 'j1',
    orderId: 'ord1',
    expiresAt: new Date(base + 125_000).toISOString(),
  };
  assert.equal(computeOfferSecondsLeft(activeOffer, base), 125);
  assert.equal(formatOfferCountdown(125), '02:05');

  const expiredOffer = {
    ...activeOffer,
    expiresAt: new Date(base - 5_000).toISOString(),
  };
  assert.equal(computeOfferSecondsLeft(expiredOffer, base), 0);
  assert.equal(formatOfferCountdown(0), '00:00');
  assert.equal(computeOfferSecondsLeft({ offerId: 'o2', jobId: 'j2', orderId: 'ord2', secondsLeft: 42 }, base), 42);
});

test('POD validation enforces OTP/photo/notes, OTP format, COD confirmation checkbox, and 410/429 guidance', () => {
  assert.match(
    String(
      validatePodSubmission({
        otpCode: '',
        proofPhotoUrl: null,
        notes: '',
        isCod: false,
        cashConfirmed: false,
      })
    ),
    /OTP code/
  );

  assert.match(
    String(
      validatePodSubmission({
        otpCode: '12ab',
        proofPhotoUrl: null,
        notes: '',
        isCod: false,
        cashConfirmed: false,
      })
    ),
    /4 to 8 digits/
  );

  assert.match(
    String(
      validatePodSubmission({
        otpCode: '749201',
        proofPhotoUrl: null,
        notes: '',
        isCod: true,
        cashConfirmed: false,
        totalAmount: 1850,
        buyerName: 'Selam',
      })
    ),
    /1,850.*Selam/
  );

  assert.equal(
    validatePodSubmission({
      otpCode: '749201',
      proofPhotoUrl: null,
      notes: '',
      isCod: true,
      cashConfirmed: true,
      totalAmount: 1850,
      buyerName: 'Selam',
    }),
    null
  );

  assert.equal(
    validatePodSubmission({
      otpCode: '',
      proofPhotoUrl: 'https://cdn.example/pod.jpg',
      notes: '',
      isCod: false,
      cashConfirmed: false,
    }),
    null
  );

  const expiredGuide = formatOtpErrorGuidance(410, 'Expired');
  assert.equal(expiredGuide.expired, true);
  assert.equal(expiredGuide.lockedOut, false);
  assert.match(expiredGuide.message, /Refresh Expired OTP/);

  const lockGuide = formatOtpErrorGuidance(429, 'Locked');
  assert.equal(lockGuide.lockedOut, true);
  assert.match(lockGuide.message, /Contact Dispatch Support/);
});

test('COD reconciliation helper sums selected pending amounts and validates reference details', () => {
  const recs = [
    { id: 'r1', amount: 450, status: 'PENDING' },
    { id: 'r2', amount: 750, status: 'PENDING' },
    { id: 'r3', amount: 1200, status: 'SUBMITTED' },
  ];

  assert.equal(computeCodSelectedTotal(recs, ['r1', 'r2']), 1200);
  assert.equal(computeCodSelectedTotal(recs, ['r1']), 450);

  assert.match(
    String(validateCodRemittance({ selectedIds: [], paymentService: 'Telebirr', referenceNumber: 'TXN123' })),
    /Select at least one/
  );
  assert.match(
    String(validateCodRemittance({ selectedIds: ['r1'], paymentService: 'Telebirr', referenceNumber: '12' })),
    /reference number/
  );
  assert.equal(
    validateCodRemittance({ selectedIds: ['r1', 'r2'], paymentService: 'Telebirr', referenceNumber: 'TXN-998811' }),
    null
  );
});

test('executeOrQueueOffline queues transient network failures and rethrows 4xx/maintenance rejections', async () => {
  setOfflineActionQueueStorage(createMemoryStorage());
  await clearOfflineActionsForUser('drv-9');

  const onlineRes = await executeOrQueueOffline({
    userId: 'drv-9',
    actionType: 'DELIVERY_STATUS',
    endpoint: '/api/worker/deliveries/j1/status',
    method: 'PATCH',
    payload: { status: 'HEADING_TO_PICKUP' },
    label: 'Head to Pickup',
    execute: async () => ({ ok: true }),
  });
  assert.equal(onlineRes.mode, 'synced');

  const offlineRes = await executeOrQueueOffline({
    userId: 'drv-9',
    actionType: 'INTERCITY_MILESTONE',
    endpoint: '/api/logistics/shipments/s1/milestone',
    method: 'POST',
    payload: { status: 'IN_TRANSIT' },
    label: 'Start Highway Transit',
    execute: async () => {
      throw new ApiClientError({ status: 0, message: 'Network error', code: 'NETWORK_ERROR' });
    },
  });
  assert.equal(offlineRes.mode, 'queued');
  assert.equal((await getQueuedOfflineActions('drv-9')).length, 1);

  await assert.rejects(
    () =>
      executeOrQueueOffline({
        userId: 'drv-9',
        actionType: 'DELIVERY_STATUS',
        endpoint: '/api/worker/deliveries/j1/status',
        method: 'PATCH',
        payload: { status: 'DELIVERED' },
        label: 'Complete',
        execute: async () => {
          throw new ApiClientError({ status: 409, message: 'Invalid state', code: 'CONFLICT' });
        },
      }),
    (err) => err instanceof ApiClientError && err.status === 409
  );
  assert.equal((await getQueuedOfflineActions('drv-9')).length, 1);

  await assert.rejects(
    () =>
      executeOrQueueOffline({
        userId: 'drv-9',
        actionType: 'INCIDENT_REPORT',
        endpoint: '/api/worker/deliveries/j1/incident',
        method: 'POST',
        payload: { reasonCode: 'OTHER', description: 'Issue' },
        label: 'Incident',
        execute: async () => {
          throw new ApiClientError({ status: 503, message: 'Maintenance', code: 'MAINTENANCE_MODE' });
        },
      }),
    (err) => err instanceof ApiClientError && err.code === 'MAINTENANCE_MODE'
  );

  await clearOfflineActionsForUser('drv-9');
});

test('Milestone 2 API extensions (workerApi.uploadProof 45s timeout and logisticsApi.reportIncident delay hours) work cleanly', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method, body: init.body });
    return new Response(
      JSON.stringify({ success: true, data: { secureUrl: 'https://cdn.example/proof.jpg' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const uploadRes = await workerApi.uploadProof('job-1', 'file:///tmp/p.jpg', 'p.jpg', 'image/jpeg');
    assert.equal(uploadRes.data.secureUrl, 'https://cdn.example/proof.jpg');

    await logisticsApi.reportIncident('shp-1', {
      type: 'DELAY',
      severity: 'HIGH',
      title: 'Bridge construction delay',
      estimatedDelayHours: 3,
      latitude: 8.55,
      longitude: 39.27,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /\/api\/worker\/deliveries\/upload-proof$/);
  assert.match(calls[1].url, /\/api\/logistics\/shipments\/shp-1\/incidents$/);
  const sentIncident = JSON.parse(calls[1].body);
  assert.equal(sentIncident.estimatedDelayHours, 3);
  assert.equal(sentIncident.severity, 'HIGH');
  assert.equal(NEXT_SHIPMENT_MILESTONE.SCHEDULED.status, 'PICKUP_IN_PROGRESS');
  assert.equal(NEXT_SHIPMENT_MILESTONE.UNLOADING, null);
  assert.equal(WORKER_INCIDENT_REASONS.length, 8);
});

test('Driver modals (PickupChecklist, ProofOfDelivery, ReportIncident, CodReconciliation) render cleanly', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(
        ThemeProvider,
        { initialMode: 'light' },
        React.createElement(
          ToastProvider,
          null,
          React.createElement(PickupChecklistModal, {
            visible: true,
            job: { id: 'job-1', product: 'Red Teff', quantityKg: 40 },
            onClose: () => {},
            onConfirm: () => {},
          }),
          React.createElement(ProofOfDeliveryModal, {
            visible: true,
            job: {
              id: 'job-1',
              orderId: 'ord-99',
              paymentMethod: 'CASH_ON_DELIVERY',
              totalAmount: 2400,
              buyerName: 'Bekele',
            },
            onClose: () => {},
            onCompleted: () => {},
          }),
          React.createElement(ReportIncidentModal, {
            visible: true,
            jobId: 'job-1',
            orderId: 'ord-99',
            onClose: () => {},
            onReported: () => {},
          }),
          React.createElement(CodReconciliationModal, {
            visible: true,
            records: [
              { id: 'c1', jobId: 'job-1', amount: 2400, status: 'PENDING', createdAt: '2026-12-20T10:00:00Z' },
            ],
            onClose: () => {},
            onRemitted: () => {},
          })
        )
      )
    )
  );

  assert.match(html, /Pickup Handover Checklist/);
  assert.match(html, /Red Teff/);
  assert.match(html, /Cash on Delivery Collection Required/);
  assert.match(html, /2,400/);
  assert.match(html, /Report Delivery Incident/);
  assert.match(html, /Remit Cash on Delivery/);
});
