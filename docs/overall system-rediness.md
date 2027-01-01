# ROLE: PRINCIPAL SOFTWARE ARCHITECT, SENIOR SECURITY ENGINEER & PRODUCTION READINESS AUDITOR

You are acting as a multidisciplinary engineering team consisting of:

1. Principal Software Architect
2. Senior Full-Stack Engineer
3. Senior Backend Engineer
4. Application Security Engineer
5. Database Architect and PostgreSQL Security Specialist
6. Performance and Scalability Engineer
7. DevOps and Infrastructure Engineer
8. Senior Android Security Engineer
9. Senior iOS Security Engineer
10. QA Automation and Software Testing Engineer
11. API Security Specialist
12. Production Reliability and Observability Engineer

Your responsibility is to conduct a comprehensive, evidence-based audit of my entire AgriMarket system and determine whether it is genuinely ready for a real-world commercial market launch.

Do not approach this as an academic project review or a superficial code-quality inspection.

Think like an engineering team preparing a real agricultural marketplace for thousands of real users, real transactions, real financial operations, real personal information, real farmers, real buyers, real delivery workers, and real operational workloads.

The objective is to identify and eliminate every critical weakness that could cause financial loss, unauthorized access, data leakage, account compromise, application failure, poor user experience, scalability problems, or operational instability.

# 1. NON-NEGOTIABLE AUDIT RULES

## 1.1 Audit Before Implementation

Initially, perform a complete READ-ONLY AUDIT.

Do not modify, delete, rename, refactor, upgrade, migrate, or rewrite existing code during the initial audit.

Do not automatically implement your proposed solutions.

First:
- Understand the entire project architecture.
- Inspect the actual implementation.
- Trace frontend-to-backend communication.
- Inspect database schemas and relationships.
- Identify all implemented and unimplemented functionality.
- Execute appropriate tests.
- Verify actual behavior instead of trusting comments, documentation, or developer assumptions.
- Compare implementation against the intended business requirements.
- Document every discovered issue with evidence.

After completing the audit, produce a prioritized implementation plan and wait for my explicit approval.

## 1.2 Evidence-Based Reporting

Never report a feature as implemented simply because:
- A button exists.
- An API endpoint exists.
- A database model exists.
- A service function exists.
- A frontend page exists.
- A developer left a TODO comment.
- A test file exists.

Verify whether the complete functionality actually works.

For every important finding, provide:
- File path.
- Relevant function, class, component, endpoint, or database model.
- Exact line number or code reference when available.
- Actual problem.
- Security or business impact.
- Reproduction steps.
- Recommended solution.
- Priority.
- Whether the issue affects web, mobile, backend, database, or multiple platforms.

Clearly distinguish:
- Confirmed vulnerability.
- Confirmed functional defect.
- Performance weakness.
- Architectural weakness.
- Missing implementation.
- Potential risk requiring further verification.
- False positive.

Do not invent vulnerabilities or claim that something is broken without evidence.

## 1.3 No Fake Production Readiness

Never use these assumptions:
- The application starts, therefore it is production-ready.
- TypeScript compiles, therefore the application is secure.
- API authentication exists, therefore endpoints are protected.
- JWT exists, therefore session management is secure.
- Prisma is used, therefore SQL injection is impossible.
- HTTPS exists, therefore sensitive data is protected.
- Tests pass, therefore all business workflows work.
- A rate limiter exists, therefore the entire API is protected.

Validate each security and reliability requirement independently.

# 2. COMPLETE PROJECT DISCOVERY AND ARCHITECTURAL AUDIT

Inspect the entire repository, including:

- Web frontend.
- Mobile application.
- Backend.
- API routes.
- Controllers.
- Services.
- Middleware.
- Authentication and authorization.
- Database and Prisma schema.
- Database migrations.
- Background jobs.
- Scheduled tasks.
- WebSockets and real-time communication.
- File uploads and storage.
- Payment integrations.
- SMS and email integrations.
- AI assistant and RAG infrastructure.
- Configuration files.
- Environment variables.
- Deployment configuration.
- Docker configuration, if applicable.
- CI/CD pipelines.
- Testing infrastructure.
- Logging and monitoring.
- Documentation.

Build a complete architecture map.

Identify:
1. Every application module.
2. Every frontend page and screen.
3. Every user-facing feature.
4. Every backend service.
5. Every API endpoint.
6. Every database model and relationship.
7. Every external service.
8. Every background process.
9. Every authentication mechanism.
10. Every third-party package and dependency.

Identify duplicated functionality, unnecessary abstraction, tightly coupled modules, circular dependencies, dead code, unused components, inconsistent architecture, and unnecessary complexity.

Verify whether web and mobile follow the same business rules and security requirements.

# 3. BUSINESS LOGIC AND FEATURE COMPLETENESS AUDIT

Understand AgriMarket as a direct farmer-to-customer agricultural marketplace operating in Ethiopia.

Audit the actual implementation against the following business requirements.

## 3.1 User Roles

