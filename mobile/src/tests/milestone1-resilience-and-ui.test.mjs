import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  ApiClientError,
  apiFetch,
  setAccessToken,
  setMaintenanceModeHandler,
} from '../services/api.ts';
import { farmerApi } from '../services/farmerApi.ts';
import { workerApi } from '../services/workerApi.ts';
import { socialApi } from '../services/socialApi.ts';
import { logisticsApi } from '../services/logisticsApi.ts';
import {
  clearOfflineActionsForUser,
  dismissFailedOfflineAction,
  enqueueOfflineAction,
  flushOfflineActions,
  getFailedOfflineActions,
  getQueuedOfflineActions,
  setOfflineActionQueueStorage,
} from '../services/offlineActionQueue.ts';
import { sanitizeInternalRedirect, isValidChapaTxRef } from '../utils/navigation.ts';
import {
  inferUploadMetadata,
  MAX_AVATAR_BYTES,
  MAX_MEDIA_BYTES,
  validateMediaAsset,
} from '../services/mediaUpload.ts';
import { ThemeProvider, setThemeStorage, THEME_STORAGE_KEY } from '../contexts/ThemeContext.tsx';
import { ToastProvider } from '../contexts/ToastContext.tsx';
import { useThemeColors } from '../constants/theme.ts';
import { ChipSelector } from '../components/ChipSelector.tsx';
import { RatingBreakdown } from '../components/RatingBreakdown.tsx';
import { RatingModal } from '../components/RatingModal.tsx';
import { ReportModal } from '../components/ReportModal.tsx';
import { RevenueChart } from '../components/RevenueChart.tsx';

function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

test('Phase 0 contract alignment: workerApi, farmerApi, socialApi, and logisticsApi send backend-exact payloads', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  setAccessToken('jwt-phase0');

  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method || 'GET',
      body: init?.body && !(init.body instanceof FormData) ? JSON.parse(String(init.body)) : init?.body ?? null,
    });
    return jsonResponse(200, { success: true, data: {} });
  };

  try {
    await workerApi.reportIncident('job-1', {
      reasonCode: 'ADDRESS_INACCESSIBLE',
      description: 'Road flooded near farm gate',
      evidenceUrl: 'https://cdn.example/flood.jpg',
      latitude: 9.01,
      longitude: 38.74,
      terminateJob: false,
    });
    await workerApi.submitReconciliation({
      reconciliationIds: ['rec-1', 'rec-2'],
      paymentService: 'Telebirr',
      referenceNumber: 'TXN-889911',
      notes: 'Deposited at Bole branch',
    });
    await farmerApi.requestWithdrawal({
      amount: 3500,
      destination: 'Telebirr',
      accountNumber: '+251911223344',
    });
    await farmerApi.updateSettings({
      smsOnNewOrder: true,
      courierArrivalNotice: false,
      defaultPayout: { method: 'CBE', account: '1000123456789' },
    });
    await socialApi.submitReport({
      targetType: 'DELIVERY_WORKER',
      targetId: 'drv-1',
      reasonCategory: 'DELIVERY_MISCONDUCT',
      description: 'Arrived 3 hours late without notice',
      relatedOrderId: 'ord-9',
    });
    await socialApi.submitReport({
      targetType: 'FARMER',
      targetId: 'frm-1',
      reason: 'FRAUD_OR_SUSPICIOUS_ACTIVITY',
      explanation: 'Legacy caller explanation',
    });
    await socialApi.getWorkerRatings('drv-1', 2, 10);
    await logisticsApi.acceptShipment('ship-1');
    await logisticsApi.updateMilestone('ship-1', { status: 'IN_TRANSIT', latitude: 8.54, longitude: 39.27 });
    await logisticsApi.confirmPickup('ship-1', 'pick-1', {
      collectedQuantityKg: 420,
      packageCount: 9,
      cargoCondition: 'GOOD',
      farmerConfirmed: true,
    });

    assert.match(calls[0].url, /\/api\/worker\/deliveries\/job-1\/incident$/);
    assert.deepEqual(calls[0].body, {
      reasonCode: 'ADDRESS_INACCESSIBLE',
      description: 'Road flooded near farm gate',
      evidenceUrl: 'https://cdn.example/flood.jpg',
      latitude: 9.01,
      longitude: 38.74,
      terminateJob: false,
    });

    assert.match(calls[1].url, /\/api\/worker\/reconciliations\/submit$/);
    assert.deepEqual(calls[1].body, {
      reconciliationIds: ['rec-1', 'rec-2'],
      paymentService: 'Telebirr',
      referenceNumber: 'TXN-889911',
      notes: 'Deposited at Bole branch',
    });

    assert.match(calls[2].url, /\/api\/farmer\/withdraw$/);
    assert.equal(calls[2].body.amount, 3500);

    assert.match(calls[3].url, /\/api\/farmer\/settings$/);
    assert.equal(calls[3].method, 'PUT');

    assert.match(calls[4].url, /\/api\/reports$/);
    assert.deepEqual(calls[4].body, {
      targetType: 'DELIVERY_WORKER',
      targetId: 'drv-1',
      reasonCategory: 'DELIVERY_MISCONDUCT',
      description: 'Arrived 3 hours late without notice',
      relatedOrderId: 'ord-9',
    });

    // Legacy normalization check
    assert.deepEqual(calls[5].body, {
      targetType: 'FARMER',
      targetId: 'frm-1',
      reasonCategory: 'FRAUD_OR_SUSPICIOUS',
      description: 'Legacy caller explanation',
    });

    assert.match(calls[6].url, /\/api\/ratings\/workers\/drv-1\?page=2&limit=10$/);
    assert.match(calls[7].url, /\/api\/logistics\/shipments\/ship-1\/accept$/);
    assert.match(calls[8].url, /\/api\/logistics\/shipments\/ship-1\/milestone$/);
    assert.match(calls[9].url, /\/api\/logistics\/shipments\/ship-1\/pickups\/pick-1\/confirm$/);
  } finally {
    globalThis.fetch = originalFetch;
    setAccessToken(null);
  }
});

