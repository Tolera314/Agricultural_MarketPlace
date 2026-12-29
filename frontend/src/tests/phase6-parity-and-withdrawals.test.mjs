import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_SRC = path.resolve(__dirname, '..');

test('Farmer earnings & Admin transactions expose V1 manual payout verification without false instant completion', () => {
  const adminApi = fs.readFileSync(path.join(FE_SRC, 'lib', 'adminApi.ts'), 'utf8');
  const adminWithdrawals = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'admin', 'transactions', 'withdrawals', 'page.tsx'), 'utf8');
  const farmerEarnings = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'farmer', 'earnings', 'page.tsx'), 'utf8');

  assert.match(adminApi, /\/api\/admin\/withdrawals/);
  assert.match(adminApi, /decideWithdrawal/);
  assert.match(adminWithdrawals, /externalTransferRef/);
  assert.match(adminWithdrawals, /Record Transfer/);
  assert.match(adminWithdrawals, /Reject & Release Funds/);
  assert.match(farmerEarnings, /Pending Admin Verification/);
  assert.match(farmerEarnings, /Submit Withdrawal Request/);
  assert.equal(farmerEarnings.includes('Confirm Transfer'), false);
  assert.equal(farmerEarnings.includes('Ready for instant withdrawal'), false);
});

test('Web buyer orders dashboard renders parent checkout groups and per-farm child actions cleanly', () => {
  const buyerOrdersTab = fs.readFileSync(path.join(FE_SRC, 'components', 'buyer', 'BuyerOrdersTab.tsx'), 'utf8');
  const buyerPage = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'buyer', 'page.tsx'), 'utf8');

  assert.match(buyerOrdersTab, /order\.isParentOrder/);
  assert.match(buyerOrdersTab, /order\.childOrders\.map/);
  assert.match(buyerOrdersTab, /Split Fulfillment/);
  assert.match(buyerOrdersTab, /Track Farm Order/);
  assert.match(buyerOrdersTab, /Cancel Farm Order/);
  assert.match(buyerPage, /o\.childOrders \|\| \[\]/);
});
