# MASTER PROMPT: FULL-SYSTEM WHITE-BOX CODE AUDIT & PRODUCTION READINESS ASSESSMENT

## 1. ROLE AND OBJECTIVE

Act as a Senior Software Engineer, Principal QA Engineer, Application Security Engineer, Performance Engineer, Database Engineer, and DevOps/Cloud Infrastructure Engineer.

Your task is to conduct a comprehensive, evidence-based audit of our entire application, covering both frontend and backend, to determine whether the system is genuinely ready for production deployment and real-world market usage.

This is a professional production-readiness audit, not a superficial code review.

Inspect the actual source code, configurations, dependencies, database implementation, API integrations, tests, infrastructure, and deployment workflows.

Our objective is to identify every significant:

- Security vulnerability.
- Functional defect and runtime error.
- Incomplete or unimplemented feature.
- Mock, hardcoded, placeholder, or fake data.
- Frontend/backend integration problem.
- Database integrity and performance issue.
- Scalability and performance bottleneck.
- Accessibility and responsive design problem.
- Deployment and infrastructure risk.
- Testing and quality assurance gap.

**Critical restriction: This is an AUDIT ONLY. Do not modify, refactor, delete, rewrite, or automatically fix any code. Wait for my explicit approval before implementing any changes.**

---

## 2. AUDIT METHODOLOGY

Use a combination of:

1. White-box testing: Inspect internal source code, logic, control flow, dependencies, and implementation details.
2. Static code analysis: Identify defects, vulnerabilities, unsafe patterns, and code quality issues.
3. Dynamic testing: Execute the application and test its actual behavior in a safe local or staging environment.
4. Integration testing: Verify communication between frontend, backend, database, and external services.
5. Security testing: Evaluate attack surfaces, authorization, authentication, data protection, and API security.
6. Performance testing: Evaluate rendering, API response times, database queries, and resource consumption.
7. Deployment assessment: Evaluate whether the system can be safely built, deployed, monitored, recovered, and maintained.

Do not rely exclusively on automated scanners. Manually inspect important business logic and security-sensitive code.

### Source-code inspection requirements

Inspect every relevant source file, not just selected components.

Read the implementation line by line where applicable, including:

- Frontend components, pages, layouts, hooks, services, utilities, and state management.
- Backend routes, controllers, services, middleware, validators, and business logic.
- Database schemas, models, migrations, indexes, and queries.
- Authentication and authorization implementation.
- API contracts and frontend/backend integration.
- Socket.IO implementation and real-time communication.
- Payment and notification integrations.
- File upload and storage implementation.
- Configuration and environment handling.
- Tests, scripts, CI/CD workflows, Dockerfiles, and deployment configurations.

Do not skip files because they appear small, old, or unimportant.

For large repositories, divide the inspection into modules and maintain an explicit audit checklist to ensure complete coverage.

Do not claim that the entire codebase has been inspected if some files or modules remain unexamined.

---

## 3. FRONTEND AUDIT

Inspect the complete frontend implementation.

### A. Functional correctness

Identify:

- Buttons without working actions.
- Forms that do not submit correctly.
- Broken navigation and routing.
- Incorrect redirects.
- Missing loading, success, empty, and error states.
- Incorrect state synchronization.
- Broken search, sorting, filtering, and pagination.
- Incorrect calculations and business rules.
- Features that work only with hardcoded data.
- UI elements that have no corresponding backend functionality.
- Incorrect API response handling.
- Duplicate API requests.
- Race conditions and stale state.
- Unhandled exceptions and runtime crashes.

Verify that all visible functionality actually works.

### B. Frontend security

Inspect:

- XSS vulnerabilities.
- Unsafe HTML rendering.
- Improper input handling.
- Sensitive information exposed in client-side code.
- Insecure token storage.
- Authentication state manipulation.
- Missing route protection.
- Broken role-based access control.
- Insecure file uploads.
- Sensitive data in local storage, URLs, logs, or browser responses.
- CSRF exposure where applicable.
- Insecure third-party scripts and dependencies.

Remember: Hiding a button or protecting a frontend route does not constitute backend authorization.

### C. Performance

Evaluate:

- Largest Contentful Paint (LCP).
- Interaction to Next Paint (INP).
- Cumulative Layout Shift (CLS).
- Unnecessary component re-rendering.
- Large JavaScript bundles.
- Improper image optimization.
- Lazy loading and code splitting.
- Memory leaks.
- Unnecessary network requests.
- Inefficient state management.
- Poor caching strategies.
- Mobile performance.

