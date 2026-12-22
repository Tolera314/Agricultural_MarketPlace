# AgriMarket Platform Policies, Business Rules & FAQ (English)

Version: 1.0.0 | Audience: Buyers, Farmers, Delivery Workers, Administrators

## 1. Accounts, Registration, Login & Verification
- **Supported Roles:** AgriMarket supports `BUYER`, `FARMER`, `DELIVERY_WORKER`, `ADMIN`, and `SUPERADMIN`.
- **Registration & OTP:** Users register with phone number (Ethiopian format `+251...`) or email, full name, and password, then verify a 6-digit one-time passcode (`OTP`).
- **Google Sign-In:** Users can sign in or link an existing account with Google OAuth (`/onboarding/select-role` assigns the initial role when needed).
- **Farmer Verification:** New farmers start with `verificationStatus = PENDING`. Administrators review KYC documents and farm location. Under default platform policy (`requireFarmerVerification = true`), unverified farmers cannot publish active listings until verified (`VERIFIED`).
- **Delivery Worker Verification:** Delivery workers submit vehicle details (`vehicleType`, `vehiclePlate`, `vehicleCapacityKg`, refrigeration availability, operating cities) and verification documents before accepting delivery offers or inter-city shipments.
- **Session Security:** Access tokens expire quickly and rotate cleanly via HttpOnly refresh tokens. Never share passwords or OTP codes with anyone, including the AI assistant.

## 2. Products, Categories, Units & Farm-Gate Pricing
- **Farmer-Owned Pricing:** Farmers control `pricePerUnit`, unit (`kg`, `quintal`, `crate`, `bunch`, `piece`, etc.), stock quantity (`stockQuantity`), quality grade (`A`, `B`, `C`, `UNGRADED`), and minimum order quantities (`minOrderQty`, `minBulkOrderQty`).
- **Real Availability:** Unreserved available stock equals `max(0, stockQuantity - reservedQuantity)`. Orders validate live availability inside atomic database transactions.
- **Categories & Cultivation:** Listings belong to active agricultural categories (vegetables, grains, legumes, fruits, dairy/poultry, spices, etc.) and indicate organic certification when verified.

## 3. Orders, Checkout & Cancellation Policy
- **Guest Browsing & Cart:** Guests can browse public listings, verified farmers, farmer posts, and ratings, and maintain a local guest cart. Signing in is required before placing an order, messaging, liking/commenting, rating, or reporting. Guest cart items merge automatically into PostgreSQL (`buyer_cart_items`) upon login.
- **Checkout Breakdown:** Orders calculate `productSubtotal + deliveryFee/transportFee + platformCommission + taxAmount - discountAmount` using server-governed pricing rules (`PricingRule` & `LogisticsPolicy`). Default platform commission is configured centrally (commonly 5%).
- **Order Lifecycle States:** `PENDING_APPROVAL` (large/intercity rules) -> `APPROVED` -> `PENDING_PAYMENT` -> `CONFIRMED` -> `PREPARING` -> `READY_FOR_PICKUP` -> `IN_TRANSIT` -> `DELIVERED` (or `PARTIALLY_DELIVERED` / `DISPUTED` / `CANCELLED` / `REFUNDED`).
- **Cancellation Rules:** Buyers may cancel orders only in pre-transit states (`PENDING_PAYMENT`, `PENDING_APPROVAL`, `APPROVED`, `CONFIRMED`, `PREPARING`, `READY_FOR_PICKUP`) before physical pickup or transit begins. Cancelling releases reserved or committed stock. Once `IN_TRANSIT`, buyers cannot cancel and must use support tickets or delivery disputes.

## 4. Payments (Chapa & Cash on Delivery)
- **Single Online Gateway (Chapa):** All digital payment options (Telebirr, CBE Birr, Bank Cards) route exclusively through **Chapa** hosted checkout (`CHAPA`).
- **Payment Verification:** Orders are confirmed only after server-to-server Chapa verification or verified HMAC-SHA256 webhook confirmation (`paidAmount` and `ETB` currency match).
- **Payment Retry:** If a Chapa checkout fails or expires, buyers can retry payment on the exact same order without creating duplicate orders.
- **Cash on Delivery (COD):** Eligible local deliveries support `CASH_ON_DELIVERY`. Delivery workers submit COD cash reconciliations (`CashReconciliation`) for administrative review.

## 5. Local Delivery & Inter-City Fixed-Price Freight
- **Local Delivery (`LOCAL_DELIVERY`):** Short-distance orders within configured city radiuses (`<= 100 km` default threshold) dispatch via nearby verified delivery workers (`DeliveryJob` offers and atomic first-accept assignment).
- **Inter-City Bulk & Consolidated Logistics (`INTERCITY_BULK` / `INTERCITY_CONSOLIDATED`):** Cross-city or bulk cargo uses fixed, transparent tariff policies (`TransportRate`: `basePickupFee`, `ratePerKm`, `ratePerKg`/`ratePerM3`, multi-stop surcharge, loading fee, and cold-chain multiplier for `COLD_CHAIN_REFRIGERATED`).
- **Handover Verification (OTP & Scale Weight):** Local handover uses a 6-digit single-use `deliveryOtp` (24-hour local validity, max 5 failed attempts). Inter-city delivery verification checks OTP (7-day TTL) plus digital scale weight (`receivedQuantityKg`); shortages > 0.5 kg, damaged/spoiled cargo, or manual dispute flags trigger `DeliveryConfirmation` disputes and freeze carrier settlement escrow until admin review.
- **Failed or Blocked Delivery:** Delivery workers facing vehicle breakdown, buyer unavailability, road blockage, or damaged produce must report an incident (`Report Delivery Incident`), record evidence/GPS notes, and avoid marking unhanded orders as delivered.

## 6. Social Activity, Ratings, Reviews & Safety Reporting
- **Farmer Activity Posts:** Verified farmers publish daily text or single-image updates (`FarmerPost`). Authenticated users can like/unlike and post flat comments (`PostComment`).
- **Separated Verified Ratings:** Customers can submit 1–5 star ratings + optional written reviews **only after order completion** (`DELIVERED`), separately evaluating the Farmer and the Delivery Worker. Profiles show "No ratings yet" until real published reviews exist.
- **Private Safety Reporting:** Users can privately report farmers, delivery workers, posts, or comments (`/api/reports`). Reports stay confidential (never displayed publicly and never reveal the reporter's identity to the reported account) and are reviewed by `ADMIN` / `SUPERADMIN` moderators.

## 7. Multilingual & Account Management
- Supported interface and AI assistant languages: **English (`en`)**, **Amharic (`am` / አማርኛ)**, and **Afaan Oromo (`om` / Afaan Oromoo)**. Preferences sync across web and mobile in `UserProfile`. Buyers can toggle `orderSmsUpdates` without suppressing mandatory security/OTP SMS.
