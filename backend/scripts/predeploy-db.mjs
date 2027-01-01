#!/usr/bin/env node
/**
 * Idempotent Database Pre-Deploy & CI Schema Sync Script
 *
 * Ensures PostgreSQL PostGIS is enabled, syncs additive Prisma schema changes
 * strictly WITHOUT `--accept-data-loss` (failing closed on any destructive diff),
 * and executes PostgreSQL extensions, triggers, GiST/GIN indexes, and security
 * migrations in chronological order.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '..');

export const ORDERED_IDEMPOTENT_MIGRATIONS = [
  'prisma/migrations/20261215_enable_postgis_geospatial/migration.sql',
  'prisma/migrations/20261218_add_farmer_posts_ratings_reporting/migration.sql',
  'prisma/migrations/20261221_buyer_preferences_and_cart/migration.sql',
  'prisma/migrations/20261222_add_ai_assistant_and_rag/migration.sql',
  'prisma/migrations/20261224_add_phase0_security_columns/migration.sql',
  'prisma/migrations/20261224_phase1_integrity_constraints/migration.sql',
  'prisma/migrations/20261224_phase1_hotpath_indexes/migration.sql',
  'prisma/migrations/20261224_phase1_push_tokens/migration.sql',
  'prisma/migrations/20261224_phase2_onboarding_documents/migration.sql',
  'prisma/migrations/20261224_phase2_db_constraints/migration.sql',
  'prisma/migrations/20261225_about_content/migration.sql',
  'prisma/migrations/20261226_phase5_indexes_and_constraints/migration.sql',
  'prisma/migrations/20261226_phase6_ledger_withdrawals_child_orders/migration.sql',
  'prisma/migrations/20270101_add_order_requires_delivery/migration.sql',
];

function runPrisma(args, input) {
  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  execFileSync(npxCmd, ['prisma', ...args], {
    cwd: BACKEND_ROOT,
    stdio: input ? ['pipe', 'inherit', 'inherit'] : 'inherit',
    ...(input ? { input } : {}),
  });
}

export function main() {
  if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.trim()) {
    console.error('❌ DATABASE_URL must be configured before running db:predeploy.');
    process.exit(1);
  }

  for (const relPath of ORDERED_IDEMPOTENT_MIGRATIONS) {
    const absPath = path.resolve(BACKEND_ROOT, relPath);
    if (!fs.existsSync(absPath)) {
      console.error(`❌ Required migration file not found: ${relPath}`);
      process.exit(1);
    }
  }

  console.log('1/3 Enabling PostGIS extension...');
  runPrisma(['db', 'execute', '--stdin'], 'CREATE EXTENSION IF NOT EXISTS postgis;\n');

  console.log('2/3 Synchronizing Prisma schema (safe additive mode — fails closed on data loss)...');
  runPrisma(['db', 'push']);

  console.log('3/3 Applying ordered idempotent PostgreSQL & PostGIS migrations...');
  for (const relPath of ORDERED_IDEMPOTENT_MIGRATIONS) {
    console.log(`   -> ${relPath}`);
    runPrisma(['db', 'execute', '--file', relPath]);
  }

  console.log('✅ Database pre-deploy sync completed cleanly.');
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  main();
}