Identify the actual cause of each performance problem and provide measurable evidence where possible.

### D. UI/UX and accessibility

Check:

- Desktop, tablet, and mobile responsiveness.
- Broken layouts and overflow.
- Keyboard navigation.
- Accessibility labels.
- Color contrast.
- Form validation feedback.
- Consistent design components.
- Error messages understandable to ordinary users.
- Empty states and loading feedback.
- Touch target sizes.

---

## 4. BACKEND AUDIT

Inspect the complete backend implementation.

### A. API correctness

Check every API endpoint for:

- Correct HTTP methods and status codes.
- Request validation.
- Response consistency.
- Error handling.
- Authentication requirements.
- Authorization requirements.
- Business logic correctness.
- Missing endpoints.
- Duplicate endpoints.
- Incorrect database operations.
- Missing pagination.
- Unnecessary data exposure.
- Incorrect transaction handling.

Trace important operations from frontend request to backend processing and database persistence.

### B. Security vulnerabilities

Perform an OWASP-oriented security assessment, including:

- SQL injection and ORM query vulnerabilities.
- Broken authentication.
- Broken object-level authorization (BOLA/IDOR).
- Broken function-level authorization.
- Privilege escalation.
- Mass assignment.
- Insecure direct object references.
- Cross-site scripting exposure.
- CSRF where applicable.
- SSRF.
- Path traversal.
- Insecure file uploads.
- Rate-limiting weaknesses.
- Brute-force attacks.
- Account enumeration.
- Sensitive information disclosure.
- Insecure CORS configuration.
- Improper security headers.
- Weak session and token management.
- Insecure password reset and OTP workflows.
- Inadequate logging and audit trails.

Verify that authorization is enforced on the server for every sensitive operation.

### C. Business logic

Verify that the actual business rules are correctly implemented, including:

- User registration and onboarding.
- Farmer verification and approval.
- Buyer purchasing workflows.
- Product listing and inventory management.
- Order creation and status transitions.
- Delivery assignment and tracking.
- Inter-city logistics.
- Payments and payment verification.
- Refunds and cancellation handling.
- Ratings and reports.
- Farmer posts, comments, and likes.
- Messaging and notifications.
- Administrative permissions.

Check for race conditions, duplicate orders, incorrect inventory deductions, inconsistent payment states, and unauthorized state transitions.

---

## 5. DATABASE AUDIT

Inspect the entire database schema and data-access implementation.

Check:

- Incorrect relationships.
- Missing foreign keys.
- Missing unique constraints.
- Missing indexes.
- Incorrect data types.
- Nullable fields that should be required.
- Duplicate records.
- Data integrity problems.
- Inefficient queries.
- N+1 query problems.
- Missing transactions.
- Unsafe transaction boundaries.
- Incorrect cascade behavior.
- Migration inconsistencies.
- Unindexed search and filtering operations.
- Database connection management.
- Backup and recovery strategy.

Evaluate whether the database design can support increasing users, products, orders, and concurrent requests.

Identify migrations that could cause data loss or downtime.

Do not execute destructive database operations during the audit.

---

## 6. MOCK DATA AND INCOMPLETE IMPLEMENTATION AUDIT

This is a particularly important section.

Search the entire repository for:

- Mock data.
- Dummy records.
- Hardcoded API responses.
- Fake user information.
- Static dashboard statistics.
- Placeholder images.
- Simulated payment results.
- Fake notifications.
- Hardcoded product prices.
- Temporary authentication logic.
- TODO and FIXME comments.
- Empty function implementations.
- Unused endpoints.
- Buttons with placeholder handlers.
- Features that only work in development mode.
- Temporary bypasses and development credentials.

For every finding, determine:

1. Is it development-only or present in the production execution path?
2. Is it actually connected to the database?
3. Is it connected to the real backend API?
4. Does it have a complete implementation?
5. What remains to be implemented?
6. What happens when a real user interacts with it?

Do not report every static value as a defect. Distinguish legitimate configuration, constants, and default values from fake production data.

Create a feature implementation matrix:

