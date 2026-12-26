import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_SRC = path.resolve(__dirname, '..');

test('About page loads dynamic Superadmin CMS content without hardcoded placeholder cards', () => {
  const src = fs.readFileSync(path.join(FE_SRC, 'app', 'about', 'page.tsx'), 'utf8');
  assert.match(src, /\/api\/superadmin\/about/);
  assert.equal(src.includes('Team Member 1'), false);
  assert.equal(src.includes('Role to be added'), false);
});

test('Admin orders & support tickets expose complete triage and refund workflows', () => {
  const ordersSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'admin', 'orders', 'page.tsx'), 'utf8');
  const ticketsSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'admin', 'support-tickets', 'page.tsx'), 'utf8');
  const sidebarSrc = fs.readFileSync(path.join(FE_SRC, 'components', 'admin', 'AdminSidebar.tsx'), 'utf8');

  assert.match(ordersSrc, /adminApi\.refundOrder/);
  assert.match(ordersSrc, /o\.status !== 'REFUNDED'/);
  assert.equal(ordersSrc.includes('py-0.2'), false);
  assert.match(ticketsSrc, /adminApi\.getSupportTickets/);
  assert.match(ticketsSrc, /adminApi\.updateSupportTicket/);
  assert.match(sidebarSrc, /\/dashboard\/admin\/support-tickets/);
});

test('Superadmin governance views handle failed loads, dark mode, and Next Link routing', () => {
  const settingsSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'superadmin', 'settings', 'page.tsx'), 'utf8');
  const limitsSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'superadmin', 'transaction-limits', 'page.tsx'), 'utf8');
  const securitySrc = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'superadmin', 'security', 'page.tsx'), 'utf8');
  const auditLogsSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'superadmin', 'audit-logs', 'page.tsx'), 'utf8');
  const backupSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'superadmin', 'backup', 'page.tsx'), 'utf8');

  assert.match(settingsSrc, /if \(error \|\| !settings\)/);
  assert.match(limitsSrc, /if \(error \|\| !settings\)/);
  assert.match(securitySrc, /import Link from 'next\/link'/);
  assert.equal(securitySrc.includes('<a\n            href="/dashboard/superadmin/audit-logs"'), false);
  assert.match(securitySrc, /dark:bg-\[#0E241C\]/);
  assert.match(auditLogsSrc, /dark:bg-\[#0E241C\]/);
  assert.match(backupSrc, /dark:bg-\[#0E241C\]/);
});

test('Buyer, Farmer, Product, and Onboarding flows remove mocks, dead buttons, and broken styles', () => {
  const buyerDash = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'buyer', 'page.tsx'), 'utf8');
  const productsSrc = fs.readFileSync(path.join(FE_SRC, 'app', 'products', 'page.tsx'), 'utf8');
  const farmerDash = fs.readFileSync(path.join(FE_SRC, 'components', 'farmer', 'FarmerDashboardContent.tsx'), 'utf8');
  const farmerProds = fs.readFileSync(path.join(FE_SRC, 'components', 'farmer', 'MyProductsContent.tsx'), 'utf8');
  const farmerDeliv = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'farmer', 'deliveries', 'page.tsx'), 'utf8');
  const farmerSettings = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'farmer', 'settings', 'page.tsx'), 'utf8');
  const selectRole = fs.readFileSync(path.join(FE_SRC, 'app', 'onboarding', 'select-role', 'page.tsx'), 'utf8');
  const farmerOnb = fs.readFileSync(path.join(FE_SRC, 'app', 'onboarding', 'farmer', 'page.tsx'), 'utf8');
  const workerOnb = fs.readFileSync(path.join(FE_SRC, 'app', 'onboarding', 'worker', 'page.tsx'), 'utf8');
  const onboardingForm = fs.readFileSync(path.join(FE_SRC, 'components', 'onboarding', 'FarmerOnboardingForm.tsx'), 'utf8');

  assert.equal(buyerDash.includes('?? 600'), false);
  assert.equal(buyerDash.includes("confirm('Delete this delivery address?')"), false);
  assert.match(buyerDash, /<ActionDialogModal/);
  assert.match(buyerDash, /shipmentId:\s*shipData\.shipmentId/);
  assert.match(productsSrc, /isFavorited \?\? res\?\.data\?\.isFavorite/);
  assert.equal(productsSrc.includes('py-0.2'), false);
  assert.match(farmerDash, /onNavigate\('dashboard'\)/);
  assert.equal(farmerDash.includes("onNavigate('overview')"), false);
  assert.equal(farmerProds.includes("['1', '2', '3', '4', '5', '6', '7', '8']"), false);
  assert.match(farmerProds, /setZoomProduct\(p\)/);
  assert.equal(farmerDeliv.includes('>100%<'), false);
  assert.match(farmerDeliv, /gatePassRateLabel/);
  assert.match(farmerSettings, /accountStatus\?\.verificationStatus/);
  assert.equal(selectRole.includes('h-screen max-h-screen overflow-hidden'), false);
  assert.match(farmerOnb, /<RouteGuard/);
  assert.match(workerOnb, /<RouteGuard/);
  assert.equal(onboardingForm.includes('nominatim.openstreetmap.org'), false);
  assert.match(onboardingForm, /locationApi\.reverseGeocode/);
});
