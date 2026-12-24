# Continuous Deployment & Verification Runbook

## 1. Automated CI Gate (`.github/workflows/ci.yml`)
Every push to `main`, `master`, `audit`, `cards`, `deployment`, `security`, `ci` and every pull request runs:
1. **`backend-ci`:** PostGIS container setup -> `prisma generate` -> fail-closed `npm run db:predeploy` -> `npm run seed` (`ALLOW_PRODUCTION_SEED=true`) -> `tsc --noEmit` -> full backend unit & integration suites (`npm test`, `phase0`, `phase1`, `phase2`, `phase3`, `notifications`, `geospatial`, `social`, `corridor`, `logistics`, `e2e:logistics`) -> `npm run build`.
2. **`frontend-ci`:** `tsc --noEmit` -> `npm run lint` -> `npm test` -> `npm run build`.
3. **`mobile-ci`:** `tsc --noEmit` -> `npm test`.
4. **`security-audit`:** Secret scan across env templates + high-severity `npm audit` advisory check.

## 2. Production Deployment Hook (`deploy` job)
On green CI merges to `main` / `master`:
- Configure GitHub Repository Secrets:
  - `RENDER_DEPLOY_HOOK_URL`: Render deploy hook for backend API (`agrimarket-backend`).
  - `VERCEL_DEPLOY_HOOK_URL`: Optional Vercel deploy hook if manual trigger desired alongside Git integration.
  - `PRODUCTION_API_URL`: Hosted backend base URL for post-deploy readiness smoke probe.
- Render runs `preDeployCommand: npm run db:predeploy` automatically before switching traffic to the new container.

## 3. Post-Deploy Readiness Verification
Query `/health/ready` after deploy completion to confirm PostgreSQL (`SELECT 1`), Redis (`ping`), and Socket.IO adapter initialization are green (`HTTP 200`, `status: "ready"`).
