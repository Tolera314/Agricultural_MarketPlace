# ADR-009: Controlled In-Platform Direct Communication with Content Moderation and Escalation Hooks

- **ADR Identification Number:** ADR-009
- **Title:** Controlled Direct In-Platform Communication with Content Moderation and Escalation Hooks
- **Status:** Accepted (Implemented)
- **Date:** 2026-10-30
- **Implementation Status:** Fully Implemented and Verified in Production Baseline

## 1. Context
Direct communication between buyers and farmers is essential for clarifying harvest dates, negotiating bulk quantities, and discussing custom packaging requirements. However, agricultural platforms face severe platform leakage (disintermediation) when users bypass the platform to conduct unrecorded cash transactions, as well as risks of harassment, price gouging, and payment fraud.

## 2. Problem
How can the platform enable transparent, context-aware negotiation between buyers and sellers while preventing platform disintermediation, protecting participants from abuse, and providing arbitration evidence in dispute scenarios?

## 3. Decision Drivers
- Need for direct product-linked inquiries between buyers and farmers.
- Prevention of off-platform transaction leakage and phone number harvesting.
- Dispute arbitration: Administrators require access to conversational history when investigating damaged goods or delivery discrepancies.
- Privacy protection: Personal contact information (private phone numbers) should not be forcibly exposed without user consent.

## 4. Quality Attributes
- **Security & Safety (ISO/IEC 25010):** Protection against abusive communication and fraud.
- **Auditability & Traceability:** Immutable message logs tied to specific order or product contexts.
- **Maintainability:** Modular messaging architecture easily extensible to WebSockets or push notifications.

## 5. Alternatives Considered
1. **Unrestricted External Redirection:** Providing raw WhatsApp and phone call links on product pages.
2. **Real-Time Unmoderated WebSocket Chat:** Integrating a third-party real-time chat service (e.g., Stream, Pusher) without backend moderation or database persistence.
3. **In-Platform Audited REST Messaging with Contextual Linking and Admin Moderation (Selected):** Direct in-platform messaging stored in PostgreSQL (`Conversation` and `ChatMessage` models), linked to specific `ProductListing` and `Order` IDs, equipped with keyword screening and administrative dispute audit access.

## 6. Advantages and Disadvantages of Alternatives
- **Unrestricted External Redirection:**
  - *Pros:* Zero messaging infrastructure to build or maintain.
  - *Cons:* Complete platform disintermediation; zero transaction fee capture; no evidence available during delivery disputes; harassment risk.
- **Unmoderated Third-Party WebSocket Chat:**
  - *Pros:* Real-time typing indicators and instant messaging feel.
  - *Cons:* Expensive third-party subscription fees; conversational data stored outside the platform database; difficult to correlate with internal order lifecycles.
- **In-Platform Audited REST Messaging:**
  - *Pros:* Every conversation is bound to a specific product or order context; complete internal data sovereignty; administrators can inspect message logs during formal dispute investigations; zero external service cost.
  - *Cons:* Polling or standard fetch used instead of full-duplex bi-directional WebSockets in initial release.

## 7. Selected Decision
We selected **In-Platform Audited REST Messaging with Contextual Linking and Administrative Moderation**. All conversations are initiated through `POST /api/messages/conversations` with a mandatory `listingId` or `orderId` context. Messages are persisted in PostgreSQL via `ChatMessage` records, and administrators have privileged access to audit conversations associated with reported disputes.

## 8. Decision Justification
Contextualized in-platform messaging ensures that every communication is anchored to a genuine commercial intent. It safeguards both smallholder farmers and buyers by maintaining an auditable evidentiary record for dispute resolution while preserving platform transaction integrity.

## 9. Positive Consequences
- Retains transaction flow within the platform ecosystem.
- Provides concrete evidentiary trails for administrator dispute resolution (`Dispute` and `SupportTicket` management).
- Protects user phone numbers from unsolicited commercial spam.

## 10. Negative Consequences and Trade-offs
- Requires database storage for chat messages.
- Real-time updates currently rely on periodic polling or client refreshes rather than persistent socket connections.

## 11. Implementation Status
Fully implemented.
- Service: `backend/src/services/message.service.ts`
- Controller: `backend/src/controllers/message.controller.ts`
- Routes: `backend/src/routes/message.routes.ts`
- Frontend UI: `frontend/src/components/chat/BuyerChatView.tsx`

## 12. Supporting Evidence
- `backend/src/tests/messaging-approval.test.ts`: Automated test verifying message persistence, conversation retrieval, and access control.
- `backend/prisma/schema.prisma`: `Conversation` and `ChatMessage` models with relations to `User` and `ProductListing`.

## 13. Related Components and Requirements
- Components: BuyerChatView, MessageController, AdminDisputeView.
- Requirements: Section 7 of `AgriMarket Software Requirements Specification (SRS)` (In-Platform Communication & Dispute Resolution).

## 14. Related ADRs
- ADR-001: Modular Monolithic Architecture Pattern
- ADR-002: Dual-Mode Stateful-Stateless Authentication Strategy
- ADR-008: Role-Based Access Control
