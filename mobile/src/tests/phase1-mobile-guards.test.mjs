import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import { resolveApiBaseUrl } from '../services/api.ts';

test('INTEG-001: Mobile production builds require explicit EXPO_PUBLIC_API_URL without hardcoded origin', () => {
  assert.throws(
    () => resolveApiBaseUrl('', false),
    /EXPO_PUBLIC_API_URL must be configured/
  );
  assert.equal(resolveApiBaseUrl('https://api.example.com', false), 'https://api.example.com');
});

test('MOB-SEC-003 / MOB-FUNC-004/005/006: Shared layout guard, AsyncStorage cart, Chapa returnUrl & push sync exist', async () => {
  const sharedLayout = await fs.readFile(path.resolve('src/app/shared/_layout.tsx'), 'utf8');
  assert.match(sharedLayout, /PUBLIC_SHARED_SEGMENTS/);
  assert.match(sharedLayout, /BUYER_ONLY_SHARED_SEGMENTS/);
  assert.match(sharedLayout, /isAuthenticated/);

  const cartSrc = await fs.readFile(path.resolve('src/contexts/CartContext.tsx'), 'utf8');
  assert.match(cartSrc, /AsyncStorage\.setItem/);
  assert.match(cartSrc, /SecureStore\.deleteItemAsync/);

  const checkoutSrc = await fs.readFile(path.resolve('src/app/(buyer)/checkout.tsx'), 'utf8');
  assert.match(checkoutSrc, /ExpoLinking\.createURL/);

  const ordersSrc = await fs.readFile(path.resolve('src/app/(buyer)/orders.tsx'), 'utf8');
  assert.match(ordersSrc, /useFocusEffect/);
  assert.match(ordersSrc, /ExpoLinking\.createURL/);

  const pushSrc = await fs.readFile(path.resolve('src/services/pushNotifications.ts'), 'utf8');
  assert.match(pushSrc, /registerPushToken/);
});