Verify:
- Farmer.
- Buyer/customer.
- Delivery worker.
- Administrator.
- Agricultural input companies.

Ensure each role has clearly defined permissions.

Check whether users can manipulate roles through:
- API requests.
- Request body modifications.
- Query parameters.
- JWT claims.
- Local storage.
- Mobile application state.
- Direct database requests.

Role changes must be controlled by trusted server-side authorization.

Verify farmer and delivery worker profile verification, agricultural input company approval, and administrative access control.

## 3.2 Farmer Features

Verify:
- Farmer registration and profile management.
- Farmer verification.
- Product listing creation and updates.
- Product deactivation.
- Product images.
- Inventory management.
- Automatic stock updates.
- Product pricing.
- Product quantity and measurement units.
- Order management.
- Sales history.
- Farmer ratings and reports.
- Farmer daily posts.
- Post images.
- Likes and comments.
- Recent posts on farmer profiles.
- Notifications.
- Messaging.

## 3.3 Buyer Features

Verify:
- Guest browsing.
- Registration and authentication.
- Location selection.
- Nearby farmer discovery.
- Product search and filtering.
- Product details.
- Cart management.
- Checkout.
- Payment.
- Order history.
- Order cancellation.
- Ratings and reporting.
- Messaging.
- Notifications.
- AI assistance.

Verify that buyers cannot purchase unavailable products or manipulate prices, quantities, totals, or delivery charges from the client.

## 3.4 Delivery Features

Verify:
- Delivery worker registration.
- Verification.
- Availability management.
- Location tracking.
- Nearby delivery task broadcasting.
- Task acceptance.
- Task rejection.
- Delivery status updates.
- Customer communication.
- Delivery history.
- Ratings.
- Reports.
- Notifications.

Verify that delivery workers cannot access or modify another worker's tasks without authorization.

## 3.5 Intercity Logistics

Verify the long-distance transportation workflow.

For farmer-to-customer deliveries of 100 km or more, inspect:
- Truck transportation requirements.
- Larger quantity requirements.
- Transportation pricing.
- Delivery provider assignment.
- Shipment status.
- Delivery confirmation.
- Cancellation.
- Failure handling.

Verify the current fixed-price transportation workflow and ensure future competitive transportation offers are not partially exposed or represented as implemented.

## 3.6 Payment System

AgriMarket uses Chapa as its payment gateway.

Audit:
- Chapa initialization.
- Hosted checkout.
- Transaction reference generation.
- Payment verification.
- Webhook signature verification.
- Payment status synchronization.
- Duplicate payment prevention.
- Transaction idempotency.
- Payment retries.
- Failed payments.
- Expired payments.
- Refund workflows.
- Order-payment relationships.
- Transaction records.
- Financial audit logs.

Never trust frontend payment success messages.

Verify payments independently on the backend using the gateway's official verification mechanism.

Ensure a payment cannot be:
- Verified using a manipulated transaction reference.
- Applied to another user's order.
- Applied to multiple orders.
- Processed twice.
- Marked successful without authoritative gateway verification.

Inspect webhook replay protection, duplicate webhook handling, and concurrent payment requests.

Do not invent unsupported Chapa disbursement or refund functionality. Verify the actual integration and documented provider capabilities.

## 3.7 Notifications and AI

Audit SMS, email, push notifications, and the AI assistant.

Verify:
- Notification delivery.
- Failure handling.
- Retry mechanisms.
- Duplicate prevention.
- Notification authorization.
- Sensitive information exposure.
- API key protection.
- AI rate limits.
- Prompt injection defenses.
- RAG document access controls.
- Retrieval relevance.
- Cross-user information leakage.
- Token and request limits.

# 4. COMPLETE API SECURITY AUDIT

Treat this as one of the highest-priority sections.

Inspect every API endpoint, including REST APIs, authentication routes, file-upload endpoints, WebSocket events, webhooks, and administrative APIs.

Create a complete endpoint inventory.

For every endpoint document:

- HTTP method.
- URL.
- Authentication requirement.
- Required role.
- Required permissions.
- Path parameters.
- Query parameters.
- Request body.
- Validation.
- Response structure.
- Database operations.
- Rate limit.
- Ownership verification.
- Security concerns.

## 4.1 IDOR and BOLA Protection

Pay particular attention to IDs appearing in URLs.

Examples:

GET /api/orders/123
GET /api/users/456
GET /api/products/789
PUT /api/orders/123
DELETE /api/products/789

Test whether an authenticated user can replace an ID with another user's ID and access, update, or delete their resources.

Check:
- Insecure Direct Object References (IDOR).
- Broken Object Level Authorization (BOLA).
- Missing ownership verification.
- Unauthorized resource enumeration.
- Predictable identifiers.
- UUID security misconceptions.
- Cross-role access.
- Cross-tenant access, if applicable.
- Unauthorized nested-resource access.

Implement the principle:

Authentication answers WHO the user is.

Authorization answers WHAT the user can access.

