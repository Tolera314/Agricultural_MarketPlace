# ADR-001: Modular Monolithic Architecture Pattern with Layered Domain Boundaries

- **ADR Identification Number:** ADR-001
- **Title:** Adoption of Modular Monolithic Architecture with Layered Domain Boundaries
- **Status:** Accepted (Implemented)
- **Date:** 2026-10-15
- **Implementation Status:** Fully Implemented and Verified in Production Baseline

## 1. Context
AgriMarket Direct is an agricultural e-commerce platform connecting five primary stakeholders in Ethiopia: Farmers, Buyers, Delivery Workers, Administrators, and Super Administrators. The system orchestrates complex workflows including catalog discovery, order partitioning, payment processing, KYC verification, real-time dispatch, and in-platform dispute arbitration. The initial engineering team operates with constrained operational resources and limited DevOps infrastructure overhead.

## 2. Problem
The development team needed to establish the foundational architectural style for the AgriMarket backend and frontend. The architecture had to balance rapid feature delivery, transactional consistency across multi-stakeholder workflows, low deployment operational overhead, and long-term maintainability without incurring premature distributed system complexity.

## 3. Decision Drivers
- High transactional cohesion required across ordering, inventory decrements, payment verification, and delivery dispatch.
- Single small development team responsible for both frontend and backend development.
- Target cloud deployment on single-container or basic cloud VM environments (e.g., Render, Railway, single VPS) to minimize hosting expenditures.
- Need for strict end-to-end TypeScript type sharing and rapid refactoring capabilities.
- Elimination of distributed network serialization, network partition failures, and eventual consistency lag.

## 4. Quality Attributes
- **Maintainability (ISO/IEC 25010):** High modular cohesion, clear separation of concerns, and unified tooling.
- **Reliability:** Strong transactional consistency (ACID) via relational database transactions.
- **Performance Efficiency:** Sub-millisecond internal function call invocations instead of remote RPC/HTTP hops.
- **Operability:** Single deployment artifact, centralized logging, and simple CI/CD pipelines.

## 5. Alternatives Considered
1. **Microservices Architecture:** Decomposing the system into discrete autonomous services (Auth Service, Catalog Service, Order Service, Dispatch Service, Payment Service) communicating via gRPC/REST and asynchronous message brokers (RabbitMQ/Kafka).
2. **Serverless Function-as-a-Service (FaaS):** Implementing backend endpoints as independent AWS Lambda / Cloudflare Workers functions backed by serverless databases.
3. **Modular Monolith (Selected):** A single unified backend codebase structured into discrete domain modules (`controllers/`, `services/`, `routes/`, `middleware/`) with enforced internal boundaries and a shared relational persistence layer, paired with a Next.js App Router frontend.

## 6. Advantages and Disadvantages of Alternatives
- **Microservices:**
  - *Pros:* Independent team scalability, isolated deployment lifecycles, heterogeneous tech stacks.
  - *Cons:* Severe operational overhead, requirement for distributed transaction protocols (Saga pattern), distributed tracing complexity, high network serialization latency, excessive cloud hosting costs.
- **Serverless FaaS:**
  - *Pros:* Pay-per-execution scaling, automated scaling to zero.
  - *Cons:* Cold start latencies (problematic for geolocation calculations and socket connections), vendor lock-in, database connection pool exhaustion under sudden concurrency spikes.
- **Modular Monolith:**
  - *Pros:* Straightforward ACID transactions via `prisma.$transaction`, local in-process service invocations, single CI/CD pipeline, shared domain types across modules, minimal hosting cost.
  - *Cons:* Monolithic horizontal scaling (entire service scales together), risk of architectural erosion if domain boundaries are not strictly enforced.

## 7. Selected Decision
We selected the **Modular Monolithic Architecture** for the AgriMarket backend, built on Node.js, Express, and TypeScript, communicating with a Next.js 15+ frontend via RESTful APIs and Prisma ORM with PostgreSQL.

## 8. Decision Justification
Given the operational constraints, team size, and the imperative for absolute transactional consistency across financial orders and delivery dispatch, the modular monolith delivers the highest engineering velocity and lowest failure surface. It provides the architectural benefits of modular separation without the operational tax of distributed systems.

## 9. Positive Consequences
- Atomic database transactions across order placement, stock allocation, and delivery creation.
- Zero network latency for cross-domain queries (e.g., dispatch checking farmer KYC verification).
- Single, deterministic deployment pipeline (`dist/app.js` and `render.yaml`).
- Fast onboarding and simplified local development (`npm run dev`).

## 10. Negative Consequences and Trade-offs
- Scaling constraints: If catalog read traffic surges, the entire monolith (including worker and admin endpoints) must be horizontally scaled.
- High discipline required: Developers must avoid cross-domain circular dependencies and adhere to layered service interfaces.

## 11. Implementation Status
Fully implemented. The backend codebase is structured into layered modules:
- Routing: `backend/src/routes/*.routes.ts`
- Controllers: `backend/src/controllers/*.controller.ts`
- Business Logic: `backend/src/services/*.service.ts`
- Persistence Layer: `backend/src/config/prisma.ts`

## 12. Supporting Evidence
- `backend/src/app.ts`: Unified Express application bootstrap mounting all route domains.
- `backend/src/index.ts`: HTTP server initialization and graceful shutdown handlers.
- `render.yaml`: Single web service configuration for full backend deployment.

## 13. Related Components and Requirements
- Components: Express application router, Prisma client instance, service orchestration layer.
- Requirements: AgriMarket Software Requirements Specification (SRS §1.2: System-wide availability, low operational cost, sub-second API response times).

## 14. Related ADRs
- ADR-002: Dual-Mode Stateful-Stateless Authentication Strategy
- ADR-003: Relational Persistence Layer via Prisma PostgreSQL
- ADR-004: Multi-Farmer Cart Checkout Partitioning