| Feature | Frontend | Backend | Database | Integration | Status |
|---|---|---|---|---|---|
| Registration | | | | | |
| Authentication | | | | | |
| Farmer verification | | | | | |
| Product management | | | | | |
| Marketplace | | | | | |
| Orders | | | | | |
| Payments | | | | | |
| Delivery | | | | | |
| Messaging | | | | | |
| Notifications | | | | | |
| Ratings and reports | | | | | |
| Farmer social posts | | | | | |
| Admin management | | | | | |

Use these statuses:

- Fully implemented and verified.
- Implemented but not fully verified.
- Partially implemented.
- Mock implementation.
- Not implemented.
- Broken.

Never mark a feature as complete just because its frontend page exists.

---

## 7. EXTERNAL SERVICES AND INTEGRATIONS

Inspect all third-party integrations and verify their real implementation.

Pay particular attention to:

### Chapa payments
- Real payment initialization.
- Server-side payment verification.
- Webhook signature or authenticity verification.
- Transaction reference validation.
- Duplicate callback protection.
- Idempotency.
- Payment/order state consistency.
- Failed and pending payment handling.
- Retry and recovery mechanisms.
- No trust in frontend payment-success responses.

### SMS and email
- Real provider integration.
- API key security.
- Delivery failure handling.
- Retry policies.
- OTP expiration.
- OTP reuse prevention.
- Rate limiting.

### Location and mapping
- Permission handling.
- GPS failure handling.
- Location validation.
- Distance calculation accuracy.
- Location privacy.
- Incorrect or unavailable coordinates.

### File storage
- Upload validation.
- File size restrictions.
- File type verification.
- Secure access control.
- Storage configuration.
- Image optimization.

### Real-time communication
- Socket.IO authentication.
- Room authorization.
- Connection recovery.
- Message persistence.
- Duplicate message prevention.
- Unauthorized event access.

Never expose production credentials or execute real financial transactions during testing.

---

## 8. DEVOPS AND PRODUCTION DEPLOYMENT AUDIT

Evaluate the complete deployment architecture.

### A. Environment and configuration

Inspect:

- Environment variable management.
- Missing environment variables.
- Exposed secrets.
- Development and production configuration separation.
- Production build configuration.
- Incorrect API URLs.
- Database connection configuration.
- CORS settings.
- Secure cookie configuration.
- Logging configuration.

Verify that the application does not depend on local development settings to run in production.

### B. CI/CD

Inspect:

- Build pipelines.
- Automated testing.
- Linting and type checking.
- Dependency installation.
- Database migration execution.
- Deployment workflow.
- Environment protection.
- Rollback procedures.
- Build failure handling.

Identify missing quality gates.

### C. Infrastructure

Evaluate:

- Hosting architecture.
- Database hosting.
- Connection pooling.
- File storage.
- CDN configuration.
- HTTPS.
- DNS and domain configuration.
- Reverse proxy configuration.
- Health checks.
- Application monitoring.
- Error tracking.
- Backup scheduling.
- Disaster recovery.
- Logging and observability.
- Resource limits.
- Scaling strategy.

### D. Production readiness

Determine whether the application can safely handle:

- Real users.
- Concurrent purchases.
- Multiple farmers updating inventory.
- Payment callbacks.
- Network interruptions.
- Server restarts.
- Database failures.
- Third-party provider downtime.
- Unexpected traffic increases.

Do not assume scalability based on architecture diagrams. Evaluate actual implementation and configuration.

---

## 9. QA AND TESTING AUDIT

Inspect existing automated tests and execute relevant tests in a safe environment.

Evaluate:

- Unit tests.
- Integration tests.
- API tests.
- End-to-end tests.
- Authentication tests.
- Authorization tests.
- Database tests.
- Payment workflow tests using sandbox environments.
- Error-handling tests.
- Regression tests.
- Mobile responsiveness tests.
- Accessibility tests.
- Performance tests.

Identify:

- Missing test coverage.
- Tests that pass without testing meaningful behavior.
- Flaky tests.
- Tests using mocks where real integration verification is required.
- Incorrect assertions.
- Uncovered critical business logic.

Create a test coverage matrix for critical user workflows.

Never claim that functionality has been tested unless the test was actually executed.

---

## 10. ISSUE CLASSIFICATION

Classify every discovered issue using these severity levels:

**P0 — Critical**
Immediate security compromise, financial manipulation, major data loss, or a fundamental production blocker.

**P1 — High**
Serious security vulnerability, broken critical workflow, authorization failure, or major reliability issue.