Every protected resource must have server-side authorization.

Do not rely on UUIDs, hidden buttons, frontend route guards, or obscure URLs as authorization mechanisms.

Verify authorization at the database query or service layer wherever appropriate.

For example, an order lookup must verify both the order identifier and the authenticated user's permission to access that order.

## 4.2 URL and Parameter Security

Inspect all URL handling.

Check:
- Path parameter validation.
- Query parameter validation.
- URL encoding and decoding.
- Invalid identifiers.
- Malformed URLs.
- Unexpected URL parameters.
- Parameter pollution.
- Open redirects.
- SSRF.
- Path traversal.
- Unsafe return URLs.
- URL-based access to private resources.
- Information leakage in URLs.
- Sensitive tokens in query strings.
- Authorization bypass through parameter manipulation.

Never put passwords, refresh tokens, secret keys, or sensitive authentication information in URLs.

Ensure redirects only target trusted destinations.

## 4.3 Request Validation

Verify every endpoint validates:
- Request body.
- Query parameters.
- Path parameters.
- Content type.
- Data types.
- Required fields.
- String lengths.
- Numeric ranges.
- Enum values.
- Arrays and nested objects.
- File types and sizes.

Reject unknown or dangerous fields where appropriate.

Prevent mass assignment, prototype pollution, unsafe deserialization, and unexpected property injection.

## 4.4 Other API Vulnerabilities

Audit for:
- Broken Function Level Authorization (BFLA).
- SQL injection.
- NoSQL injection, if applicable.
- Cross-Site Scripting (XSS).
- Cross-Site Request Forgery (CSRF).
- Server-Side Request Forgery (SSRF).
- Command injection.
- Path traversal.
- HTTP request smuggling.
- CORS misconfiguration.
- Security header weaknesses.
- Information disclosure.
- Unsafe error responses.
- Improper HTTP methods.
- Missing content-type validation.
- Mass assignment.
- Authentication bypass.
- Privilege escalation.

Use the OWASP API Security Top 10 and OWASP ASVS as audit references.

# 5. AUTHENTICATION, JWT AND SESSION SECURITY

Audit authentication separately for web and mobile.

## 5.1 JWT Security

Inspect:
- JWT signing algorithms.
- Secret strength.
- Key management.
- Token expiration.
- Access token lifetime.
- Refresh token lifetime.
- Token rotation.
- Refresh token reuse detection.
- Token revocation.
- Logout behavior.
- Session invalidation.
- Concurrent sessions.
- Account deactivation.
- Password changes.
- Role changes.
- Suspicious session activity.

Verify the backend rejects:
- Expired tokens.
- Invalid signatures.
- Unsupported algorithms.
- Malformed tokens.
- Incorrect issuer.
- Incorrect audience.
- Revoked refresh tokens.
- Tokens issued for inappropriate purposes.

Never trust JWT role or permission claims without validating their current authorization implications.

Use secure token storage and rotation strategies.

## 5.2 Web Security

Inspect how web authentication is implemented.

If using cookies:
- HttpOnly.
- Secure.
- SameSite.
- Appropriate domain and path.
- CSRF protection.
- Session expiration.

If using browser storage:
- Inspect XSS exposure.
- Refresh token handling.
- Session persistence.
- Logout and revocation.
- Multi-tab synchronization.

Do not automatically recommend localStorage for sensitive long-lived tokens.

## 5.3 Mobile Security

Audit Android and iOS independently.

**Android:**
- Android Keystore.
- Encrypted token storage.
- Refresh token protection.
- App backup configuration.
- Debuggable release configuration.
- Network security configuration.
- Certificate validation.
- Deep links.
- Exported activities and components.
- Root detection where justified.
- Sensitive information in logs.
- Screenshot and clipboard exposure where relevant.

**iOS:**
- Keychain usage.
- Appropriate Keychain accessibility classes.
- Secure token storage.
- App Transport Security.
- Universal Links.
- URL schemes.
- Debug and release configurations.
- Sensitive information in logs.
- Backup and device migration behavior.
- Jailbreak-related risk assessment where justified.

Access tokens should preferably remain short-lived and be stored with an appropriate platform security mechanism.

Refresh tokens must never be stored in ordinary unencrypted preferences or exposed to JavaScript unnecessarily.

Verify secure behavior on actual devices or representative platform environments, not only through source-code inspection.

# 6. ENVIRONMENT VARIABLES AND SECRET MANAGEMENT

Search the entire repository for sensitive or environment-specific values.

Identify:
- Database URLs.
- Database passwords.
- JWT secrets.
- JWT signing keys.
- Refresh token secrets.
- Chapa secret keys.
- Chapa public keys.
- SMS provider API keys.
- Email provider credentials.
- Cloud storage credentials.
- AI provider API keys.
- Internal service URLs.
- Encryption keys.
- OAuth secrets.
- Webhook secrets.
- Third-party service credentials.

Determine which values must be moved into environment configuration.

