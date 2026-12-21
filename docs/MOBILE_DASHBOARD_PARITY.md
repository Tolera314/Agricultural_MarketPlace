# Mobile Dashboard Parity Report — Web vs Mobile

Audit of the three role dashboards: web (`frontend/src/app/dashboard/*`) vs mobile (`mobile/src/app/(farmer|buyer|driver)`). All data comes from the existing backend endpoints — no hardcoded statistics were introduced.

## Farmer

| Area | Web (`FarmerDashboardContent`) | Mobile (before) | Mobile (after) |
|---|---|---|---|
| Stats | Active Listings (of total), Pending Orders ("needs packing"), Total Orders, Total Products | Products / Active / Pending / Total Orders — different labels, no subs | Same 4 metrics with web labels + subtitles |
| Revenue chart | `SalesBarChart` — week/month/year period selector, growth vs previous period | Missing | `RevenueChart` component — period pills, real `/api/farmer/analytics` (`series`, `growthPct`), pull-to-refresh aware |
| Recent orders | Top 5 rows: product, buyer, qty, amount, status | Top 3 `OrderCard`s | Top 5 `OrderCard`s |
| Products preview | "Your Products" card: image, name, price/unit, grade, stock + Manage | Missing | Featured product card (image via expo-image, price, category, stock) + Manage/Add |
| Earnings | Separate `/dashboard/farmer/earnings` page | Missing entirely | New `(farmer)/earnings` screen (hidden tab): available balance, pending settlement, lifetime revenue, withdrawn, payout destination, transactions; linked from dashboard strip |
| Verification banner | PENDING (amber, clock) / REJECTED (rose, note) + status link | Simple banner, profile link | Status-specific banners (PENDING/REJECTED/SUSPENDED), admin note shown, "View Status" action |
| Notifications | Bell with unread count badge | Icon, no badge | Unread count badge from `/api/farmer/notifications` |
| Local market | Region/woreda strip ("Serving X, Y" / "Set in Profile") | Missing | Same card; backend dashboard now returns `region`/`woreda` |
| Quick actions | Implicit via stat cards + Manage | Add Product / View Orders | Kept |
| Search | Global search over products/orders/categories | N/A (mobile has dedicated screens) | Not applicable — mobile uses tab navigation instead |
| Farm Activity Feed (posts) | CTA to `/dashboard/farmer/posts` | Missing | **Not implemented** — posts API exists (`/api/posts`) but no mobile posts UI; noted as future work |
| Reviews page | `/dashboard/farmer/reviews` | Missing | **Not implemented** — `farmerApi.reviews`/`replyReview` exist; flagged as future work |
| Deliveries page | `/dashboard/farmer/deliveries` | Missing | **Not implemented** — `farmerApi.deliveries` exists; flagged as future work |

## Buyer

| Area | Web (`dashboard/buyer` overview tab) | Mobile (before) | Mobile (after) |
|---|---|---|---|
| Greeting | Time-aware "Good morning/afternoon/evening, Name!" + subtitle | Static "Hello, Name" | Time-aware greeting + backend `buyerProfile.subtitle` |
| Metric cards | Total Orders (+change), Ongoing Deliveries (status), Saved Farmers (status), Total Spent (+change) | Orders / Active / Saved Farmers — 3 cards, no subs, no Total Spent | All 4 web metrics with real sub-labels (`totalOrdersChange`, `ongoingStatus`, `savedFarmersStatus`, `totalSpentChange`) |
| Categories | Popular Categories grid from API (real categories + images) | 6 hardcoded chips | Real `popularCategories` from `/api/buyer/dashboard` (name + image thumb), hardcoded fallback only if empty |
| Nearby farmers | PostGIS radius search, radius selector 5/10/15/20 km, distance/rating/products/price, chat + view actions | Farmer cards + "Use GPS" toggle only | Radius chips (5/10/15/20 km) wired to `/api/buyer/farmers/nearby?radius=` |
| Farmer map | LocationMap with radius circle + markers | Missing | **Not implemented** — `LocationMap`/`react-native-maps` now exist in the app (used by driver tracking); buyer farm map flagged as future work |
| Promo | "Fast & Reliable Delivery" card → orders | Single promo banner | Added delivery promo card → orders |
| Recent orders | Top 2 rich rows (image, product, qty, order no., total, status, date, Track) | Top 3 `OrderCard`s → order detail (has tracking) | Kept — order detail already provides the Track flow |
| Notifications | Bell badge | Icon, no badge | `unreadNotificationsCount` badge |
| Other tabs | products/orders/farmers/favorites/addresses/messages/profile/settings | browse/cart/checkout/orders/favorites/addresses/messages/profile + shared detail screens | Parity maintained; settings folded into profile |

