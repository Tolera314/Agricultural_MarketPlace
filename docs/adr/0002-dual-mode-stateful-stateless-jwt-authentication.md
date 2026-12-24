# ADR-002: Dual-Mode Stateful-Stateless Authentication Strategy with HttpOnly JWT Cookies and Token Family Rotation

- **ADR Identification Number:** ADR-002
- **Title:** Authentication Strategy using HttpOnly JWT Cookies with Refresh Token Family Rotation and Revocation
- **Status:** Accepted (Implemented)
- **Date:** 2026-10-18
- **Implementation Status:** Fully Implemented and Verified in Production Baseline

## 1. Context
AgriMarket Direct serves diverse client environments: web desktop browsers, mobile browser clients, and installed Progressive Web App (PWA) clients. The system handles five user roles with distinct privileges and security risks. Securing authentication tokens against client-side script injection (Cross-Site Scripting - XSS) and cross-site interception (Cross-Site Request Forgery - CSRF), while enabling instant administrative session revocation and mobile offline re-authentication, is critical.

## 2. Problem
How should user identity, session state, and access authorization be managed across web and PWA mobile clients without compromising security, scalability, or administrative control?

## 3. Decision Drivers
- Protection of user authentication credentials against XSS token harvesting.
- Protection against CSRF attacks across state-changing API endpoints.
- Ability for administrators to immediately revoke compromised accounts or active sessions (e.g., suspicious delivery worker behavior).
- Support for dual login identifiers: Ethiopian phone numbers (`+2519...`) and email addresses.
- Detection and mitigation of refresh token theft.

## 4. Quality Attributes
- **Security (ISO/IEC 25010):** Confidentiality and integrity of session credentials; resilience against XSS and CSRF.
- **Scalability:** Stateless short-lived access tokens minimizing database lookups on high-frequency API calls.
- **Operability & Auditability:** Real-time session invalidation and audit trail tracking via database token families.

## 5. Alternatives Considered
1. **Server-Side Session Identifiers in Redis:** Storing session objects in an in-memory Redis cluster with session ID cookies.
2. **Stateless JWTs in Browser LocalStorage / IndexedDB:** Issuing long-lived JWTs stored directly in client-side Web Storage and sent via `Authorization: Bearer` headers.
3. **Dual-Mode Architecture (Selected):** Short-lived (15-minute) signed JWT access tokens delivered in `HttpOnly`, `SameSite=Lax`, `Secure` cookies (with Bearer header fallback for mobile/API clients), paired with long-lived (7-day) cryptographically hashed refresh tokens stored in PostgreSQL with token family rotation and reuse detection.

## 6. Advantages and Disadvantages of Alternatives
- **Server-Side Redis Sessions:**
  - *Pros:* Instant invalidation, complete server-side control.
  - *Cons:* Introduces external infrastructure dependency (Redis), increases server RAM requirements, creates a single point of failure.
- **JWTs in LocalStorage:**
  - *Pros:* Fully stateless, easy client implementation.
  - *Cons:* Fatal vulnerability to XSS attacks (any injected script can read `localStorage`), cannot revoke tokens before natural expiration.
- **Dual-Mode HttpOnly JWT + Token Family Rotation:**
  - *Pros:* Immunity to JavaScript XSS exfiltration via `HttpOnly` flag; short lifespan limits exposure window; refresh token reuse detection revokes entire token family if theft is detected; database persistence allows targeted administrator session revocation.
  - *Cons:* Slightly increased database write load during refresh operations (every 15 minutes per active user).

## 7. Selected Decision
We selected the **Dual-Mode HttpOnly JWT Access Token with Database-Backed Refresh Token Family Rotation** pattern. Access tokens expire in 15 minutes; refresh tokens expire in 7 days and are tracked in PostgreSQL (`RefreshToken` table).

## 8. Decision Justification
This hybrid architecture provides defense-in-depth: the short-lived access token ensures standard API routes perform zero database session lookups (maximizing throughput), while the database-persisted refresh token family ensures security teams can revoke access immediately upon fraud detection.

## 9. Positive Consequences
- Client-side JavaScript cannot read access or refresh cookies, neutralizing XSS credential theft.
- Refresh token reuse detection automatically flags compromised token chains and invalidates all descendant sessions.
- Immediate administrative revocation via `revokeAllUserSessions(userId)` by setting `isRevoked: true` and incrementing user `tokenVersion`.

## 10. Negative Consequences and Trade-offs
- Requires CORS configuration with `credentials: true` and explicit origin whitelisting (`ALLOWED_ORIGINS`).
- Token refresh endpoint (`/api/auth/refresh`) must be invoked periodically by client interceptors.

## 11. Implementation Status
Fully implemented.
- Middleware: `backend/src/middleware/auth.ts`, `backend/src/middleware/requireAuth.ts`
- Business Logic: `backend/src/services/auth.service.ts`
- Database Models: `User`, `RefreshToken`, `LinkedIdentity` in `schema.prisma`

## 12. Supporting Evidence
- `backend/src/tests/auth.test.ts`: Automated test verifying token family rotation, reuse detection, and session revocation.
- `backend/src/services/auth.service.ts`: Methods `rotateRefreshToken`, `revokeRefreshToken`, `loginUser`.

## 13. Related Components and Requirements
- Components: Authentication controller, RouteGuard React component, Axios/fetch interceptor.
- Requirements: AgriMarket Software Requirements Specification (SRS §2.1: User credential privacy, role-based endpoint gating, session security).

## 14. Related ADRs
- ADR-001: Modular Monolithic Architecture Pattern
- ADR-008: Role-Based Access Control and Administrative Onboarding Verification