test('apiFetch retries idempotent GET on transient 503, never retries POST or MAINTENANCE_MODE, and surfaces rate limit headers', async () => {
  const originalFetch = globalThis.fetch;
  let getAttempts = 0;
  let postAttempts = 0;
  let maintenanceMsg = null;

  setAccessToken('jwt-resilience');
  setMaintenanceModeHandler((msg) => {
    maintenanceMsg = msg;
  });

  globalThis.fetch = async (url, init) => {
    const endpoint = String(url);
    const method = (init?.method || 'GET').toUpperCase();
    if (endpoint.includes('/transient-get')) {
      getAttempts += 1;
      if (getAttempts < 2) {
        return jsonResponse(503, { success: false, error: { message: 'Temporary overload' } });
      }
      return jsonResponse(200, { success: true, data: { recovered: true } });
    }
    if (endpoint.includes('/unsafe-post')) {
      postAttempts += 1;
      return jsonResponse(503, { success: false, error: { message: 'Upstream unavailable' } });
    }
    if (endpoint.includes('/maintenance')) {
      getAttempts += 1;
      return jsonResponse(503, {
        success: false,
        error: { code: 'MAINTENANCE_MODE', message: 'Scheduled maintenance window' },
      });
    }
    if (endpoint.includes('/ratelimit')) {
      return jsonResponse(
        429,
        { success: false, error: { message: 'Too many requests' } },
        { 'Retry-After': '45' }
      );
    }
    if (method === 'GET' && endpoint.includes('/slow')) {
      await new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const e = new Error('Aborted');
          e.name = 'AbortError';
          reject(e);
        });
      });
    }
    return jsonResponse(200, { success: true, data: {} });
  };

  try {
    const okRes = await apiFetch('/api/buyer/transient-get', {}, { retryDelayMs: 0 });
    assert.equal(getAttempts, 2);
    assert.deepEqual(okRes.data, { recovered: true });

    await assert.rejects(
      () => apiFetch('/api/buyer/unsafe-post', { method: 'POST', body: '{}' }, { retryDelayMs: 0 }),
      (err) => err instanceof ApiClientError && err.status === 503
    );
    assert.equal(postAttempts, 1);

    getAttempts = 0;
    await assert.rejects(
      () => apiFetch('/api/buyer/maintenance', {}, { retryDelayMs: 0 }),
      (err) => err instanceof ApiClientError && err.code === 'MAINTENANCE_MODE'
    );
    assert.equal(getAttempts, 1);
    assert.equal(maintenanceMsg, 'Scheduled maintenance window');

    await assert.rejects(
      () => apiFetch('/api/buyer/ratelimit', {}, { retryDelayMs: 0 }),
      (err) =>
        err instanceof ApiClientError &&
        err.status === 429 &&
        err.code === 'RATE_LIMITED' &&
        err.retryAfterSeconds === 45
    );

    const ac = new AbortController();
    ac.abort();
    await assert.rejects(
      () => apiFetch('/api/buyer/slow', {}, { signal: ac.signal, retryDelayMs: 0 }),
      (err) => err instanceof Error && err.name === 'AbortError'
    );
  } finally {
    globalThis.fetch = originalFetch;
    setAccessToken(null);
    setMaintenanceModeHandler(null);
  }
});

