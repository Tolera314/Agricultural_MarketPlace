# AgriMarket Policies: Payments, Payouts, Cancellations, Transport & Privacy

Audience: All AgriMarket Users | Language: en

## 1. Payment & Escrow Policy
- **Single Digital Gateway:** All online digital payments on AgriMarket—including Telebirr, CBE Birr, and bank card options—run securely through **Chapa** hosted checkout.
- **Authoritative Payment Verification:** Orders only become **Confirmed** after server-verified payment confirmation from Chapa. No browser redirect alone can mark an order as paid.
- **Retrying Failed or Cancelled Payments:** Buyers can retry Chapa payment directly on an existing **Pending Payment** order without placing duplicate orders or reserving stock twice.
- **Cash on Delivery (`COD`):** Eligible local orders allow payment in `ETB` directly upon verified delivery handover. Maximum COD order value limits and courier unremitted COD limits are strictly enforced.

## 2. Farmer Payouts, Manual Verification & COD Remittance Policy
- **Available Balance vs Pending Settlement:** Order revenue enters **Pending Settlement** while goods are in preparation or transit and credits **Available Balance** once delivery completes safely.
- **Manual Bank / Telebirr Payout Verification:** When a farmer submits a withdrawal request (`Telebirr` or `CBE`), funds are reserved in **Pending Admin Verification** immediately so no double-withdrawal can occur. Payouts only turn **Completed** once an Administrator sends the external bank/wallet transfer and records a verified **External Transfer Reference**.
- **Rejection Refund Protection:** If an Administrator rejects a withdrawal request (for instance due to an incorrect account number), the full held `ETB` amount returns automatically to the farmer's **Available Balance**.
- **Courier COD Settlement:** Delivery workers who collect cash on `COD` orders must submit cash remittance proof within operational timelines; Finance Administrators reconcile submissions as **Approved** or **Rejected**.

## 3. Order Lifecycle & Cancellation Rules
- **Marketplace Order Stages:** Orders progress through **Pending Approval** (when administrative freight review applies), **Approved**, **Pending Payment**, **Confirmed**, **Preparing**, **Ready for Pickup**, **In Transit**, and **Delivered** (or **Partially Delivered** / **Disputed** / **Cancelled** / **Refunded**).
- **Split Multi-Farm Checkout:** Cart items belonging to different farms create clean per-farm sub-orders linked to the buyer's parent checkout, preserving individual farm tracking and independent pre-transit cancellation.
- **Pre-Transit Cancellation Policy:** Buyers may cancel an order before it enters **In Transit** (through **Ready for Pickup**). Reserved farm stock is automatically restored upon cancellation.
- **Post-Dispatch Policy:** Once a delivery worker picks up the goods and marks **In Transit**, self-service cancellation closes. Buyers needing help mid-transit should open a Support Ticket or submit a delivery dispute during handover verification.

## 4. Transportation & Inter-City Pricing Policy
- **Local vs Inter-City Fulfillment:** Short-distance orders within configured city bounds use local last-mile dispatch (`Delivery Fee` calculated transparently). Cross-city or bulk tonnage orders route through fixed inter-city logistics policies (`Base Pickup Fee + Per-Km Distance Tariff + Weight/Volume Rate + Optional Loading Fee`, with transparent multipliers for **Cold-Chain Refrigerated** trucks).
- **Scale Weight & Handover Protection:** Buyers verifying inter-city cargo enter actual scale weight (`kg`) and cargo condition alongside their 6-digit `OTP`. Shortages greater than `0.5 kg`, spoiled items, or damaged crates automatically freeze payout escrow until operations review completes.
- **Distance & ETA Honesty Rule:** Proximity search distances show **straight-line distance** (`km`), while delivery planning clearly labels **road driving distance** and **ETA** when routing is available. If road routing is unavailable, AgriMarket displays **ETA unavailable** rather than guessing arrival times.

## 5. Location Privacy, Ratings & Moderation Policies
- **Location Consent & Separation:** Registered permanent farm coordinates and saved delivery addresses are stored separately from temporary live GPS coordinates. Worker tracking operates strictly during active consented delivery states and halts automatically upon delivery completion or cancellation.
- **Fair Verified Reviews:** Ratings (1–5 stars) apply strictly to real **Delivered** orders, separating Farmer ratings from Delivery Worker ratings.
- **Confidential Reporting:** User reports never alter ratings automatically, never suspend accounts automatically, and remain visible solely to authorized moderation administrators.