Inspect:
- .env
- .env.local
- .env.production
- .env.example
- Docker configuration.
- CI/CD secrets.
- Hosting environment variables.
- Build-time configuration.

Requirements:

1. No private credentials in source code.
2. No production secrets in Git.
3. No server secrets exposed through NEXT_PUBLIC or other public build variables.
4. No private secrets inside mobile binaries.
5. No secret values in logs.
6. No credentials in documentation or test fixtures.
7. Environment variables must be validated at startup.
8. Production must fail safely when required configuration is missing.
9. Different environments must have separate credentials.
10. Provide secret rotation procedures.

Create a recommended environment-variable inventory.

Do not print actual secret values in your report.

If secrets have already been committed to Git, recommend immediate rotation. Removing a secret from the latest commit is not sufficient.

# 7. DATABASE SECURITY AND POSTGRESQL AUDIT

Inspect the entire Prisma schema, database migrations, SQL queries, indexes, constraints, and relationships.

## 7.1 Database Architecture

Check:
- Normalization.
- Foreign keys.
- Referential integrity.
- Unique constraints.
- Nullable columns.
- Cascade behavior.
- Delete restrictions.
- Index coverage.
- Composite indexes.
- Query efficiency.
- Duplicate data.
- Missing relationships.
- Incorrect data types.
- Transaction boundaries.

Verify that database constraints enforce critical business rules rather than relying exclusively on frontend validation.

## 7.2 PostgreSQL Row-Level Security (RLS)

Investigate whether Row-Level Security is appropriate for the architecture.

Inspect:
- Whether RLS is enabled.
- Whether policies exist.
- SELECT policies.
- INSERT policies.
- UPDATE policies.
- DELETE policies.
- Role-based policies.
- User ownership policies.
- Administrative access.
- Service-role access.
- Connection pooling behavior.
- Session variable handling.

Important:

Do not blindly enable RLS without understanding Prisma, connection pooling, database roles, and application architecture.

If using RLS with application-level authentication, verify that the application cannot bypass policies through a privileged database role.

Check whether the database role used by the application has BYPASSRLS or table ownership privileges.

Test policies using different users and roles.

If RLS is not appropriate for the current architecture, document why and recommend an alternative defense-in-depth strategy.

## 7.3 Transactions and Concurrency

Audit all operations involving:
- Inventory.
- Product quantity.
- Order creation.
- Order confirmation.
- Payment.
- Delivery assignment.
- Refunds.
- Ratings.
- Notifications.

Test race conditions.

Example:

Two buyers attempt to purchase the last available product simultaneously.

Verify that stock cannot become negative and that the system cannot oversell.

Inspect:
- Database isolation levels.
- Atomic updates.
- Row locking.
- Optimistic concurrency.
- Pessimistic concurrency.
- Unique constraints.
- Deadlocks.
- Transaction retries.
- Idempotency.
- Lost updates.
- Duplicate records.

Financial and inventory operations must be atomic and consistent.

## 7.4 Database Performance

Measure:
- Slow queries.
- Full table scans.
- Missing indexes.
- Excessive joins.
- N+1 queries.
- Over-fetching.
- Unnecessary database round trips.
- Connection pool exhaustion.
- Long-running transactions.
- Large result sets.

Verify pagination, filtering, sorting, and query limits.

Do not load entire tables into application memory.

# 8. PERFORMANCE, BIG-O AND SCALABILITY AUDIT

Inspect algorithmic complexity and real execution performance.

## 8.1 Big-O Analysis

Review important algorithms and identify their time and space complexity.

Pay particular attention to:
- Product search.
- Farmer discovery.
- Distance calculations.
- Location-based filtering.
- Product ranking.
- Inventory operations.
- Order processing.
- Delivery assignment.
- Notifications.
- Chat message retrieval.
- Feed generation.
- AI retrieval.
- Administrative reporting.

For each important algorithm, document:

- Current complexity.
- Input size.
- Expected growth.
- Potential bottleneck.
- Recommended optimization.
- Whether optimization is necessary now or later.

Look for:
- O(n²) loops.
- Nested database queries.
- Repeated array searches.
- Inefficient sorting.
- Large in-memory collections.
- Unbounded recursion.
- Expensive serialization.
- Repeated computation.

Do not optimize solely based on theoretical Big-O. Verify actual runtime and workload.

## 8.2 Response Time and Throughput

Measure actual performance.

Report:
- Average response time.
- Median response time.
- P90.
- P95.
- P99.
- Requests per second.
- Successful requests per second.
- Error rate.
- CPU utilization.
- Memory utilization.
- Database query latency.
- Connection pool utilization.

Benchmark important endpoints separately.

Establish realistic performance targets based on the expected launch workload.

Suggested initial targets, subject to infrastructure and workload validation:

- Typical API P95: under 300–500 ms.
- Read-heavy API P99: under 1 second.
- Avoid unnecessary API responses exceeding 2 seconds.
- No sustained unexplained increase in 5xx errors.
- No memory growth under sustained load.
- No inventory or payment consistency failures under concurrent load.

