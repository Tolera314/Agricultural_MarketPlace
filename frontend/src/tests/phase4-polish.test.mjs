import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_ROOT = path.resolve(__dirname, '../..');
const FE_SRC = path.resolve(__dirname, '..');

test('FE-FUNC-008/010, FE-MOCK-006 & DEVOPS-017: Web P4 polish and package identity verified', () => {
  const trackingSrc = fs.readFileSync(path.join(FE_SRC, 'hooks', 'useLiveTracking.ts'), 'utf8');
  const buyerDash = fs.readFileSync(path.join(FE_SRC, 'app', 'dashboard', 'buyer', 'page.tsx'), 'utf8');
  const farmerDash = fs.readFileSync(path.join(FE_SRC, 'components', 'farmer', 'FarmerDashboardContent.tsx'), 'utf8');
  const pkgJson = JSON.parse(fs.readFileSync(path.join(FE_ROOT, 'package.json'), 'utf8'));

  assert.match(trackingSrc, /socketState === 'connecting'/);
  assert.match(buyerDash, /user\?\.role/);
  assert.equal(farmerDash.includes('This section is coming soon.'), false);
  assert.equal(pkgJson.name, 'agrimarket-frontend');
});
