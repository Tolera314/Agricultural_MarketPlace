# ADR-007: Resilient Payment Gateway Abstraction Layer Supporting Chapa and Offline Sandbox Emulation

- **ADR Identification Number:** ADR-007
- **Title:** Resilient Payment Gateway Abstraction Layer Supporting Chapa Telebirr/CBE-Birr and Offline Sandbox Mock
- **Status:** Accepted (Implemented)
- **Date:** 2026-10-28
- **Implementation Status:** Fully Implemented and Verified in Production Baseline

## 1. Context
AgriMarket Direct requires seamless digital payment processing supporting dominant Ethiopian payment channels: Telebirr, CBE-Birr, and local credit/debit cards. The platform integrates with the Chapa payment gateway. However, during development, CI/CD automated test runs, and offline developer environments, live Chapa credentials and public webhook callbacks are unavailable.

## 2. Problem
How can the application reliably execute digital payments via Chapa in production, securely verify asynchronous webhook callbacks, and simultaneously support comprehensive automated integration testing in isolated CI environments without live banking dependencies?

## 3. Decision Drivers
- Support for Ethiopian payment methods (Telebirr, CBE Birr) via Chapa API.
- Protection against payment tampering: Server-side cryptographic signature validation of webhooks.
- Testability: CI/CD test suites and local developers must be able to complete end-to-end checkout flows without external API blockers or monetary charges.
- Financial auditability: Strict tracking of transaction references, payment statuses, and Cash-on-Delivery (COD) reconciliation.

## 4. Quality Attributes
- **Modularity & Testability (ISO/IEC 25010):** Decoupled payment interface enabling mock injection.
- **Security:** HMAC-SHA256 signature verification preventing forged payment confirmations.
- **Fault Tolerance:** Deterministic fallback behavior when payment secrets are omitted in testing environments.

## 5. Alternatives Considered
1. **Hardcoded Live Chapa API Calls:** Directly invoking Chapa HTTPS endpoints in controllers without abstraction or fallback.
2. **Third-Party Mock Server (e.g. WireMock / Mockoon):** Running an external containerized mock server in CI to simulate Chapa responses.
3. **Internal Payment Gateway Abstraction with Dual Drivers (Selected):** A unified `payment.service.ts` that detects the presence of `CHAPA_SECRET_KEY`. In production, it initiates live Chapa transactions and verifies `x-chapa-signature` headers. In development/testing environments where the key is absent, it executes deterministic sandbox emulation, recording valid payment records in PostgreSQL and enabling 100% test pass rates.

## 6. Advantages and Disadvantages of Alternatives
- **Hardcoded Live Chapa Calls:**
  - *Pros:* Less code.
  - *Cons:* Blocks local development and CI testing; risks real monetary charges during integration tests; fails immediately if Chapa API experiences outages.
- **Third-Party Mock Server:**
  - *Pros:* Tests network HTTP mechanics.
  - *Cons:* High configuration complexity in GitHub Actions CI pipelines; extra moving part to maintain.
- **Internal Payment Gateway Abstraction:**
  - *Pros:* Zero CI external dependencies; seamless developer onboarding; cryptographically secure webhook validation in production; clear audit records in database.
  - *Cons:* Requires disciplined maintenance to ensure the sandbox mock accurately reflects Chapa's production API schema.

## 7. Selected Decision
We selected the **Internal Payment Gateway Abstraction with Dual Production/Sandbox Drivers**. Production environments use live HTTPS calls to `https://api.chapa.co/v1/transaction/initialize` and HMAC-SHA256 signature verification; test and development environments run deterministic sandbox emulation.

## 8. Decision Justification
This abstraction guarantees both high security in production and friction-free development and automated testing in CI/CD. It enables thorough testing of edge cases (e.g., payment failures, partial cancellations) that are difficult to trigger through live payment APIs.

## 9. Positive Consequences
- Zero CI test failures caused by third-party payment network timeouts.
- Complete cryptographic protection against forged webhook requests in production.
- Unified payment audit trail in PostgreSQL `payments` table across all payment methods (Chapa, Telebirr, COD).

## 10. Negative Consequences and Trade-offs
- Developers must exercise vigilance when modifying webhook payloads to keep mock responses synchronized with Chapa API version updates.

## 11. Implementation Status
Fully implemented.
- Service: `backend/src/services/payment.service.ts`
- Controller: `backend/src/controllers/payment.controller.ts`
- Routes: `backend/src/routes/payment.routes.ts`
- Database Models: `Payment`, `CashReconciliation` in `schema.prisma`

## 12. Supporting Evidence
- `backend/src/services/payment.service.ts`: Methods `initializePayment`, `verifyWebhookSignature`, `verifyTransaction`.
- `backend/src/tests/buyer.test.ts`: Automated checkout test executing successful payment verification in sandbox mode.

## 13. Related Components and Requirements
- Components: PaymentController, CheckoutPage, CodReconciliationModal, AdminDashboard.
- Requirements: Section 8.1 of `AgriMarket Software Requirements Specification (SRS)` (Chapa Integration, Telebirr, and Webhook Verification).

## 14. Related ADRs
- ADR-001: Modular Monolithic Architecture Pattern
- ADR-003: Relational Persistence Layer via Prisma PostgreSQL
- ADR-004: Multi-Farmer Cart Partitioning