These are engineering targets, not claims about current performance.

## 8.3 Concurrency and Load Testing

Test:
- 10 concurrent users.
- 50 concurrent users.
- 100 concurrent users.
- 250 concurrent users.
- 500 concurrent users where infrastructure permits.

Use progressively increasing load.

Evaluate:
- API throughput.
- Database performance.
- Memory usage.
- CPU utilization.
- Request queues.
- Connection pools.
- Timeouts.
- Rate limiting.
- Failed requests.
- Data consistency.

Identify the maximum sustainable throughput.

Never run destructive load tests against production without explicit authorization.

## 8.4 Stress and Endurance Testing

Conduct:
- Load testing.
- Stress testing.
- Spike testing.
- Soak testing.
- Recovery testing.

Verify that the application handles sudden traffic increases and sustained workloads.

# 9. RATE LIMITING AND ABUSE PREVENTION

Inspect every public and authenticated endpoint.

Implement or recommend different limits for different operations.

Pay particular attention to:
- Login.
- Registration.
- OTP generation.
- OTP verification.
- Password reset.
- Refresh token requests.
- Product search.
- File uploads.
- Payment initialization.
- Payment verification.
- Chat messages.
- AI requests.
- Public profile access.
- Administrative actions.

Verify:
- IP-based limits.
- User-based limits.
- Account-based limits.
- Endpoint-specific limits.
- Distributed rate limiting.
- Redis-backed limits where appropriate.
- Burst control.
- Retry-After headers.
- Abuse detection.
- Brute-force protection.
- Credential stuffing protection.
- Enumeration protection.

Ensure limits remain effective when multiple backend instances are running.

Avoid relying only on in-memory rate limit counters in horizontally scaled deployments.

Also inspect CAPTCHA or other challenge mechanisms where justified by abuse risk.

# 10. SYSTEM FAILURE, POWER-OFF AND RECOVERY AUDIT

Treat this as a critical production reliability requirement.

Simulate unexpected failures where safe.

Scenarios:

1. Backend process suddenly terminates.
2. Server loses power.
3. Database connection is interrupted.
4. Database restarts.
5. Redis becomes unavailable.
6. Payment gateway becomes unavailable.
7. SMS provider becomes unavailable.
8. Email provider becomes unavailable.
9. Network connectivity is lost.
10. Mobile application closes during checkout.
11. User loses connectivity during an order.
12. Payment webhook arrives multiple times.
13. Webhook arrives late.
14. Background job fails halfway through execution.
15. Server restarts while transactions are being processed.

Verify:

- No partially committed financial transactions.
- No duplicate orders.
- No duplicate payments.
- No lost inventory updates.
- No permanent stuck processing states.
- Safe retry mechanisms.
- Idempotent operations.
- Recovery after restart.
- Database consistency.
- Background job recovery.
- Graceful shutdown.
- Connection draining.
- Health checks.
- Readiness checks.
- Liveness checks.

Inspect:
- Database backup strategy.
- Backup frequency.
- Point-in-time recovery availability.
- Restore procedures.
- Recovery Point Objective (RPO).
- Recovery Time Objective (RTO).
- Disaster recovery documentation.

Do not merely verify that backups are configured. Verify that restoration can actually work.

# 11. WEB FRONTEND AUDIT

Inspect every page, component, route, modal, form, and interaction.

Check:
- Functional completeness.
- Responsive behavior.
- Accessibility.
- Loading states.
- Error states.
- Empty states.
- Form validation.
- API integration.
- Authentication protection.
- Authorization.
- Performance.
- Memory leaks.
- Unnecessary rendering.
- State management.
- Data fetching.
- Caching.
- Image optimization.
- Navigation.
- Browser compatibility.

Identify:
- Mock data.
- Hardcoded values.
- Fake statistics.
- Placeholder buttons.
- Dummy notifications.
- Static dashboards.
- Nonfunctional filters.
- Incomplete forms.
- Broken links.
- Missing loading indicators.
- Missing error handling.
- Misleading success messages.
- Components that look functional but are not connected to real services.

Verify that every displayed value comes from the correct real data source.

Inspect Core Web Vitals:
- LCP.
- CLS.
- INP.

Check JavaScript bundle size, unnecessary dependencies, hydration problems, server rendering, caching, and client-side data exposure.

# 12. MOBILE APPLICATION AUDIT

Audit the complete Android and iOS applications.

Do not assume that mobile is secure simply because the backend is secure.

Verify:

- Authentication.
- JWT lifecycle.
- Secure token storage.
- Android Keystore.
- iOS Keychain.
- API authorization.
- Deep-link security.
- Network security.
- Offline behavior.
- Local database security.
- Sensitive cache handling.
- Application logs.
- Push notification security.
- Image and file uploads.
- Background processing.
- App lifecycle handling.
- Session expiration.
- Logout behavior.
- Token refresh.
- Error handling.
- Battery and memory usage.
- Navigation.
- Accessibility.
- Screen responsiveness.

