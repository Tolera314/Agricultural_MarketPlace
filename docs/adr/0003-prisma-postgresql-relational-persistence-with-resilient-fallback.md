# ADR-003: Relational Persistence Layer via Prisma PostgreSQL with High-Availability Read Degradation Fallback

- **ADR Identification Number:** ADR-003
- **Title:** Relational Persistence Layer via Prisma PostgreSQL with High-Availability Read Degradation Fallback
- **Status:** Accepted (Implemented - Supersedes In-Memory Prototype)
- **Date:** 2026-10-22
- **Implementation Status:** Fully Implemented and Verified in Production Baseline

## 1. Context
During early prototype development, `backend/src/services/buyer.service.ts` operated against an in-memory class named `ResilientBuyerStore`. While this facilitated isolated UI testing, it caused severe architectural disconnects: products created by verified farmers and orders updated by delivery workers in PostgreSQL were invisible to buyers, and buyer checkouts did not persist across server restarts.

## 2. Problem
The system required a persistent, type-safe, relational data layer capable of enforcing complex integrity constraints (foreign keys, cascading updates, unique constraints) across 36 models, while ensuring guest browsing capability does not completely collapse during transient network latency spikes to serverless database backends (e.g., Neon PostgreSQL).

## 3. Decision Drivers
- High schema complexity across users, multi-role profiles, listings, multi-leg orders, delivery jobs, cash reconciliations, and audit logs.
- Need for compile-time TypeScript type safety across queries and mutations to prevent runtime schema drift.
- Migration management with automated SQL schema generation.
- Graceful degradation: guest users must be able to explore product categories even during brief remote database connection cold-starts.

## 4. Quality Attributes
- **Data Integrity & Consistency (ISO/IEC 25010):** Strict relational ACID guarantees.
- **Maintainability:** Declarative schema modeling with automated client type generation.
- **Fault Tolerance & Availability:** Resilience against transient serverless connection delays.

## 5. Alternatives Considered
1. **Raw SQL with `pg` (node-postgres) driver:** Handcrafted SQL queries with manual connection pool management.
2. **TypeORM / Sequelize ORM:** Traditional Active Record / Data Mapper ORMs for TypeScript.
3. **Prisma ORM with PostgreSQL and Resilient Buyer Store Fallback (Selected):** Declarative `schema.prisma` definition, auto-generated type-safe client, migration tracking via Prisma Migrate, with `ResilientBuyerStore` repurposed strictly as an emergency in-memory read-only degradation cache.

## 6. Advantages and Disadvantages of Alternatives
- **Raw SQL:**
  - *Pros:* Maximum raw performance, absolute control over SQL queries.
  - *Cons:* High boilerplate, error-prone schema migrations, zero compile-time type checking between SQL output and TypeScript entities.
- **TypeORM / Sequelize:**
  - *Pros:* Mature ecosystem, Active Record familiarity.
  - *Cons:* Fragile TypeScript decorators, complex lazy/eager loading bugs, poor migration ergonomics.
- **Prisma ORM with Resilient Fallback:**
  - *Pros:* Unmatched developer productivity, guaranteed type synchronization between database schema and application code, automated SQL migrations (`prisma/migrations`), clean query syntax.
  - *Cons:* Engine binary overhead, cold-start latency when connecting to serverless PostgreSQL without connection pooling.

## 7. Selected Decision
We selected **Prisma ORM with PostgreSQL** (configured with `@prisma/adapter-pg` connection pooling) as the primary data persistence layer for all domains. The legacy `ResilientBuyerStore` was refactored into a passive, read-only cache fallback that activates only when PostgreSQL connection timeouts occur during non-mutating catalog browsing.

## 8. Decision Justification
Prisma completely eliminates object-relational impedance mismatch in TypeScript. Relational constraints guarantee that an `OrderItem` cannot exist without a valid `Order` and `ProductListing`, ensuring data integrity across financial transactions. The resilient fallback preserves business availability for top-of-funnel guest discovery.

## 9. Positive Consequences
- 100% end-to-end type safety from database column definitions to frontend API responses.
- Elimination of data divergence between farmer listings and buyer search results.
- Automated migration history tracked in version control (`backend/prisma/migrations/`).
- Seamless support for atomic multi-table operations via `prisma.$transaction`.

## 10. Negative Consequences and Trade-offs
- Database schema changes require running `prisma migrate dev` or `prisma db push` and regenerating client binaries (`prisma generate`).
- Deeply nested relational queries require careful `include` / `select` scoping to prevent over-fetching.

## 11. Implementation Status
Fully implemented.
- Schema: `backend/prisma/schema.prisma` (36 models, 22 enums)
- Configuration: `backend/src/config/prisma.ts`
- Migrations: `backend/prisma/migrations/20260424143605_complete_marketplace_schema/` and `20261024_add_consent_based_geolocation/`

## 12. Supporting Evidence
- `backend/src/services/buyer.service.ts`: Implemented database queries (`prisma.productListing.findMany`, `prisma.order.create`).
- `backend/src/tests/buyer.test.ts`: Integration test verifying persistence across product creation and buyer querying.

## 13. Related Components and Requirements
- Components: Prisma Client, PostgreSQL server, migration runner.
- Requirements: AgriMarket Software Requirements Specification (SRS §6.1: Complete data persistence, zero unpersisted orders, relational schema consistency).

## 14. Related ADRs
- ADR-001: Modular Monolithic Architecture Pattern
- ADR-004: Multi-Farmer Cart Partitioning
- ADR-007: Payment Gateway Abstraction