test('offlineActionQueue preserves user isolation, FIFO order, conflict dead-lettering, and retry pauses', async () => {
  const store = new Map();
  setOfflineActionQueueStorage({
    getItem: async (k) => (store.has(k) ? store.get(k) : null),
    setItem: async (k, v) => {
      store.set(k, v);
    },
    removeItem: async (k) => {
      store.delete(k);
    },
  });

  await clearOfflineActionsForUser('worker-1');
  await clearOfflineActionsForUser('worker-2');

  await enqueueOfflineAction({
    userId: 'worker-1',
    type: 'DELIVERY_STATUS',
    endpoint: '/api/worker/deliveries/job-1/status',
    method: 'PATCH',
    payload: { status: 'PICKED_UP' },
    label: 'Mark Picked Up',
  });
  await enqueueOfflineAction({
    userId: 'worker-1',
    type: 'INCIDENT_REPORT',
    endpoint: '/api/worker/deliveries/job-1/incident',
    method: 'POST',
    payload: { reasonCode: 'DELAY', description: 'Heavy traffic' },
    label: 'Incident Report',
  });
  await enqueueOfflineAction({
    userId: 'worker-2',
    type: 'DELIVERY_STATUS',
    endpoint: '/api/worker/deliveries/job-9/status',
    method: 'PATCH',
    payload: { status: 'EN_ROUTE' },
    label: 'Other Driver Action',
  });

  assert.equal((await getQueuedOfflineActions('worker-1')).length, 2);
  assert.equal((await getQueuedOfflineActions('worker-2')).length, 1);

  const executed = [];
  const res = await flushOfflineActions('worker-1', async (action) => {
    executed.push(action.type);
    if (action.type === 'DELIVERY_STATUS') {
      throw new ApiClientError({ status: 409, message: 'Already picked up', code: 'CONFLICT' });
    }
  });

  assert.deepEqual(executed, ['DELIVERY_STATUS', 'INCIDENT_REPORT']);
  assert.equal(res.synced, 1);
  assert.equal(res.remaining, 0);
  assert.equal(res.failed, 1);

  const failedList = await getFailedOfflineActions('worker-1');
  assert.equal(failedList.length, 1);
  assert.equal(failedList[0].errorStatus, 409);

  await dismissFailedOfflineAction('worker-1', failedList[0].id);
  assert.equal((await getFailedOfflineActions('worker-1')).length, 0);
  assert.equal((await getQueuedOfflineActions('worker-2')).length, 1);

  await clearOfflineActionsForUser('worker-1');
  await clearOfflineActionsForUser('worker-2');
});

