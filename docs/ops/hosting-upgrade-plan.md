# Production Hosting & Architecture Upgrade Plan (`INFRA-004`)

## Current Bottlenecks on Free-Tier Hosting
- **Render Free Web Service:** Spins down after 15 minutes of inactivity, causing 25–50s cold-start delays that exceed Mobile's 20s `DEFAULT_TIMEOUT_MS` and interrupt active Socket.IO connections.
- **Database & Cache Proximity:** API runtime, PostgreSQL (Neon), and Upstash Redis should reside in the closest available region pair (e.g., Frankfurt `eu-central` / Dublin `eu-west`) to keep multi-query transaction RTT under `< 20 ms`.

## Pre-Launch Hosting Checklist
1. **Upgrade Backend & Frontend Instances:** Move `agrimarket-backend` from `plan: free` to `plan: starter` (minimum `always-on` CPU/RAM, no spin-down) and consider an extra worker/horizontal replica paired with Managed `REDIS_URL` (`@socket.io/redis-adapter` active).
2. **Co-Locate Region:** Align Render, Neon PostgreSQL, and Upstash Redis regions in the same geographic zone.
3. **Cloudflare / Vercel CDN Edge:** Serve frontend static assets cleanly through Vercel Edge + Cloudinary responsive transforms (`f_auto,q_auto`).
4. **Alerts & Uptime Monitors:** Poll `GET /health/ready` every 60s from external uptime monitor and alert on non-`200` status or latency `> 2000ms`.
