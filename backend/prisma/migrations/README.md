# PostgreSQL & PostGIS Migrations Baseline

Notice that historical migration directory prefixes (`20261215_*` .. `20261224_*`) preserve chronological ordering across the baseline PostGIS extension, schema constraints, indexes, and security hardenings.

All migrations are executed strictly in chronological order via:
```bash
npm run db:predeploy
```
Every SQL script inside this directory is written with idempotent guards (`IF NOT EXISTS`, `pg_constraint` checks, safe backfill updates) so `db:predeploy` can safely re-run in CI, staging, and production without `--accept-data-loss`.
