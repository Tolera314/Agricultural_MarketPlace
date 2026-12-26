import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as SecureStore from 'expo-secure-store';

import {
  stashPendingGoogleLinkAsync,
  consumePendingGoogleLink,
  consumePendingGoogleLinkAsync,
  resolvePostGoogleRoute,
} from '../services/googleRedirect.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOB_SRC = path.resolve(__dirname, '..');

test('Pending Google account link persists to SecureStore for Android cold-start recovery', async () => {
  await SecureStore.deleteItemAsync('agrimarket_pending_google_link');

  await stashPendingGoogleLinkAsync({
    credential: 'cred-123',
    email: 'farmer@example.com',
    message: 'Confirm link',
  });

  const stored = await SecureStore.getItemAsync('agrimarket_pending_google_link');
  assert.ok(stored);
  assert.match(stored, /cred-123/);

  const immediate = consumePendingGoogleLink();
  assert.equal(immediate?.credential, 'cred-123');
  assert.equal(immediate?.email, 'farmer@example.com');

  // Simulate process death where in-memory pendingLink is null but SecureStore retains payload
  await SecureStore.setItemAsync(
    'agrimarket_pending_google_link',
    JSON.stringify({
      credential: 'cold-cred-456',
      email: 'cold@example.com',
      expiresAt: Date.now() + 60_000,
    })
  );
  const recovered = await consumePendingGoogleLinkAsync();
  assert.equal(recovered?.credential, 'cold-cred-456');
  assert.equal(recovered?.email, 'cold@example.com');
  assert.equal(await SecureStore.getItemAsync('agrimarket_pending_google_link'), null);
});

test('resolvePostGoogleRoute enforces safe BUYER internal redirects and role onboarding', () => {
  assert.equal(
    resolvePostGoogleRoute({ role: 'BUYER', onboardingStatus: 'COMPLETED' }, '/(buyer)/checkout'),
    '/(buyer)/checkout'
  );
  assert.notEqual(
    resolvePostGoogleRoute({ role: 'BUYER', onboardingStatus: 'COMPLETED' }, 'https://evil.example.com'),
    'https://evil.example.com'
  );
  assert.equal(
    resolvePostGoogleRoute({ role: 'BUYER', onboardingStatus: 'PENDING_ROLE' }, '/(buyer)/checkout'),
    '/(onboarding)/select-role'
  );
});

test('Mobile auth, location tracker, cart clearance, and theme updates are present', () => {
  const authCtx = fs.readFileSync(path.join(MOB_SRC, 'contexts', 'AuthContext.tsx'), 'utf8');
  const tracker = fs.readFileSync(path.join(MOB_SRC, 'hooks', 'useDriverLocationTracker.ts'), 'utf8');
  const orderDetail = fs.readFileSync(path.join(MOB_SRC, 'app', 'shared', 'order', '[id].tsx'), 'utf8');
  const cartScreen = fs.readFileSync(path.join(MOB_SRC, 'app', '(buyer)', 'cart.tsx'), 'utf8');
  const forgotScreen = fs.readFileSync(path.join(MOB_SRC, 'app', '(auth)', 'forgot-password.tsx'), 'utf8');
  const farmerProds = fs.readFileSync(path.join(MOB_SRC, 'app', '(farmer)', 'products.tsx'), 'utf8');
  const notifScreen = fs.readFileSync(path.join(MOB_SRC, 'app', 'shared', 'notifications.tsx'), 'utf8');

  const clearIdx = authCtx.indexOf('clearPushTokenOnSignOut');
  const logoutIdx = authCtx.indexOf('authApi.logout');
  assert.ok(clearIdx !== -1 && logoutIdx !== -1 && clearIdx < logoutIdx);

  assert.match(tracker, /loadSession\(\)/);
  assert.match(orderDetail, /shipment\.shipmentId!/);
  assert.equal(orderDetail.includes('reportIncident(shipment.shipmentOrderId'), false);
  assert.match(cartScreen, /useThemeColors/);
  assert.match(cartScreen, /useSafeAreaInsets/);
  assert.match(cartScreen, /insets\.bottom \+ 72/);
  assert.match(forgotScreen, /\/\^A-Za-z0-9\/|\[A-Z\]/);
  assert.match(farmerProds, /useThemeColors/);
  assert.match(farmerProds, /insets\.bottom \+ 90/);
  assert.match(notifScreen, /useThemeColors/);
});
