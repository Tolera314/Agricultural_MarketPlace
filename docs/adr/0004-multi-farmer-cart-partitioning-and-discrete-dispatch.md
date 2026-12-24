# ADR-004: Multi-Farmer Cart Checkout through Atomic Order Partitioning and Discrete Delivery Job Mapping

- **ADR Identification Number:** ADR-004
- **Title:** Multi-Farmer Cart Partitioning into Discrete Sub-Orders for 1-to-1 Delivery Fulfillment
- **Status:** Accepted (Implemented)
- **Date:** 2026-10-25
- **Implementation Status:** Fully Implemented and Verified in Production Baseline

## 1. Context
In the AgriMarket e-commerce platform, buyers frequently select diverse agricultural commodities in a single shopping session (e.g., teff from a farmer in Debre Markos and avocados from a farmer in Wondo Genet). However, the physical reality of Ethiopian logistics dictates that delivery workers operate localized vehicles (motorcycles, pickup trucks) and cannot feasibly pick up goods from disparate geographical regions under a single monolithic delivery job.

## 2. Problem
How can the platform allow buyers the convenience of a unified shopping cart across multiple farmers while maintaining physical feasibility, localized dispatch, and independent order fulfillment for delivery workers?

## 3. Decision Drivers
- High buyer cart abandonment if forced to perform separate checkout transactions for every individual farmer.
- Physical logistics constraint: `DeliveryJob` has a 1-to-1 relationship with `Order` and requires concrete, singular pickup coordinates (`pickupLatitude`, `pickupLongitude`).
- Financial isolation: Each farmer must independently confirm order readiness, receive their respective sub-total, and track fulfillment without seeing other farmers' margins.
- Delivery worker dispatch: Independent drivers must be able to claim, pick up, and deliver individual consignments.

## 4. Quality Attributes
- **Usability (ISO/IEC 25010):** Frictionless buyer checkout experience.
- **Modularity & Operability:** Decoupled fulfillment lifecycles across independent farmers and delivery workers.
- **Reliability:** Atomic transaction execution preventing partial cart checkouts.

## 5. Alternatives Considered
1. **Single-Seller Cart Enforcement:** Restricting the buyer cart to products from a single farmer at any time (adding an item from Farmer B prompts clearing items from Farmer A).
2. **Multi-Stop Traveling Salesperson Delivery Route:** Creating a single `Order` with a multi-stop `DeliveryJob` containing an ordered array of pickup waypoints.
3. **Atomic Cart Partitioning into Sub-Orders (Selected):** Allowing multi-farmer items in a unified cart; upon checkout, the backend transaction atomically partitions the cart into discrete child `Order` records grouped by `farmerId`, linked by a common `transactionReference` or checkout session ID, each spawning its own discrete `DeliveryJob`.

## 6. Advantages and Disadvantages of Alternatives
- **Single-Seller Cart Enforcement:**
  - *Pros:* Trivial data model; 1 order = 1 farmer = 1 delivery job.
  - *Cons:* Extreme user friction, reduced average order value (AOV), user frustration.
- **Multi-Stop Route Delivery Job:**
  - *Pros:* Single order record.
  - *Cons:* Extremely complex algorithmic routing, impossible cross-regional coordination, massive delivery delay if one farmer is delayed, single delivery worker cannot be in two cities.
- **Atomic Cart Partitioning:**
  - *Pros:* Best-in-class buyer UX; clean 1-to-1 mapping between sub-order, farmer pickup location, and assigned delivery worker; localized fulfillment; atomic database commit.
  - *Cons:* Multiple order status lifecycles must be aggregated in the buyer dashboard.

## 7. Selected Decision
We selected the **Atomic Cart Partitioning into Discrete Sub-Orders** pattern. When a buyer submits a cart containing items from N farmers, the backend creates N distinct `Order` records inside a single `prisma.$transaction`. Each `Order` is assigned its respective items, calculates farmer-specific subtotals, and initiates an independent `DeliveryJob` with that farmer's exact farm coordinates.

## 8. Decision Justification
This architecture reconciles the digital expectation of modern e-commerce (unified cart) with the physical realities of agricultural transportation. It isolates operational failures: if Farmer A is delayed, Farmer B's delivery proceeds unhindered.

## 9. Positive Consequences
- Frictionless shopping experience drives higher platform trade volume.
- Delivery jobs are cleanly scoped to individual pickup locations, enabling localized driver dispatch via `dispatch.service.ts`.
- Farmers manage their orders independently via `farmer.controller.ts`.

## 10. Negative Consequences and Trade-offs
- Payment reconciliation must support splitting transaction amounts across multiple orders.
- The buyer order tracking UI must render grouped order progress across distinct delivery legs.

## 11. Implementation Status
Fully implemented.
- Service: `backend/src/services/buyer.service.ts` (`createBuyerOrder`)
- Dispatch: `backend/src/services/dispatch.service.ts`
- Ambiguities Document: `AgriMarket Software Design Description (SDD)` (Decision 1)

## 12. Supporting Evidence
- `backend/src/services/buyer.service.ts`: Lines grouping cart items by `farmerId` and executing `prisma.order.create` inside `prisma.$transaction`.
- `backend/src/tests/buyer.test.ts`: Verification of multi-item order splitting.

## 13. Related Components and Requirements
- Components: CartContext, CheckoutPage, DispatchService, OrderController.
- Requirements: Section 6.4 of `AgriMarket Software Requirements Specification (SRS)` (Order Grouping & Multi-Farmer Fulfillment).

## 14. Related ADRs
- ADR-001: Modular Monolithic Architecture Pattern
- ADR-003: Relational Persistence Layer via Prisma PostgreSQL
- ADR-007: Payment Gateway Abstraction
