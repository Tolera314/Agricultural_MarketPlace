import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_SRC = path.resolve(__dirname, '..');

test('MOB-FUNC-009/010/011 & MOB-MOCK-002/003: Mobile P4 auth, corridor & error surface checks', () => {
  const forgotSrc = fs.readFileSync(path.join(MOBILE_SRC, 'app', '(auth)', 'forgot-password.tsx'), 'utf8');
  const deliveriesSrc = fs.readFileSync(path.join(MOBILE_SRC, 'app', '(driver)', 'deliveries.tsx'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(MOBILE_SRC, 'app', '(buyer)', 'home.tsx'), 'utf8');
  const assistantSrc = fs.readFileSync(path.join(MOBILE_SRC, 'components', 'SupportAssistant.tsx'), 'utf8');

  assert.match(forgotSrc, /authApi\.verifyResetCode/);
  assert.match(forgotSrc, /verifiedResetToken/);
  assert.match(deliveriesSrc, /disabled=\{jobIds\.length === 0\}/);
  assert.match(homeSrc, /categoriesFallback/);
  assert.match(homeSrc, /Could not update saved farmer\./);
  assert.match(homeSrc, /Could not update favorite product\./);
  assert.match(assistantSrc, /metadataError/);
});
