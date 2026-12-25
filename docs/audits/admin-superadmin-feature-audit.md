# AgriMarketET — Admin & Super Admin Feature Audit

**Branch:** `feat/website-multilingual-translation`  
**Scope:** End-to-end inspection of Admin (`/dashboard/admin/*`, `/api/admin/*`) and Super Admin (`/dashboard/superadmin/*`, `/api/superadmin/*`) frontend pages, components, API clients, backend controllers/services, middleware, Prisma schema, and tests.  
**Audit Standard:** Statuses assigned strictly per verified code paths from UI -> API client -> Express route/middleware -> service -> Prisma schema.

---

## Status Legend

- **Fully implemented and working** — Complete UI, API integration, authorization, validation, and database persistence.
- **Partially implemented** — Core route/UI exists, but required capabilities, filters, pagination, error handling, or real-data wiring are incomplete.
- **UI only / mock data** — Contains hardcoded/mock fallback values or non-functional UI controls.
- **Missing** — Not implemented in frontend and/or backend.
- **Broken or insecure** — Functional defect, privilege boundary leak, missing validation, or inconsistent data state.

---

## 1. Admin Modules Audit (`/dashboard/admin` & `/api/admin`)

| Area | Feature | Status | Code Evidence & Gaps Identified |
|---|---|---|---|
| **3A. Admin Dashboard** | Total users, farmer/buyer/driver stats, active/suspended counts | **Partially implemented** | `AdminService.getDashboardOverview` returns `totalFarmers`, `verifiedFarmers`, `pendingFarmers`, `totalBuyers`, `totalOrders`, `totalRevenue`, `platformCommission`, `lowStockCount`. Missing `totalUsers`, `totalDrivers`/`verifiedDrivers`/`pendingDrivers`/`onlineDrivers`, active vs suspended counts, product/listing stats, delivery job stats, and recent platform activities (`AuditLog`). |
| | Date-range filtering & charts | **Broken or insecure** | Controller accepts `period`, `startDate`, `endDate`, but `chartData` is hardcoded to last 7 days and `topProducts` ignores the date filter. `totalFarmersTrend`, `totalBuyersTrend`, `totalOrdersTrend`, `totalRevenueTrend` are hardcoded `null` (UI renders `"Unavailable"`). Frontend lacks custom date-range inputs. |
| | Pending administrative tasks | **Partially implemented** | `systemAlerts` checks only `pendingFarmers`, `pendingApprovalCount`, `lowStockCount`; omits pending workers, open moderation reports, open disputes, open support tickets, and pending COD reconciliations. |
| **3B. User Management (Admin)** | Unified user search, filters (role, status, verification, registration date), profile view, activity history, suspend/reactivate with reason | **Missing** | No `/dashboard/admin/users` page or `/api/admin/users` endpoint exists; Admin must jump between separate Farmers/Buyers/Workers pages with no registration-date filter, no pagination UI (`adminApi` strips `meta`), and no user audit/activity history. |
| **3C. Farmer Management** | KYC review, document inspection (`openProtectedDocument`), approve/reject/suspend with notification | **Partially implemented** | Core review/approve/reject/suspend works. Missing pagination UI, registration date filter, farm metadata (`farmSizeHectares`, `region`, `woreda`, `certifications`, `specialties`), farmer listings/orders/activity/reports history inside inspection modal, and error banner on load failure. |
| **3D. Buyer Management** | View buyers, restrict/restore account with reason | **Partially implemented** | List + search + restrict/restore work (`requireRole` + `role === 'BUYER'` guard). Missing status filter, registration date filter, pagination UI, detailed buyer profile modal (addresses, order history, support tickets, complaints), and buyer notification on status change. |
| **3E. Driver & Delivery Management** | Fleet list, KYC document review, approve/reject/suspend, live GPS audit (`/locations`), intercity dispatch (`/intercity`) | **Partially implemented** | Core verification, GPS audit, and intercity logistics control center work. `/dashboard/admin/workers` lacks `availability` filter UI (supported on backend), operating cities/delivery zone display, pagination UI, and driver delivery history/ratings/disputes/COD summary inside inspection modal. |
| **3F. Product & Marketplace Management** | Category CRUD (`/admin/categories`) | **Fully implemented and working** | `CategoryManagementPanel` + `category.controller.ts` + `CategoryService` provide full CRUD, audit logging, and storefront sync. |
| | Product listing moderation (`/admin/products`) | **Partially implemented** | Only toggles `ACTIVE` <-> `PAUSED` without validating `ListingStatus` enum on backend. Missing category & low-stock filters in UI, product detail modal (description, dates, pickup coordinates, order count), `REMOVED` moderation option, farmer notification, and pagination UI. |
| **3G. Order & Transaction Management** | Order list, itemized snapshots, status transitions, intercity approvals | **Partially implemented** | `AdminService.updateOrderStatus` enforces state machine & payment consistency. Order detail modal lacks `Dispute`, `Payment` gateway reference/refund info, delivery timeline events, and status progression controls beyond Cancel. |
| | Refunds (`POST /api/admin/orders/:id/refund`) | **Partially implemented** | Backend `AdminService.refundOrder` is transactional and auditable, **but has zero frontend UI/API client wiring**. |
| | Transactions & COD Reconciliations (`/admin/transactions`) | **Broken or insecure** | `AdminService.getTransactions` hardcodes `paymentStatus: { in: ['COMPLETED', 'PENDING', 'REFUNDED'] }`, excluding **`FAILED`** and **`PARTIALLY_REFUNDED`** transactions. Missing search, status/method/date filters, pagination UI, and refund/dispute inspection. |
| **3H. Reports, Complaints & Support** | Safety & Content Moderation (`/admin/moderation`) | **Partially implemented** | `AdminReportManagement` supports filtering, inspection, hiding/restoring posts/comments, dismissing, and suspending farmers/workers. Missing `DEACTIVATE_BUYER` UI control, investigation-note saving without final closure, and listing/order context links. |
| | Support Tickets (`/api/admin/support-tickets`) | **Missing** | Backend `getSupportTickets` and `updateSupportTicket` exist in `admin.routes.ts`, **but frontend UI and `adminApi` integration are completely missing**. `AdminSidebar` "Incident & Ticket Logs" points to `/dashboard/admin/reports` (a CSV metrics page). |
| | Local Order Disputes (`Dispute` model) | **Missing** | Only intercity disputes appear in `/dashboard/admin/intercity`; local order disputes have no general admin view/resolution workflow. |
| **3I. Notifications & Communication** | Admin notifications inbox & announcements | **Broken or insecure** | `ReportService` writes `Notification` rows for Admins, **but there is no `/api/admin/notifications` endpoint or UI**. `AdminHeader` Bell icon merely redirects to `/dashboard/admin/reports`. No platform-wide or targeted announcement capability exists. |
| **3J. Analytics & Reports** | Operational & financial reports (`/admin/reports`) | **Partially implemented** | Shows 4 summary KPIs and payment method counts. Missing user growth, category breakdown, delivery performance, verification/complaint/dispute stats, custom date-range inputs, refund-adjusted net revenue, and complete CSV export. |

