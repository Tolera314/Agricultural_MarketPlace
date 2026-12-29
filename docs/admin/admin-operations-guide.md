# AgriMarket Administrator & SuperAdmin Operations Guide

Audience: Administrators & SuperAdmins | Language: en

## 1. Account Verification & Document Inspection (Farmers & Delivery Workers)
- Review submitted **Pending** farmer applications in **Admin -> Farmers** by inspecting farm details, Kebele/Fayda identification numbers, land ownership records, regional market assignments, and registered farm coordinates.
- Review **Pending** delivery worker applications in **Admin -> Delivery Workers** by verifying vehicle type, plate number, carrying capacity (`kg`), cargo volume (`m³`), cold-chain refrigeration capability, and driving license documents.
- **Interactive Document Viewer (PDF & Images):** Opening any applicant document opens the slide-over **Document Viewer**, supporting inline multi-page `PDF` preview, full-screen browser tab opening, file download, and image zoom/rotation controls.
- Approve qualifying dossiers (`Verified`) or reject/suspend with clear audit notes so applicants can fix missing credentials and resubmit.

## 2. Financial Transactions Governance (Separated Vertical Dashboards)
Under **Admin -> Transactions**, Administrators operate three separate specialized dashboards rather than mixing unrelated queues:
1. **Farmer Withdrawal Requests (Manual Transfer Verification):**
   - Audit pending farmer payout requests showing destination method (`Telebirr` / `CBE`), account number, requested `ETB` amount, and farm profile.
   - After sending the off-platform transfer, open **Record Transfer**, enter the mandatory **External Transfer Reference** and optional settlement notes to mark the payout **Completed**.
   - If account information is invalid or cannot be processed, select **Reject & Release Funds** with an explanation to refund the reserved amount cleanly back to the farmer's Available Balance.
2. **Payment Transactions:**
   - Monitor paginated buyer order payments across **Chapa Digital** and **Cash on Delivery (`COD`)**, tracking gross amounts, platform commissions, delivery fees, payment statuses, and recorded refund totals.
3. **COD Cash-on-Delivery Reconciliations:**
   - Verify courier-submitted cash collection remittances (**Pending Review**) by approving cleared bank/Telebirr deposits (**Approved**) or rejecting discrepant submissions (**Rejected**) with mandatory finance notes.

## 3. Products, Categories, Orders, Inter-City Logistics & Support Tickets
- **Categories & Product Moderation:** Create and maintain official marketplace categories (uploading real Cloudinary category images synced across storefront and farmer dashboards) and pause/restore product listings while keeping farmer-set produce prices untouched.
- **Orders & Refunds:** Inspect frozen unit-price snapshots on local and inter-city orders, record partial/full refunds with immutable audit trails, or cancel pre-delivery orders with administrative reason logging.
- **Inter-City Freight Operations:** Manage corridor routes, review pending high-value/high-tonnage inter-city order approvals, manually assign verified pickup/heavy truck drivers, update pickup/arrival schedules, create consolidated multi-farm truckloads, govern fixed tariff matrices, and settle cargo weight-shortage disputes (`> 0.5 kg`).
- **Support Tickets Queue:** Open **Operations Help -> Incident / Support Tickets** to triage **Open**, **In Progress**, **Resolved**, and **Closed** tickets submitted by buyers, farmers, or workers, and send official replies back to user notifications.

## 4. Safety Reports, Content Moderation & GPS Privacy Audit
- **Reports & Moderation:** Review confidential user reports targeting farmers, delivery workers, farm posts, and comments. Dismiss invalid claims, hide/restore violating content, or suspend violating accounts with documented audit logs—never exposing reporter identities.
- **GPS Location Audit Console:** Authorized admins audit consented worker GPS accuracy, live fleet coverage maps (**Street & Satellite**), stale-signal alerts, and purge retained GPS rows in line with privacy retention policy.

## 5. SuperAdmin Platform Governance
SuperAdmins additionally govern:
- **Users & Role Provisioning:** Provision new `ADMIN` or `SUPERADMIN` accounts, adjust admin roles, suspend/activate accounts, and revoke active user refresh sessions globally.
- **System Settings & Transaction Limits:** Configure global marketplace policies, verification gates, daily/order COD thresholds, notification channels, and mandatory admin-approval triggers.
- **Geographic Regions, Routes & Commissions:** Register Ethiopian cities and agricultural markets (using interactive Street/Satellite map pins), establish inter-city trade corridors, and set global/category commission and fee policies.
- **Platform Content CMS, Security & Database Health:** Edit public **About Us** team profiles/mission, inspect high-risk security audit diffs, verify database table health/latency, and trigger audited backup snapshots.
