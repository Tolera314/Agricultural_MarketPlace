# ADR-008: Multi-Role Authorization Architecture with Two-Phase Administrative Verification Gating

- **ADR Identification Number:** ADR-008
- **Title:** Multi-Role Authorization Architecture with Two-Phase Administrative Verification Gating
- **Status:** Accepted (Implemented)
- **Date:** 2026-10-19
- **Implementation Status:** Fully Implemented and Verified in Production Baseline

## 1. Context
AgriMarket Direct involves asymmetric counterparty risks. While buyers can safely register and browse immediately, farmers list high-value agricultural commodities and delivery workers handle physical produce and cash collection (Cash on Delivery - COD). Allowing unverified actors to immediately publish listings or accept deliveries exposes the platform to fraud, fictitious listings, and theft.

## 2. Problem
How should user permissions and operational access be structured to allow open onboarding while strictly preventing unvetted actors from performing sensitive marketplace mutations?

## 3. Decision Drivers
- Strict segregation of privileges across five roles: `BUYER`, `FARMER`, `DELIVERY_WORKER`, `ADMIN`, `SUPERADMIN`.
- Mandatory Know-Your-Customer (KYC) compliance: Farmers must provide farm details and ID; workers must provide vehicle documentation and license details.
- Administrative oversight: Administrators must inspect submitted verification documents before an account is authorized to transact.
- Clean rejection and resubmission loops: If documents are blurry or incomplete, administrators must provide rejection reasons, allowing users to re-submit without creating duplicate accounts.

## 4. Quality Attributes
- **Security (ISO/IEC 25010):** Principle of least privilege; tamper-proof authorization.
- **Auditability:** Complete historical record of verification approvals, rejections, and reviewer IDs.
- **Usability:** Clear verification status tracking for onboarding users.

## 5. Alternatives Considered
1. **Open Self-Registration without Verification:** Users self-select any role and immediately receive full access to publish listings or claim deliveries.
2. **Centralized Manual Account Creation:** Only administrators can create farmer and worker accounts via internal dashboards.
3. **Two-Phase Verification State Machine with RBAC Middleware (Selected):** Open self-registration with an onboarding state machine (`PENDING`, `VERIFIED`, `REJECTED`). Endpoints are protected by a two-layer security check: first `requireAuth` verifies role membership, then status-gating middleware verifies `verificationStatus === 'VERIFIED'`.

## 6. Advantages and Disadvantages of Alternatives
- **Open Self-Registration:**
  - *Pros:* Zero onboarding friction.
  - *Cons:* Catastrophic fraud risk; fake farmer listings; unvetted drivers absconding with COD cash.
- **Centralized Manual Account Creation:**
  - *Pros:* Complete administrative control.
  - *Cons:* Severe administrative bottleneck; impossible to scale; poor user onboarding experience.
- **Two-Phase Verification State Machine:**
  - *Pros:* Scalable self-service onboarding; robust administrative inspection gate; clear UI feedback (`VerificationStatusCard.tsx`); audit trail in `AdminApproval` table.
  - *Cons:* Requires dedicated administrative review workflow and notification mechanisms.

## 7. Selected Decision
We selected the **Two-Phase Administrative Verification State Machine**. Farmers and delivery workers submit onboarding forms with supporting documents (`POST /api/onboarding/farmer`, `POST /api/onboarding/worker`). Their profile status is set to `PENDING`. Administrative review endpoints (`POST /api/admin/verifications/:id/approve`, `POST /api/admin/verifications/:id/reject`) mutate the state. All write endpoints (`POST /api/farmer/products`, `POST /api/worker/deliveries/:id/accept`) strictly require `VERIFIED` status.

## 8. Decision Justification
This pattern provides the optimal balance between scalable user acquisition and rigorous platform security. It protects the integrity of the marketplace while giving users transparent visibility into their application lifecycle.

## 9. Positive Consequences
- Zero unverified product listings published on the public buyer catalog.
- Complete prevention of unvetted drivers claiming delivery jobs.
- Clear administrative audit trail tracking which admin approved or rejected each user.
- Responsive UI displaying pending or rejected state with actionable re-upload prompts.

## 10. Negative Consequences and Trade-offs
- Slight operational delay before newly registered farmers can begin selling products.
- Requires administrator bandwidth to review incoming KYC applications.

## 11. Implementation Status
Fully implemented.
- Controllers: `backend/src/controllers/onboarding.controller.ts`, `backend/src/controllers/admin.controller.ts`
- Middleware: `backend/src/middleware/requireAuth.ts`
- Frontend UI: `frontend/src/components/onboarding/VerificationStatusCard.tsx`, `FarmerOnboardingForm.tsx`, `WorkerOnboardingForm.tsx`

## 12. Supporting Evidence
- `backend/src/controllers/farmer.controller.ts`: Guard checking `req.user.verificationStatus === 'VERIFIED'` before allowing product creation.
- `backend/src/tests/onboarding.test.ts`: Automated test suite validating verification submission, approval, rejection, and endpoint gating.

## 13. Related Components and Requirements
- Components: VerificationStatusCard, AdminVerificationTable, RouteGuard, OnboardingController.
- Requirements: Section 4 and 5 of `AgriMarket Software Requirements Specification (SRS)` (Farmer & Worker Onboarding and Verification).

## 14. Related ADRs
- ADR-002: Dual-Mode Stateful-Stateless Authentication Strategy
- ADR-006: Decentralized Media Pipeline with Cloudinary
