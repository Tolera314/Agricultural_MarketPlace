import test from 'node:test';
import assert from 'node:assert/strict';
import * as SecureStore from 'expo-secure-store';

import { clearSession, isValidStoredUser, loadSession, saveSession } from '../services/storage.ts';
import { getAccessToken, getRefreshToken } from '../services/api.ts';
import {
  createIdempotencyKey,
  extractList,
  formatAddress,
  getErrorMessage,
  unwrapResponse,
} from '../utils/format.ts';

test('session storage persists, validates, restores, and clears tokens + user safely', async () => {
  await clearSession();
  const sampleUser = {
    id: 'usr-1',
    fullName: 'Abebe Bikila',
    phone: '+251911223344',
    role: 'FARMER',
  };

  await saveSession(
    { accessToken: 'acc-123', refreshToken: 'ref-456' },
    sampleUser
  );

  const loaded = await loadSession();
  assert.deepEqual(loaded.user, sampleUser);
  assert.equal(loaded.hasTokens, true);
  assert.equal(getAccessToken(), 'acc-123');
  assert.equal(getRefreshToken(), 'ref-456');

  await clearSession();
  const afterClear = await loadSession();
  assert.equal(afterClear.user, null);
  assert.equal(afterClear.hasTokens, false);
  assert.equal(getAccessToken(), null);
  assert.equal(getRefreshToken(), null);
});

test('mobile session honors rememberMe=false by staying memory-only across restarts', async () => {
  await clearSession();
  const tempUser = {
    id: 'usr-ephemeral',
    fullName: 'Selam Bekele',
    phone: '+251922334455',
    role: 'BUYER',
  };

  // Seed a prior persistent session first to verify rememberMe=false clears stale disk credentials
  await saveSession({ accessToken: 'old-acc', refreshToken: 'old-ref' }, tempUser, { persist: true });

  await saveSession(
    { accessToken: 'mem-acc', refreshToken: 'mem-ref' },
    tempUser,
    { persist: false }
  );
  assert.equal(getAccessToken(), 'mem-acc');
  assert.equal(getRefreshToken(), 'mem-ref');

  // Subsequent silent token refresh preserves persist=false policy
  await saveSession({ accessToken: 'mem-acc-2', refreshToken: 'mem-ref-2' }, null);
  assert.equal(getAccessToken(), 'mem-acc-2');

  // Simulating cold app restart -> SecureStore holds no session
  const afterRestart = await loadSession();
  assert.equal(afterRestart.user, null);
  assert.equal(afterRestart.hasTokens, false);

  await clearSession();
});

test('isValidStoredUser rejects corrupted or unauthorized role payloads in SecureStore', async () => {
  await clearSession();
  assert.equal(isValidStoredUser(null), false);
  assert.equal(isValidStoredUser({ id: '1', fullName: 'Test', role: 'UNKNOWN_ROLE' }), false);
  assert.equal(isValidStoredUser({ id: '', fullName: 'Test', role: 'BUYER' }), false);

  await SecureStore.setItemAsync('agrimarket_user', JSON.stringify({ id: '1', role: 'HACKER' }));
  const restored = await loadSession();
  assert.equal(restored.user, null);
  await clearSession();
});

test('formatAddress handles BuyerAddress objects, legacy nested fields, strings, and fallbacks', () => {
  assert.equal(
    formatAddress({
      label: 'Home',
      streetAddress: 'Bole Medhanialem St',
      subcity: 'Bole',
      city: 'Addis Ababa',
    }),
    'Bole Medhanialem St, Bole, Addis Ababa'
  );
  assert.equal(formatAddress('Kazanchis Market'), 'Kazanchis Market');
  assert.equal(formatAddress(null), '—');
  assert.equal(formatAddress(undefined, ''), '');
});

test('unwrapResponse, extractList, getErrorMessage, and createIdempotencyKey work predictably', () => {
  assert.deepEqual(unwrapResponse({ success: true, data: { id: 'o1' } }), { id: 'o1' });
  assert.deepEqual(unwrapResponse({ id: 'o2' }), { id: 'o2' });
  assert.equal(unwrapResponse(null), null);

  assert.deepEqual(extractList({ success: true, data: { orders: [{ id: '1' }] } }, 'orders'), [
    { id: '1' },
  ]);
  assert.deepEqual(extractList({ success: true, data: [{ id: '2' }] }, 'orders'), [{ id: '2' }]);
  assert.deepEqual(extractList(null, 'orders'), []);

  assert.equal(getErrorMessage(new Error('Network down')), 'Network down');
  assert.equal(getErrorMessage({ message: 'Forbidden action' }), 'Forbidden action');
  assert.equal(getErrorMessage(undefined, 'Fallback'), 'Fallback');

  const k1 = createIdempotencyKey('test');
  const k2 = createIdempotencyKey('test');
  assert.match(k1, /^test-/);
  assert.notEqual(k1, k2);
});