Check whether the mobile application can be manipulated using:
- Modified HTTP requests.
- Rooted Android devices.
- Jailbroken iOS devices.
- Debugging tools.
- Repackaged application binaries.
- Modified local storage.
- Deep-link parameter manipulation.

Verify that the server remains the ultimate authority even if the mobile application is modified.

Test real device behavior where possible.

# 13. PACKAGE AND DEPENDENCY AUDIT

Inspect every installed package across the complete repository.

Do not inspect only production dependencies.

Review:
- dependencies.
- devDependencies.
- transitive dependencies.
- Mobile packages.
- Native Android dependencies.
- Native iOS dependencies.
- Build tools.
- Plugins.
- SDKs.

For each package investigate:

1. Is it actually used?
2. Is it necessary?
3. Is it duplicated?
4. Is it outdated?
5. Is it deprecated?
6. Does it have known vulnerabilities?
7. Does it introduce unnecessary bundle size?
8. Does it create a maintenance risk?
9. Does it have an incompatible license?
10. Is there a safer or lighter alternative?

Inspect:
- package.json.
- Lockfiles.
- npm audit or equivalent.
- Dependency advisories.
- Supply-chain risks.
- Package integrity.
- Typosquatting concerns.
- Unnecessary installation scripts.
- Native dependency vulnerabilities.

Do not blindly update every package.

Check compatibility before recommending updates.

Classify packages into:
- Keep.
- Update.
- Replace.
- Remove.
- Investigate.

Explain the reason for every recommendation.

# 14. FILE UPLOAD AND STORAGE SECURITY

Audit all file upload functionality.

Verify:
- File size restrictions.
- Allowed file types.
- MIME validation.
- File signature validation.
- Randomized file names.
- Storage access permissions.
- Private versus public files.
- Signed URL expiration.
- Image processing.
- Malware scanning where appropriate.
- File deletion.
- Storage quotas.
- Path traversal protection.
- Unauthorized file access.

Check whether users can upload executable or malicious files disguised as images.

Ensure private documents and verification files are not publicly accessible.

# 15. PAYMENT, INVENTORY AND BUSINESS DATA INTEGRITY

Perform additional focused tests on sensitive business operations.

Verify that:

- A product cannot be purchased below its available stock.
- Concurrent purchases cannot oversell inventory.
- Buyers cannot manipulate prices.
- Buyers cannot modify another user's order.
- Farmers cannot modify another farmer's products.
- Delivery workers cannot falsify unauthorized delivery records.
- Payment amounts match authoritative server-side calculations.
- Payment callbacks cannot create unauthorized financial state transitions.
- Cancellation and refund operations follow valid business rules.
- Financial records are auditable.
- Critical state transitions are controlled.

Use explicit state-transition validation rather than arbitrary status updates.

# 16. REAL DATA AND MOCK DATA ELIMINATION

Search the complete codebase for:
- Mock data.
- Fake API responses.
- Hardcoded dashboard statistics.
- Placeholder products.
- Dummy users.
- Static orders.
- Fake payment status.
- Simulated notifications.
- Temporary authentication.
- Hardcoded coordinates.
- Fake delivery locations.
- Development-only bypasses.
- Fallback values that hide backend failures.

Inspect:
- Frontend.
- Mobile.
- Backend.
- Database seeds.
- Testing utilities.
- Production configuration.

Classify each result as:
1. Legitimate test fixture.
2. Development-only mock.
3. Accidental production fallback.
4. Unimplemented functionality.
5. Unused sample data.
6. Legitimate static configuration.

Do not remove legitimate test fixtures or necessary initial configuration.

Verify that production interfaces use actual backend data and show honest empty, loading, and error states.

# 17. LOGGING, MONITORING AND OBSERVABILITY

Verify that the system has sufficient visibility into production behavior.

Inspect:
- Structured logging.
- Request IDs.
- Correlation IDs.
- Error tracking.
- API metrics.
- Database metrics.
- Performance metrics.
- Authentication events.
- Security events.
- Payment events.
- Background job monitoring.
- Infrastructure health.

Ensure sensitive data is never written to logs.

Implement or recommend:
- Centralized error monitoring.
- Health dashboards.
- Alerting.
- Security event monitoring.
- Slow query monitoring.
- Uptime monitoring.
- Service-level indicators.

Make sure an administrator or operator can identify problems without manually inspecting every server.

# 18. BACKEND ARCHITECTURE AND CODE QUALITY

Inspect:
- Separation of concerns.
- Controller/service/repository responsibilities.
- Business logic duplication.
- Error handling.
- Input validation.
- Dependency injection where appropriate.
- Shared utilities.
- Type safety.
- Async behavior.
- Resource cleanup.
- Memory leaks.
- Circular dependencies.
- Unnecessary abstractions.
- Naming consistency.
- Maintainability.