test('Security & media helpers validate internal redirects, Chapa tx_ref, MIME types, and file sizes', () => {
  assert.equal(sanitizeInternalRedirect('/(buyer)/checkout'), '/(buyer)/checkout');
  assert.equal(sanitizeInternalRedirect('/shared/order/ord-1?tracking=1'), '/shared/order/ord-1?tracking=1');
  assert.equal(sanitizeInternalRedirect('//evil.example/phish'), null);
  assert.equal(sanitizeInternalRedirect('https://evil.example'), null);
  assert.equal(sanitizeInternalRedirect('/(buyer)/../admin-blocked'), null);
  assert.equal(sanitizeInternalRedirect('/admin-blocked'), null);

  assert.equal(isValidChapaTxRef('AGRI-TX-123456_ok'), true);
  assert.equal(isValidChapaTxRef('bad'), false);
  assert.equal(isValidChapaTxRef('tx/../../evil'), false);

  assert.equal(validateMediaAsset({ fileSize: MAX_AVATAR_BYTES + 1, mimeType: 'image/jpeg' }, { maxBytes: MAX_AVATAR_BYTES }), 'File must be 3 MB or smaller.');
  assert.equal(validateMediaAsset({ fileSize: MAX_MEDIA_BYTES + 1, mimeType: 'image/png' }), 'File must be 5 MB or smaller.');
  assert.match(String(validateMediaAsset({ fileSize: 1000, mimeType: 'application/pdf' })), /Only JPEG, PNG, or WebP/);
  assert.equal(validateMediaAsset({ fileSize: 1000, mimeType: 'application/pdf' }, { allowPdf: true }), null);

  const meta = inferUploadMetadata({ uri: 'content://media/external/images/42', mimeType: 'image/webp' }, 'pod');
  assert.match(meta.name, /^pod-\d+\.webp$/);
  assert.equal(meta.type, 'image/webp');
});

test('ThemeProvider and new shared UI components (RatingModal, ReportModal, RatingBreakdown, ChipSelector, RevenueChart) render cleanly', async () => {
  const themeMap = new Map();
  setThemeStorage({
    getItem: async (k) => (themeMap.has(k) ? themeMap.get(k) : null),
    setItem: async (k, v) => {
      themeMap.set(k, v);
    },
  });
  await themeMap.set(THEME_STORAGE_KEY, 'dark');

  function ThemeProbe() {
    const t = useThemeColors();
    return React.createElement('div', { 'data-dark': String(t.isDark), 'data-primary': t.primary });
  }

  const html = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      { initialMode: 'dark' },
      React.createElement(
        ToastProvider,
        null,
        React.createElement(ThemeProbe),
        React.createElement(ChipSelector, {
          options: [
            { value: 'A', label: 'Grade A' },
            { value: 'B', label: 'Grade B' },
          ],
          value: 'A',
          onChange: () => {},
        }),
        React.createElement(RatingBreakdown, {
          summary: { averageRating: 4.7, totalReviews: 10, distribution: { '5': 7, '4': 3 } },
        }),
        React.createElement(RatingModal, {
          visible: true,
          target: {
            orderId: 'ord-1',
            targetUserId: 'f-1',
            targetRole: 'FARMER',
            targetName: 'Rift Valley Farm',
          },
          onClose: () => {},
        }),
        React.createElement(ReportModal, {
          visible: true,
          target: {
            targetType: 'FARMER',
            targetId: 'f-1',
            targetLabel: 'Rift Valley Farm',
          },
          onClose: () => {},
        }),
        React.createElement(RevenueChart, { reloadToken: 0 })
      )
    )
  );

  assert.match(html, /data-dark="true"/);
  assert.match(html, /data-primary="#10B981"/);
  assert.match(html, /Grade A/);
  assert.match(html, /4\.7/);
  assert.match(html, /Rate Farmer/);
  assert.match(html, /Report Farmer/);
  assert.match(html, /Revenue Analytics/);
});
