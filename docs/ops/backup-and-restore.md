# Database Backup, Point-in-Time Recovery & Restore Verification Runbook

## 1. Automated Managed Backups (Neon / Managed PostgreSQL)
- **Continuous WAL / Branching (PITR):** Neon retains write-ahead history per branch retention settings (configure at least **7 days** on staging, **14–30 days** on production).
- **Pre-Deploy Schema Sync Safety:** Every schema deploy runs `backend/scripts/predeploy-db.mjs` **without** `--accept-data-loss`. Any destructive migration halts deployment cleanly before modifying live tables.

## 2. Scheduled Logical Backups (`pg_dump`)
Run daily encrypted logical exports from an isolated ops runner or GitHub Actions schedule to secure object storage:
```bash
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges --file="agrimarket_$(date -u +%Y%m%dT%H%M%SZ).dump"
```
Verify PostGIS extensions and critical financial tables (`users`, `orders`, `payments`, `transport_settlements`, `farmer_withdrawals`, `cash_reconciliations`, `audit_logs`) are included.

## 3. Quarterly Restore Verification Drill
1. Create a clean scratch Neon branch or disposable PostgreSQL database with `CREATE EXTENSION IF NOT EXISTS postgis;`.
2. Restore the latest backup artifact:
   ```bash
   pg_restore --no-owner --no-privileges --dbname="$SCRATCH_DATABASE_URL" agrimarket_latest.dump
   ```
3. Run schema/migration idempotency check:
   ```bash
   DATABASE_URL="$SCRATCH_DATABASE_URL" npm --prefix backend run db:predeploy
   ```
4. Verify table row counts (`orders`, `payments`, `users`, `onboarding_documents`) and PostGIS spatial queries (`SELECT PostGIS_Version();`), then record drill date and RTO/RPO timing in operations logs.
