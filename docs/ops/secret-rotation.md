# Secret Rotation Runbook

Perform zero-downtime secret rotation immediately on suspected compromise and on a scheduled **90-day** cadence. Never commit secret values into `.env`, `.env.example`, or CI workflow definitions.

## Critical Credentials Inventory
1. `JWT_SECRET` (Auth access/refresh signing):
   - Rotating invalidates existing JWT sessions immediately; notify operators and increment user session expectations accordingly. Minimum 32 random bytes (`openssl rand -hex 32`).
2. `QUOTATION_SIGNING_SECRET` (Checkout transport quotation HMAC):
   - Rotate during off-peak window (`AUTO_EXPIRE` quote lifetime is short; active buyer checkout screens refresh quote cleanly).
3. `CHAPA_SECRET_KEY` & `CHAPA_WEBHOOK_SECRET`:
   - Generate new key pair & webhook secret in Chapa Merchant Dashboard -> update Render environment variables (`CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`) -> verify live webhook test event returns `200 OK` -> revoke legacy Chapa key.
4. `BREVO_API_KEY`, `GEEZ_SMS_TOKEN`, `CLOUDINARY_API_SECRET`, `GROQ_API_KEY`, `AI_EMBEDDING_API_KEY`:
   - Issue new key in vendor console -> update Render env -> redeploy or restart service -> verify `/api/chatbot/status`, test notification delivery, and signed image upload -> revoke old vendor key.
5. `GOOGLE_CLIENT_SECRET`:
   - Add new secret in Google Cloud Console OAuth Client -> update `GOOGLE_CLIENT_SECRET` on Render -> verify web & mobile Google login -> delete old secret.
6. `DATABASE_URL` & `REDIS_URL` / `UPSTASH_REDIS_REST_TOKEN`:
   - Create/rotate password in Neon / Redis provider -> update Render & GitHub Actions secrets -> restart service -> confirm `/health/ready` reports `200 OK`.