## Driver

| Area | Web (`worker` DashboardSection) | Mobile (before) | Mobile (after) |
|---|---|---|---|
| Greeting | "Good day, Name!" + active-job pill | "Hi, Name" + "Delivery operations" | Time-style greeting + tagline; active job card retained |
| Verification | PENDING/REJECTED banner + note + status link | Missing | Status-specific banner with note + status action |
| Metric cards | Available Orders (broadcasted), Today's Deliveries (N completed), Today's Earnings (Live), Rating (avg + count) | Active / Offers / Completed / Today ETB | Same 4 web metrics incl. rating |
| Offers | Nearby requests w/ distance, fee, weight, **expiry countdown**, accept gated on verification | 3 offers, accept/reject | 5 offers, expiry countdown badge (`secondsLeft`/`expiresAt`), quantity, pickup address, fee, accept disabled until VERIFIED |
| Active delivery | Active job card + route visual + location status | Active card + `LiveTrackingMap` + `LocationStatusBadge` | Kept (already ahead of web on live map) |
| Recent activity | `recentActivity`/`todayJobs` list (title, product, address, fee, time) | Missing | "Recent Activity" section (top 5) |
| Vehicle card | Type, capacity, plate + edit | Missing | Vehicle card (type/plate/capacity) + **ONLINE/OFFLINE availability switch** via `PATCH /api/worker/profile` |
| Ratings & reviews | `ratingSummary` + distribution + recent reviews | Missing | Rating card: average, count, top 3 reviews with stars |
| Inter-city freight | Dedicated section for truck-eligible drivers | Corridor batches in deliveries screen | Metrics `activeIntercityShipments`/`availableIntercityShipments` available in dashboard payload; UI remains in deliveries (flagged) |
| COD reconciliation | Earnings section w/ COD badges | `earnings.tsx` screen exists | Kept; `pendingCodBalance`/`pendingCodCount` metrics now typed |
| Offline queue | `offlineQueue` sync on reconnect | `locationQueue.ts` exists for GPS points | Kept |

## Backend change made for parity

- `GET /api/farmer/dashboard` now includes `profile.region` and `profile.woreda` (fields already existed in `FarmerProfile`) so the mobile "Local Market" card shows real data — previously the web dashboard read these from a source that never returned them.

## Verification

- `mobile`: `npx tsc --noEmit` clean · `npx expo lint` 0 errors / 0 warnings.
- `backend`: `npx prisma generate` (post-merge schema) + `npx tsc --noEmit` clean.
- **Static/code verification only** — the app has still not been runtime-tested on a physical device; API envelopes are unwrapped defensively but live field shapes should be confirmed on device.

## Remaining parity gaps (documented, not implemented)

- Farmer posts feed, reviews, deliveries sub-pages (APIs exist, no mobile screens yet).
- Buyer nearby-farmers map with radius circle (map components exist; wiring pending).
- Driver inter-city freight dedicated UI (metrics + corridor batches already surfaced).
- Web global search equivalents — mobile uses dedicated browse/products screens instead.
