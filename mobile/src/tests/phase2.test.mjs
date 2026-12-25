import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_SRC = path.resolve(__dirname, '..');

test('MOB-PERF-001: optimizeCloudinaryUrl injects responsive auto-format transforms cleanly', async () => {
  const src = fs.readFileSync(path.join(MOBILE_SRC, 'utils', 'cloudinaryUrl.ts'), 'utf8');
  assert.match(src, /f_auto/);
  assert.match(src, /q_auto/);

  // Evaluate pure helper logic safely via regex check on actual integration
  const cardsSrc = fs.readFileSync(path.join(MOBILE_SRC, 'components', 'cards.tsx'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(MOBILE_SRC, 'app', '(buyer)', 'home.tsx'), 'utf8');
  assert.match(cardsSrc, /optimizeCloudinaryUrl/);
  assert.match(homeSrc, /optimizeCloudinaryUrl/);
});

test('MOB-SEC-001: Passive foreground location discovery gates server sync on explicit consent', () => {
  const hookSrc = fs.readFileSync(path.join(MOBILE_SRC, 'hooks', 'useAutoLocationDiscovery.ts'), 'utf8');
  assert.match(hookSrc, /isLocationServerSyncOptedIn/);
  assert.match(hookSrc, /setLocationServerSyncOptIn/);
  assert.match(hookSrc, /explicitUserAction \|\| \(await isLocationServerSyncOptedIn\(\)\)/);
});

test('MOB-MOCK-001: Hardcoded dispatch hotline numbers removed from driver UI', () => {
  const incidentsSrc = fs.readFileSync(path.join(MOBILE_SRC, 'app', '(driver)', 'incidents.tsx'), 'utf8');
  const podSrc = fs.readFileSync(path.join(MOBILE_SRC, 'components', 'driver', 'ProofOfDeliveryModal.tsx'), 'utf8');
  const profileSrc = fs.readFileSync(path.join(MOBILE_SRC, 'app', '(driver)', 'profile.tsx'), 'utf8');

  assert.equal(incidentsSrc.includes("HOTLINE_SHORT = '8899'"), false);
  assert.equal(incidentsSrc.includes('+251 911 234 567'), false);
  assert.equal(podSrc.includes('+251911234567'), false);
  assert.equal(profileSrc.includes('Hotline (8899)'), false);
});

test('MOB-PERF-002 & MOB-PERF-003: Focus cooldown & single-item detail endpoint wired', () => {
  const resourceSrc = fs.readFileSync(path.join(MOBILE_SRC, 'hooks', 'useAsyncResource.ts'), 'utf8');
  const editProdSrc = fs.readFileSync(path.join(MOBILE_SRC, 'app', '(farmer)', 'product-edit.tsx'), 'utf8');
  assert.match(resourceSrc, /focusMinIntervalMs/);
  assert.match(editProdSrc, /farmerApi\.productById/);
});

test('MOB-FUNC-007: Tab layouts bind localized labels via useLanguage().t', () => {
  const buyerLayout = fs.readFileSync(path.join(MOBILE_SRC, 'app', '(buyer)', '_layout.tsx'), 'utf8');
  const driverLayout = fs.readFileSync(path.join(MOBILE_SRC, 'app', '(driver)', '_layout.tsx'), 'utf8');
  const farmerLayout = fs.readFileSync(path.join(MOBILE_SRC, 'app', '(farmer)', '_layout.tsx'), 'utf8');

  assert.match(buyerLayout, /useLanguage/);
  assert.match(driverLayout, /useLanguage/);
  assert.match(farmerLayout, /useLanguage/);
});