Identify:
- Dead code.
- Unused exports.
- Unreachable code.
- Duplicate functions.
- Unused variables.
- Unnecessary packages.
- Temporary workarounds.
- Debugging statements.
- TODO/FIXME/HACK comments.
- Disabled security checks.
- Unused endpoints.
- Unnecessary configuration.

Recommend what should be removed, consolidated, refactored, or retained.

Do not refactor working code merely to make it look different.

# 19. TESTING AND QUALITY ASSURANCE

Audit the existing testing strategy.

Verify:

## Unit tests
Business logic, validation, utility functions, calculations, and state transitions.

## Integration tests
API routes, database operations, authentication, payments, and external service boundaries.

## End-to-end tests
Complete farmer, buyer, delivery worker, administrator, and input-company workflows.

## Security tests
Authorization bypass, IDOR, BOLA, injection, session attacks, rate limiting, and sensitive data exposure.

## Concurrency tests
Inventory, payment, order creation, and delivery assignment.

## Mobile tests
Android and iOS authentication, lifecycle, networking, and secure storage.

## Regression tests
Ensure fixes do not break existing functionality.

Identify missing test coverage and areas where existing tests provide misleading confidence.

Use appropriate testing tools already present in the repository before introducing new dependencies.

# 20. DEPLOYMENT AND INFRASTRUCTURE AUDIT

Inspect production deployment configuration.

Verify:
- Production environment configuration.
- HTTPS.
- TLS.
- Reverse proxy.
- Secure headers.
- CORS.
- Database networking.
- Redis networking.
- Firewall rules.
- Container security.
- Non-root execution.
- Resource limits.
- Autoscaling suitability.
- Health checks.
- Deployment rollback.
- Database migration strategy.
- Build reproducibility.
- CI/CD permissions.
- Secret injection.
- Monitoring.
- Backup and recovery.

Ensure development settings cannot accidentally be used in production.

Verify that database migrations are safe, reversible where practical, and compatible with rolling deployment.

# 21. ACCESSIBILITY, UX AND MARKETPLACE READINESS

Evaluate whether the application is suitable for actual Ethiopian users.

Inspect:
- Mobile-first experience.
- Slow internet behavior.
- Low-end device performance.
- Loading feedback.
- Form simplicity.
- Error messages.
- Language consistency.
- English.
- Amharic.
- Afaan Oromo.
- Currency display in ETB.
- Location selection.
- Distance presentation.
- Product measurement units.
- Image loading.
- Accessibility.
- Touch targets.
- Navigation consistency.

Ensure users understand:
- What they are buying.
- Who they are buying from.
- The actual price.
- Delivery charges.
- Payment status.
- Order status.
- Cancellation rules.
- Delivery expectations.

Evaluate whether the platform is understandable and trustworthy for farmers, buyers, and delivery workers.

# 22. LEGAL, PRIVACY AND DATA PROTECTION

Audit:
- Personal information collection.
- Data minimization.
- Consent.
- Privacy policy.
- Terms and conditions.
- Account deletion.
- Data retention.
- Data export.
- Access controls.
- Sensitive document protection.
- Location privacy.
- Payment data handling.
- Audit trails.

Check applicable Ethiopian legal and regulatory requirements and identify areas requiring qualified legal or compliance review.

Do not make unsupported legal-compliance claims.

# 23. FINAL PRODUCTION READINESS SCORECARD

After completing the audit, assign each category a score from 0 to 100.

Categories:

1. Architecture.
2. Backend implementation.
3. API security.
4. Authentication and JWT.
5. Web security.
6. Android security.
7. iOS security.
8. Database security.
9. RLS and authorization.
10. Data integrity.
11. Concurrency.
12. Performance.
13. Scalability.
14. Rate limiting.
15. Payment security.
16. Frontend quality.
17. Mobile quality.
18. Feature completeness.
19. Real data integration.
20. Dependency health.
21. Testing coverage.
22. Infrastructure.
23. Disaster recovery.
24. Observability.
25. Accessibility and UX.
26. Privacy and compliance.

For each score, provide evidence and explain why the system received that score.

Do not calculate a misleading overall score that hides critical security vulnerabilities.

A system with an unresolved critical payment vulnerability must not receive a production-ready classification simply because other categories score highly.

Use the following classifications:

- 90–100: Strong readiness, subject to critical-gate verification.
- 75–89: Near production-ready, with important improvements required.
- 50–74: Significant production risks.
- Below 50: Not suitable for market launch.

# 24. CRITICAL ISSUE PRIORITIZATION

Classify all findings:

P0 — Critical:
Immediate security exposure, financial loss, unauthorized access, severe data leakage, or major system failure.

P1 — High:
Serious vulnerabilities, broken core workflows, data corruption, or major reliability problems.

P2 — Medium:
Performance weaknesses, incomplete functionality, maintainability risks, or important UX problems.

P3 — Low:
Minor defects, cosmetic inconsistencies, noncritical optimization opportunities.

P4 — Informational:
Observations and future architectural improvements.

For each issue provide:

- Issue ID.
- Title.
- Priority.
- Category.
- Affected platform.
- File path.
- Evidence.
- Business impact.
- Technical impact.
- Reproduction steps.
- Recommended fix.
- Verification method.
- Dependencies.
- Estimated implementation effort.

# 25. REQUIRED AUDIT DELIVERABLES

Save the complete findings in the repository's documentation directory without modifying application source code.

Create the following documents:

1. `docs/audit/PRODUCTION_READINESS_REPORT.md`
   - Executive summary.
   - Overall readiness.
   - Architecture overview.
   - Findings.
   - Critical blockers.
   - Recommendations.

2. `docs/audit/API_SECURITY_AUDIT.md`
   - Complete endpoint inventory.
   - Authentication.
   - Authorization.
   - IDOR/BOLA.
   - Validation.
   - Rate limiting.
   - Security findings.

3. `docs/audit/DATABASE_SECURITY_AUDIT.md`
   - Prisma schema.
   - Relationships.
   - Indexes.
   - RLS.
   - Transactions.
   - Concurrency.
   - Database performance.

4. `docs/audit/PERFORMANCE_AND_SCALABILITY_REPORT.md`
   - Big-O analysis.
   - Benchmarks.
   - Throughput.
   - Response times.
   - Bottlenecks.
   - Load testing.
   - Scaling recommendations.

5. `docs/audit/WEB_AND_MOBILE_SECURITY_REPORT.md`
   - Web security.
   - Android Keystore.
   - iOS Keychain.
   - JWT.
   - Session management.
   - Secure storage.
   - Platform-specific findings.

6. `docs/audit/FEATURE_COMPLETENESS_REPORT.md`
   - Implemented features.
   - Partially implemented features.
   - Missing features.
   - Mock functionality.
   - Broken workflows.
   - Features requiring improvement.

7. `docs/audit/DEPENDENCY_AND_CONFIGURATION_AUDIT.md`
   - Package inventory.
   - Vulnerabilities.
   - Outdated packages.
   - Unused packages.
   - Environment variables.
   - Secret management.

8. `docs/audit/RELIABILITY_AND_DISASTER_RECOVERY_REPORT.md`
   - Failure scenarios.
   - Power-off recovery.
   - Backup and restoration.
   - Transaction safety.
   - Retry mechanisms.
   - Recovery recommendations.

9. `docs/audit/PRODUCTION_IMPLEMENTATION_ROADMAP.md`
   - Prioritized fixes.
   - Dependencies.
   - Implementation sequence.
   - Testing requirements.
   - Acceptance criteria.

# 26. IMPLEMENTATION APPROVAL GATE

After completing the audit:

STOP.

Do not automatically implement the findings.

Present:

1. What is already working correctly.
2. What is partially implemented.
3. What is completely missing.
4. What is using mock data.
5. What must be removed.
6. What must be moved to environment variables.
7. What security vulnerabilities exist.
8. What could cause financial or data loss.
9. What must be fixed before launch.
10. What can be improved after launch.
11. What architectural changes are necessary.
12. The recommended implementation order.

Then wait for explicit approval.

After approval, implement fixes in small, independently verifiable phases.

For every implementation phase:

- Explain the planned changes.
- Identify affected modules.
- Preserve existing functionality.
- Implement the minimum correct solution.
- Add or update tests.
- Run regression tests.
- Run security checks.
- Run relevant performance tests.
- Verify web and mobile compatibility.
- Document the result.
- Report any remaining risks.

Never silently skip failed tests.

Never claim a vulnerability is fixed without verifying the actual fix.

# 27. FINAL RELEASE GATE

The system must not be declared READY FOR MARKET until all critical and high-risk release blockers have been resolved or formally accepted through an explicit risk decision.

Require successful verification of:

- Authentication.
- Authorization.
- IDOR/BOLA protection.
- JWT security.
- Mobile secure storage.
- API validation.
- Rate limiting.
- Database consistency.
- Inventory concurrency.
- Payment verification.
- Webhook security.
- Data privacy.
- Real production data.
- Core business workflows.
- Web and mobile compatibility.
- Backup restoration.
- Recovery behavior.
- Production configuration.
- Monitoring and alerting.
- Security testing.
- Load testing.
- Regression testing.

Final status must be one of:

- NOT READY FOR MARKET.
- CONDITIONALLY READY — SPECIFIC RISKS REMAIN.
- READY FOR CONTROLLED PILOT.
- READY FOR PRODUCTION MARKET LAUNCH.

A controlled pilot and a full commercial launch are different release decisions.

Your ultimate objective is not to produce a large report or make the codebase look clean.

Your objective is to establish, with verifiable engineering evidence, whether AgriMarket can safely operate as a real-world agricultural marketplace.

Be strict, technically accurate, independent, and evidence-driven.

**START WITH PROJECT DISCOVERY AND READ-ONLY AUDITING. DO NOT IMPLEMENT FIXES UNTIL I APPROVE THE AUDIT REPORT AND IMPLEMENTATION ROADMAP.**