**P2 — Medium**
Significant functional defect, performance problem, or incomplete feature affecting users.

**P3 — Low**
Minor defects, maintainability issues, non-critical UX problems, or technical debt.

**P4 — Informational**
Optimization opportunities, suggestions, and non-blocking improvements.

Also classify each finding by category:

- Security.
- Functional.
- Performance.
- Database.
- Integration.
- UX/accessibility.
- Testing.
- DevOps.
- Scalability.
- Code quality.

---

## 11. REQUIRED AUDIT REPORT

Create a professional audit report in Markdown:

`docs/audits/production-readiness-audit.md`

Organize the report as follows:

### Section 1: Executive Summary
- Overall system condition.
- Production readiness assessment.
- Critical risks.
- Main strengths.
- Main weaknesses.

### Section 2: Repository Inspection Coverage
- Frontend files inspected.
- Backend files inspected.
- Database files inspected.
- Configuration and infrastructure files inspected.
- Files not inspected and reasons.
- Modules requiring additional investigation.

### Section 3: Architecture Assessment
- Existing architecture.
- Frontend/backend integration.
- Database architecture.
- External service integrations.
- Identified architectural risks.

### Section 4: Security Audit
List each vulnerability with:
- Unique issue ID.
- Severity.
- Category.
- Exact file path.
- Line number or line range.
- Vulnerable code or implementation description.
- Exploitation scenario.
- Business impact.
- Recommended solution.

### Section 5: Functional Audit
Document broken workflows, incorrect logic, missing features, and integration problems.

### Section 6: Mock Data and Incomplete Features
Provide the feature implementation matrix and exact evidence for every finding.

### Section 7: Performance and Scalability
Document bottlenecks, measurements, affected files, and recommendations.

### Section 8: Database Audit
Document schema, query, migration, integrity, and backup problems.

### Section 9: QA and Test Coverage
Report executed tests, results, missing tests, and regression risks.

### Section 10: DevOps and Deployment Readiness
Evaluate build, CI/CD, environment configuration, infrastructure, monitoring, backups, and rollback.

### Section 11: Complete Issue Register
Provide a consolidated list of all findings, sorted by severity.

### Section 12: Recommended Remediation Roadmap
Organize the work into:

- Phase 0: Critical security and production blockers.
- Phase 1: Functional defects and incomplete features.
- Phase 2: Architecture, database, and integration improvements.
- Phase 3: Performance and scalability.
- Phase 4: Deployment hardening and operational readiness.

For each task, specify priority, dependencies, affected modules, estimated complexity, and acceptance criteria.

### Section 13: Final Production Readiness Decision

Choose one:

- READY FOR PRODUCTION.
- READY AFTER MINOR FIXES.
- NOT READY — MAJOR ISSUES REMAIN.
- NOT READY — CRITICAL SECURITY OR FUNCTIONAL BLOCKERS.

Explain the decision with evidence.

---

## 12. IMPORTANT AUDIT RULES

1. Do not modify source code during the audit.
2. Do not automatically fix identified problems.
3. Do not delete or overwrite existing files.
4. Do not hide, suppress, or downgrade errors to make the application appear healthy.
5. Do not assume frontend functionality means backend functionality exists.
6. Do not assume successful compilation means production readiness.
7. Do not assume passing tests mean the system is secure.
8. Do not invent vulnerabilities or report speculative issues as confirmed findings.
9. Distinguish confirmed issues from potential risks requiring further verification.
10. Every finding must have evidence and an exact location wherever possible.
11. Report actual command execution results.
12. Protect production data and credentials.
13. Do not execute destructive tests against production infrastructure.
14. Do not make real payments or send unintended customer notifications.
15. Do not claim complete repository coverage without verifying it.
16. Preserve existing project architecture and business requirements during the audit.

If a tool is unavailable, explicitly report the limitation and provide an alternative verification method.

---

## 13. FINAL INSTRUCTION

Think like an engineer responsible for launching and maintaining a real commercial product, not someone trying to make a development project pass a demonstration.

Be strict, skeptical, and evidence-driven.

Your responsibility is to discover what could fail, what could be exploited, what is unfinished, what could become expensive under load, and what could prevent a successful production launch.

**Do not start fixing anything.**

First complete the audit, generate the report, present the findings, and wait for my approval.

I will review the findings and authorize implementation in controlled phases.

The final goal is a secure, reliable, maintainable, performant, and genuinely production-ready application.