---

## 2. Super Admin Modules Audit (`/dashboard/superadmin` & `/api/superadmin`)

| Area | Feature | Status | Code Evidence & Gaps Identified |
|---|---|---|---|
| **4A. Super Admin Dashboard** | Overview metrics, trends, city trade, recent audit activities | **Partially implemented** | Real metrics & city trade work. Missing role-by-role counts (`ADMIN`, `SUPERADMIN`, `FARMER`, `BUYER`, `DELIVERY_WORKER`), verified/unverified breakdown, product/listing counts, revenue/refund summary, security event counts, and pending system tasks. |
| | Platform Growth Chart (`PlatformGrowthChart.tsx`) | **UI only / mock data** | Falls back to hardcoded fake data (`users: 12..43`, `orders: 8..36`) whenever `data` is loading or not length 4. |
| **4B. Admin Account Management** | Provision admin, search/filter, activate/suspend, role change, revoke sessions | **Partially implemented** | Sole active SuperAdmin safeguard works. Provision modal placeholder falsely states `"Defaults to AdminPassword123!"` while backend generates a random undisclosed password. Missing Admin activity log inspection and granular permission management. |
| **4C. Role & Permission Management** | RBAC enforcement & permission matrix | **Partially implemented** | Route-level `requireRole` works across endpoints, **but there is no formal permission matrix, no granular admin permissions management, and no RBAC configuration UI**. |
| **4D. Platform Configuration** | Settings, markets/cities, categories, intercity routes, pricing rules, transaction limits | **Partially implemented** | Settings persisted in `PlatformSettings` PostgreSQL table (`governance.service.ts`). Missing configurable **supported units** & **quality grades**, **delivery policy (`LogisticsPolicy`) integration**, mandatory/captured **change reason**, and **configuration change history** UI. |
| | Admin pricing rule authorization | **Broken or insecure** | Ordinary `ADMIN` can mutate global `PricingRule` commission/fee values via `PATCH /api/admin/settings/pricing-rules/:id` without bounds validation, and `GET /api/admin/settings` returns hardcoded static `platform` strings instead of `PlatformSettings`. |
| **4E. Financial Oversight** | Platform revenue, settlements, withdrawals, refunds, auditable adjustments | **Missing** | No dedicated SuperAdmin Financial Oversight page (`/dashboard/superadmin/financials`) exists; `FarmerWithdrawal`, `Payment` failures/refunds, `Dispute` resolutions, and manual auditable ledger adjustments lack unified SuperAdmin oversight UI/endpoints. |
| **4F. Audit Logs** | Immutable logs & viewer (`/superadmin/audit-logs`) | **Partially implemented** | `AuditLog` table and `/api/superadmin/audit-logs` exist. Missing auth event logging (`LOGIN_SUCCESS`, `LOGIN_FAILED`, `SESSION_REUSE_DETECTED`, `PASSWORD_RESET`) in `auth.service.ts`; UI missing `MODERATE`/`VIEW` actions, several entity types, date-range filter, dark mode styling, actor name display (renders raw UUID), and CSV export. Controllers fail to forward `ipAddress`/`userAgent` to `logAction`. |
| **4G. Security & System Monitoring** | Security posture (`/superadmin/security`) | **UI only / mock data** | 10 of 12 `SECURITY_CHECKS` in `security/page.tsx` are hardcoded `() => true`. Missing failed login / token reuse / OTP lockout telemetry, recent application/delivery error visibility, and user selector for session revocation. Missing dark mode support. |
| | Database health & system monitoring (`/superadmin/backup`) | **Partially implemented** | DB latency, table counts, and audited backup snapshots work cleanly. Missing runtime subsystem health (Redis, Socket.IO, email/SMS providers, failed notifications/deliveries/jobs) and dark mode support. |

---

## 3. Cross-Cutting Findings

1. **Multilingual Support (`en`, `am`, `om`):** `AdminSidebar`, `AdminHeader`, `SuperadminSidebar`, `SuperadminHeader`, and `AdminLocationViewModal` use `useT()`. **All Admin and SuperAdmin route pages (`page.tsx`) currently contain hardcoded English strings** (`useT()` count = 0 across route pages).
2. **Backend Dependency & Prisma Sync (Baseline Observation):** Merging `main` into `feat/website-multilingual-translation` left `backend/node_modules` missing `helmet`/`groq-sdk` and stale Prisma Client typings until `npm ci` and `npx prisma generate` were executed.
3. **Authorization & Audit Hardening Targets:**
   - Restrict `PATCH /api/admin/settings/pricing-rules/:id` (and commission/fee mutations) strictly to `SUPERADMIN`; make `/api/admin/settings` read live `PlatformSettings`.
   - Enforce granular Admin permissions (`requirePermission`) with safe defaults for existing `ADMIN` accounts while keeping `SUPERADMIN` unrestricted.
   - Add `ipAddress` & `userAgent` metadata capture to all Admin and SuperAdmin audit logs, plus auth lifecycle security audit logging.
