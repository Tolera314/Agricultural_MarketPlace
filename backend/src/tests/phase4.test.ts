import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_SRC = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_SRC, '../..');

test('SEC-017: superadmin.controller delegates error catches cleanly via next(err)', () => {
  const src = fs.readFileSync(path.join(BACKEND_SRC, 'controllers', 'superadmin.controller.ts'), 'utf8');
  assert.equal(src.includes('return res.status(400).json'), true); // validation checks on missing input
  assert.equal(/catch\s*\([^)]*\)\s*\{\s*return res\.status\(400\)/.test(src), false);
});

test('DB-014 & MOCK-009: MessageService.sendMessage wraps writes in $transaction & legacy withdrawals retired', () => {
  const msgSrc = fs.readFileSync(path.join(BACKEND_SRC, 'services', 'message.service.ts'), 'utf8');
  const farmerCtrl = fs.readFileSync(path.join(BACKEND_SRC, 'controllers', 'farmer.controller.ts'), 'utf8');

  assert.match(msgSrc, /prisma\.\$transaction/);
  assert.match(farmerCtrl, /ENABLE_LEGACY_WITHDRAWAL_JSON === 'true'/);
  assert.equal(fs.existsSync(path.resolve(BACKEND_SRC, '..', 'scripts', 'migrate-withdrawals.mjs')), true);
});

test('DB-012 / DEVOPS-017 / INFRA-004: Migration docs, package hygiene, gitignore & hosting plan exist', () => {
  const pkgJson = JSON.parse(fs.readFileSync(path.resolve(BACKEND_SRC, '..', 'package.json'), 'utf8'));
  const gitignore = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');

  assert.equal(Boolean(pkgJson.scripts.postinstall), false);
  assert.equal(Boolean(pkgJson.dependencies.typescript), false);
  assert.equal(Boolean(pkgJson.devDependencies.typescript), true);
  assert.equal(Boolean(pkgJson.devDependencies['socket.io-client']), true);
  assert.equal(gitignore.includes('docs/adr'), false);
  assert.equal(fs.existsSync(path.resolve(BACKEND_SRC, '..', 'prisma', 'migrations', 'README.md')), true);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'docs', 'ops', 'hosting-upgrade-plan.md')), true);
});
