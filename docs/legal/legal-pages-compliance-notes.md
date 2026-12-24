# Legal Pages — Implementation & Open Policy Decisions (internal)

Tracks how the comprehensive `/privacy` and `/terms` pages were grounded in the
actual implementation, and which statements deliberately avoid commitments that
the platform cannot currently honour.

## Grounding decisions

- GPS tracking: pages state collection occurs only for active assignments (DeliveryLocationHistory rows are scoped to active DeliveryJob/Shipment; worker writes require `locationConsentGranted`), that buyers see distance labels rather than raw farm coordinates, that fleet views are admin-only, and that the configured retention period for breadcrumbs is 30 days (`LOCATION_HISTORY_RETENTION_DAYS`). Because the purge job (`location.service.purgeExpiredHistory`) is not scheduled, the retention section discloses that automated deletion is not yet fully automated.
- Payments: pages state that Chapa receives only checkout-creation fields and that AgriMarket stores transaction outcome records, never credentials; the labels Telebirr/CBEBirr/bank transfer are not described as separate processing paths because backend `buyer.service` canonicalizes every non-COD method to Chapa.
- Refunds: pages describe refunds as administrative dispute-resolution outcomes (RELEASE_PAYOUT / PARTIAL_REFUND / FULL_REFUND via the intercity dispute endpoint), with no fixed refund SLA, because no Chapa refund API call exists and no SLA is configured.
- Commissions: pages describe administrator-configurable pricing rules with a 5% default platform commission (seeded global rule and governance fallback) and a default local delivery base fee fallback of ETB 50, explicitly deferring to the checkout summary for any given order.
- Withdrawals/payouts: pages avoid promising payout timelines or automated money movement; farmer withdrawal requests are ledger records and payout destinations (default phone-based wallet details) are stored by AgriMarket.
- Account closure: pages disclose that no self-service deletion endpoint exists and route closure/deletion requests through `privacy@agrimarket.et`.
- Third parties: Cloudinary, Chapa, Brevo, Geez SMS, Google, Groq, Jina/OpenAI-compatible embeddings, Upstash Redis, OSRM/OpenRouteService, and managed PostgreSQL/backup hosting are disclosed by category, including AI assistant chat transmission to the model provider.

## Open policy decisions requiring the project owner

1. Versioned acceptance records: registration and onboarding capture boolean consent only; no `termsAcceptedVersion`/timestamp is persisted. Persisting version + timestamp needs a Prisma migration (e.g., `LegalAcceptance` table or User columns) plus audit logging. Proposed migration is drafted only if approved.
2. Google sign-up path: the signup checkbox precedes password accounts; Google-created accounts currently bypass any terms checkbox. Decide whether OAuth onboarding should gate on an interstitial acceptance screen.
3. Refund SLA: decide a target review window for disputes/refunds so the Terms can commit to it.
4. Payout timing: decide settlement/withdrawal processing windows for farmers and carriers.
5. COD shortfall liability: decide who bears loss when a collected COD amount is disputed by the buyer.
6. Data retention schedule: approve scheduling the location-history purge job and define retention periods for verification documents and AI conversations.
7. Cookie policy / acceptable use policy: only essential storage is used, and prohibited conduct is already covered by the Terms; separate pages are recommended only after the cookie footprint or conduct rules change materially.
8. Ethiopian counsel review: confirm the legal citations flagged in `ethiopian-legal-research.md` and approve the pages as binding policy.

## Localization status

- English: complete (authoritative legal text).
- Amharic: headings, page chrome, consent copy, and notices translated; full legal body text intentionally not machine-translated pending professional legal translation.
- Afaan Oromoo: same scope as Amharic; several pre-existing dictionary values mix English and Oromoo and need linguistic review beyond this change.
- Both non-English locales display an explicit localized notice that the authoritative legal text is English while full translations are pending professional review.

## Final review addendum (pre-commit QA pass)

- Module structure: `frontend/src/lib/legal/` is now split into `common.ts` (shared section interface, document version/dates, contact constants), `privacy.ts` (28 sections), and `terms.ts` (38 sections) so each document can be committed and maintained independently. The earlier combined `content.ts` module was removed after all consumers were migrated.
- Verified directly against backend code during this pass:
  - Location history purge exists (`location.service.purgeExpiredHistory`) but is only invoked by tests; the pages disclose that automated deletion is not yet scheduled. `LOCATION_HISTORY_RETENTION_DAYS` defaults to 30 (`config/location.ts`).
  - Cash-on-delivery daily limits (`dailyCodLimitPerWorker`, default 15000 ETB) are enforced at offer-acceptance time in `worker.controller.ts`; the Terms now describe enforcement at assignment acceptance rather than a generic "risk control" limit.
  - Farmer payout destination defaults to Telebirr (`farmer.controller.ts` withdrawal handler); Terms wording updated accordingly.
  - Local delivery cancellation is blocked once the order or its shipment is in transit (`buyer.service.ts`); Terms wording matches.
  - Delivery OTP windows are 24 hours (local) and 7 days (inter-city) (`buyer.service.ts` order creation and OTP regeneration); Terms wording matches.
  - Buyer-facing farmer views expose distance and locality labels only (`distanceKm`, `locationName`); farm coordinates are used server-side for ranking. Privacy wording matches.
  - Administrators can delete individual location consent records (`DELETE /api/location/admin/records/:id`) and users can revoke consent history (`DELETE /api/location/my-history`); both routes verified.
  - Users can delete their own AI assistant conversations (`DELETE /api/chatbot/conversations/:id`); Privacy wording matches.
  - KYC uploads stream to Cloudinary with an in-process fallback buffer when the provider is unconfigured (`cloudinary.service.ts`); the Privacy policy now discloses this transient in-memory handling for non-configured deployments.
  - Administrator/super administrator data access is now explicitly described in the Privacy sharing section, including audit logging of significant administrative actions.
- Consent limitations confirmed and unchanged (no auth/schema changes made):
  - Email/password registration requires the localized acceptance checkbox (client-enforced); the backend does not persist an acceptance record or version.
  - Google sign-up completes account creation without the checkbox; a post-OAuth acceptance interstitial is an owner decision (see open decisions).
  - Farmer and delivery worker onboarding submissions are rejected server-side without `consentedToTerms`, and worker submissions also require `locationConsent`; only booleans are validated, not persisted versions.
- Multilingual audit: 19 `legal.*`, 30 `privacy.*`, and 40 `terms.*` keys exist exactly once in each of `en.ts`, `am.ts`, and `om.ts` (946 total keys per file, parity verified by tests); the Amharic and Oromoo `legal.translationNotice` banners explicitly disclose that the full authoritative legal text is English pending professional translation.
