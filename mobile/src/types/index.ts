export type Role = 'FARMER' | 'BUYER' | 'DELIVERY_WORKER' | 'ADMIN' | 'SUPERADMIN';

export interface AuthUser {
  id: string;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  role: Role;
  isVerified?: boolean;
  onboardingStatus?: string;
  avatarUrl?: string | null;
  preferredLanguage?: 'en' | 'am' | 'om';
  orderSmsUpdates?: boolean;
  createdAt?: string;
}

export interface AuthTokensPayload {
  accessToken?: string;
  token?: string;
  refreshToken?: string;
  user?: AuthUser;
}

export interface AuthSessionData {
  accessToken?: string;
  token?: string;
  refreshToken?: string;
  user: AuthUser;
}

export interface ApiError {
  message: string;
  field?: string;
  code?: string;
  status?: number;
  retryAfterSeconds?: number;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  count?: number;
  meta?: Record<string, unknown>;
  error?: { message?: string; field?: string; code?: string };
  message?: string;
}

export type Envelope<T> = ApiResponse<T> | T;

// ─── Addresses & Coordinates ──────────────────────────────────────

export interface AddressLike {
  label?: string | null;
  name?: string | null;
  recipientName?: string | null;
  streetAddress?: string | null;
  street?: string | null;
  subcity?: string | null;
  city?: string | null;
  kebele?: string | null;
  woreda?: string | null;
  zone?: string | null;
  region?: string | null;
  address?: string | null;
  phone?: string | null;
  deliveryNotes?: string | null;
}

export interface BuyerAddress {
  id: string;
  buyerId?: string;
  label: string;
  streetAddress: string;
  city: string;
  subcity?: string | null;
  latitude: number;
  longitude: number;
  isDefault: boolean;
  deliveryNotes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateAddressInput {
  label?: string;
  streetAddress: string;
  city?: string;
  subcity?: string;
  latitude?: number;
  longitude?: number;
  isDefault?: boolean;
  deliveryNotes?: string;
}

// ─── Marketplace Catalog & Farmers ────────────────────────────────

export interface ProductImage {
  url: string;
  isPrimary?: boolean;
}

export interface CategoryItem {
  id?: string;
  name: string;
  slug?: string;
  image?: string;
  count?: string;
  itemCount?: number;
}

export interface ProductListing {
  id: string;
  name: string;
  description?: string | null;
  category?: string | { name?: string | null } | null;
  categoryId?: string;
  categoryName?: string | null;
  pricePerUnit: number;
  price?: number;
  unit?: string | null;
  stockQuantity?: number | null;
  availableQuantity?: number | null;
  availableStock?: number | null;
  status?: string;
  imageUrl?: string | null;
  images?: (ProductImage | string)[];
  farmerId?: string;
  userId?: string;
  farmerName?: string;
  farmName?: string;
  farmer?: {
    id?: string;
    name?: string;
    farmName?: string;
  };
  originCity?: string | null;
  locationName?: string | null;
  distanceKm?: number | null;
  distanceDisplay?: string | null;
  distanceRangeDisplay?: string | null;
  locationRangeDisplay?: string | null;
  minOrderQty?: number | null;
  minBulkOrderQty?: number | null;
  qualityGrade?: string | null;
  handlingRequirement?: string | null;
  cargoVolumePerUnitM3?: number | null;
  harvestDate?: string | null;
  farmerVerified?: boolean;
  rating?: number | null;
  averageRating?: number | null;
  reviewsCount?: number | null;
  isFavorite?: boolean;
  isSaved?: boolean;
  intercityEligible?: boolean;
  pickupLatitude?: number;
  pickupLongitude?: number;
  createdAt?: string;
}

export interface FavoriteRecord {
  id?: string;
  listingId?: string;
  product?: ProductListing;
  listing?: ProductListing;
}

export interface FarmerSummary {
  id: string;
  userId?: string;
  name?: string;
  fullName?: string;
  farmName?: string;
  locationName?: string;
  distanceKm?: number | null;
  distanceDisplay?: string | null;
  distanceRangeDisplay?: string | null;
  rating?: number | null;
  averageRating?: number | null;
  reviewsCount?: number | null;
  productsSummary?: string;
  productThumbnails?: { id: string; name: string; imageUrl?: string | null }[];
  activeProductsCount?: number;
  priceRangeDisplay?: string;
  bio?: string | null;
  description?: string | null;
  isSaved?: boolean;
  isVerified?: boolean;
  avatarUrl?: string | null;
  verificationStatus?: string;
  latitude?: number;
  longitude?: number;
}

export interface FarmerDetailResponse {
  farmer: FarmerSummary;
  products?: ProductListing[];
  listings?: ProductListing[];
}

// ─── Orders, Checkout & Live Tracking Snapshot ────────────────────

export interface CheckoutLineItem {
  listingId: string;
  quantity: number;
}

export interface CheckoutCalculation {
  productSubtotal?: number;
  subtotal?: number;
  deliveryFee?: number | null;
  transportFee?: number | null;
  loadingFee?: number | null;
  logisticsCommission?: number | null;
  platformCommission?: number | null;
  platformFee?: number | null;
  serviceFee?: number | null;
  taxAmount?: number | null;
  discountAmount?: number | null;
  totalAmount?: number | null;
  total?: number | null;
  grandTotal?: number | null;
  currency?: string;
  requiresDelivery?: boolean;
  pickupSummary?: {
    farmsCount?: number;
    locations?: string[];
    label?: string;
    cityName?: string;
    latitude?: number;
    longitude?: number;
  };
  fulfillmentType?: string;
  isFulfillable?: boolean;
  unfulfillableReason?: string;
  requiresAdminApproval?: boolean;
  transportBreakdown?: {
    quotationToken?: string;
    basePickupFee?: number;
    distanceCharge?: number;
    weightCharge?: number;
    loadingFee?: number;
    platformLogisticsCommission?: number;
    multiStopSurcharge?: number;
  } | null;
  totals?: {
    subtotal?: number;
    productSubtotal?: number;
    deliveryFee?: number | null;
    platformCommission?: number | null;
    platformFee?: number | null;
    total?: number | null;
    grandTotal?: number | null;
  };
}

export interface CreateOrderInput {
  items: CheckoutLineItem[];
  deliveryAddress: string;
  deliveryAddressId?: string;
  deliveryLatitude?: number;
  deliveryLongitude?: number;
  destinationCity?: string;
  quotationToken?: string;
  requiresDelivery?: boolean;
  paymentMethod: string;
  buyerNotes?: string;
  idempotencyKey?: string;
}

export interface OrderItem {
  id?: string;
  productName?: string;
  name?: string;
  quantity?: number;
  unitPrice?: number;
  agreedUnitPrice?: number;
  pricePerUnit?: number;
  totalPrice?: number;
  subtotal?: number;
  unit?: string;
}

export interface Order {
  id: string;
  orderNumber?: string;
  parentOrderId?: string | null;
  isParentOrder?: boolean;
  farmerId?: string | null;
  status: string;
  totalAmount?: number;
  subtotal?: number;
  totalPrice?: number;
  productSubtotal?: number;
  deliveryFee?: number;
  platformCommission?: number;
  paymentStatus?: string;
  paymentMethod?: string;
  requiresDelivery?: boolean;
  createdAt?: string;
  updatedAt?: string;
  buyerName?: string;
  buyerPhone?: string;
  farmerName?: string;
  driverName?: string;
  productName?: string;
  quantity?: number;
  unit?: string;
  pricePerUnit?: number;
  deliveryAddress?: AddressLike | string | null;
  deliveryJobId?: string | null;
  deliveryJob?: {
    id: string;
    status?: string;
    workerId?: string | null;
    assignedWorkerName?: string | null;
    workerPhone?: string | null;
    vehicleType?: string | null;
  } | null;
  deliveryOtp?: string | null;
  tradeType?: string | null;
  fulfillmentType?: string | null;
  items?: OrderItem[];
  orderItems?: OrderItem[];
  childOrders?: Order[];
  itemsCount?: number;
  trackingStatus?: string;
}

export interface TrackingCoordinate {
  latitude: number;
  longitude: number;
  address?: string | null;
  accuracy?: number | null;
  heading?: number | null;
  recordedAt?: string | null;
  freshnessStatus?: string | null;
}

export interface TrackingCourier {
  id?: string;
  name: string;
  phone?: string | null;
  vehicleType?: string | null;
  vehiclePlate?: string | null;
}

export interface StraightLineDistance {
  distanceMeters?: number;
  distanceKm: number;
  distanceUnit?: 'km';
  distanceType?: 'STRAIGHT_LINE';
  method?: string;
}

export type DistanceValue = number | StraightLineDistance | null;

export interface RouteLineStringGeometry {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface RouteSummary {
  available?: boolean;
  etaAvailable?: boolean;
  provider?: 'osrm' | 'openrouteservice' | 'none' | string;
  roadDistanceKm?: number | null;
  roadDistanceMeters?: number | null;
  distanceKm?: number | null;
  estimatedDurationMinutes?: number | null;
  estimatedDurationSeconds?: number | null;
  straightLineDistanceKm?: number | null;
  geometry?: RouteLineStringGeometry | null;
  isStraightLineFallbackGeometry?: boolean;
  unavailableReason?: string | null;
}

export interface DeliveryTrackingSnapshot {
  orderId?: string;
  orderNumber?: string;
  orderStatus?: string;
  deliveryId?: string | null;
  kind?: 'DELIVERY_JOB' | 'SHIPMENT';
  trackingNumber?: string;
  deliveryStatus?: string;
  trackingActive?: boolean;
  trackingStopped?: boolean;
  socketRoom?: string | null;
  courier?: TrackingCourier | null;
  pickupAddress?: string | null;
  destinationAddress?: string | null;
  pickup?: TrackingCoordinate | null;
  dropoff?: TrackingCoordinate | null;
  workerLocation?: TrackingCoordinate | null;
  distances?: {
    farmerToCustomer?: DistanceValue;
    workerToPickup?: DistanceValue;
    workerToCustomer?: DistanceValue;
  } | null;
  route?: RouteSummary | null;
  estimatedDeliveryTime?: string | null;
  events?: { id?: string; status?: string; notes?: string | null; occurredAt?: string }[];
}

export type FreshnessState = 'LIVE' | 'STALE' | 'OFFLINE' | 'UNAVAILABLE' | 'REVOKED' | string;

export interface LocationConfig {
  updateIntervalMs: number;
  minMovementMeters: number;
  maxAccuracyMeters: number;
  staleThresholdSeconds: number;
  defaultSearchRadiusKm: number;
  maxSearchRadiusKm: number;
  postgisEnabled?: boolean;
  cacheProvider?: string;
}

export interface LatestUserLocation {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  altitude?: number | null;
  heading?: number | null;
  speed?: number | null;
  capturedAt?: string | null;
  recordedAt?: string | null;
  isSharing?: boolean;
  freshnessStatus?: FreshnessState;
  ageSeconds?: number | null;
}

export interface RegisteredLocationsPayload {
  registered?: {
    farmer?: {
      farmName?: string | null;
      region?: string | null;
      woreda?: string | null;
      farmLatitude?: number | null;
      farmLongitude?: number | null;
    } | null;
    buyer?: {
      preferredDeliveryAddress?: string | null;
      preferredLatitude?: number | null;
      preferredLongitude?: number | null;
    } | null;
    buyerAddresses?: BuyerAddress[];
    worker?: {
      vehicleType?: string | null;
      availability?: string | null;
      locationConsentGranted?: boolean;
      currentLatitude?: number | null;
      currentLongitude?: number | null;
      lastLocationAt?: string | null;
    } | null;
  };
  latestLocation?: LatestUserLocation | null;
  config?: LocationConfig;
}

export interface PlaceSearchResult {
  id: string;
  label: string;
  region?: string | null;
  latitude: number;
  longitude: number;
  source?: string;
}

export interface PlaceSearchResponse {
  query: string;
  results: PlaceSearchResult[];
  providerAvailable?: boolean;
}

export interface ReverseGeocodeResponse {
  latitude: number;
  longitude: number;
  label: string;
  streetAddress: string | null;
  subcity: string | null;
  city: string | null;
  region: string | null;
  source?: string;
}

export interface NearbyFarmerGeoResult {
  farmerId: string;
  farmerProfileId?: string;
  fullName: string;
  farmName?: string | null;
  farmLocation?: string | null;
  farmLatitude: number;
  farmLongitude: number;
  isVerified?: boolean;
  ratingAverage?: number | null;
  activeProductCount?: number;
  straightLineDistanceKm: number;
  distanceUnit?: 'km';
  distanceType?: 'STRAIGHT_LINE';
}

export interface NearbyFarmersGeoResponse {
  center: { latitude: number; longitude: number };
  radiusKm: number;
  maxAllowedRadiusKm: number;
  farmers: NearbyFarmerGeoResult[];
}

export interface QueuedLocationFix {
  latitude: number;
  longitude: number;
  accuracy?: number;
  altitude?: number;
  heading?: number;
  speed?: number;
  recordedAt: string;
  deliveryJobId?: string;
  shipmentId?: string;
  source?: string;
}

export interface LiveSocketLocationEvent {
  workerId: string;
  deliveryJobId?: string;
  shipmentId?: string;
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  recordedAt: string;
  freshnessStatus?: FreshnessState;
}

export interface DeliveryHistoryPoint {
  id?: string;
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  recordedAt: string;
}

export interface DeliveryTrackingHistoryResponse {
  items: DeliveryHistoryPoint[];
  total: number;
  page: number;
  limit: number;
}

// ─── Onboarding & Account Self-Service ─────────────────────────────

export type OnboardingStatusValue =
  | 'PENDING_ROLE'
  | 'IN_PROGRESS'
  | 'PENDING_VERIFICATION'
  | 'COMPLETED'
  | 'REJECTED';

export interface OnboardingStatusResponse {
  userId?: string;
  role: Role;
  onboardingStatus: OnboardingStatusValue;
  isVerified: boolean;
  verificationStatus?: string | null;
  verificationNote?: string | null;
  hasDraft?: boolean;
  profile?: Record<string, unknown> | null;
}

export interface UploadedDocumentResult {
  documentUrl: string;
  secureUrl: string;
  publicId?: string;
  filename?: string;
  originalName?: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface SubmitFarmerApplicationInput {
  farmName: string;
  farmDescription?: string;
  region?: string;
  woreda?: string;
  kebele?: string;
  farmLatitude: number;
  farmLongitude: number;
  farmSizeHectares?: number;
  isOrganic?: boolean;
  categories?: string[];
  expectedProducts?: string;
  marketId?: string;
  identityType: 'KEBELE_ID' | 'PASSPORT' | 'NATIONAL_ID' | 'DRIVER_LICENSE';
  identityNumber: string;
  identityDocUrl?: string;
  faydaNumber?: string;
  faydaDocUrl?: string;
  landCertificateUrl?: string;
  consentedToTerms: boolean;
}

export type OnboardingVehicleType =
  | 'BICYCLE'
  | 'MOTORCYCLE'
  | 'THREE_WHEELER'
  | 'PICKUP_TRUCK'
  | 'TRUCK'
  | 'OTHER';

export interface SubmitWorkerApplicationInput {
  vehicleType: OnboardingVehicleType;
  vehiclePlate?: string;
  vehicleCapacityKg?: number;
  hasRefrigeration?: boolean;
  operatingCity?: string;
  operatingCities?: string[];
  deliveryZoneId?: string;
  identityType: 'KEBELE_ID' | 'PASSPORT' | 'NATIONAL_ID' | 'DRIVER_LICENSE';
  identityNumber: string;
  identityDocUrl?: string;
  faydaNumber?: string;
  faydaDocUrl?: string;
  driverLicenseNumber?: string;
  driverLicenseDocUrl?: string;
  locationConsent: boolean;
  consentedToTerms: boolean;
}

export interface UpdateProfileInput {
  fullName?: string;
  email?: string | null;
  phone?: string | null;
}

export interface ChangePasswordInput {
  currentPassword?: string;
  newPassword: string;
}

export interface GoogleAuthResponsePayload extends AuthTokensPayload {
  redirectUrl?: string;
  isNewUser?: boolean;
  requiresLinkVerification?: boolean;
  email?: string;
  googleSub?: string;
}

export interface ChapaInitResponse {
  checkoutUrl?: string;
  paymentUrl?: string;
  url?: string;
}

// ─── Messaging, Notifications & Support ───────────────────────────

export interface Conversation {
  id: string;
  buyerId?: string;
  farmerId?: string;
  partnerId?: string;
  partnerName?: string;
  partnerRole?: string;
  partnerPhone?: string | null;
  partnerAvatarUrl?: string | null;
  partnerFarmName?: string;
  participantName?: string;
  otherUserName?: string;
  name?: string;
  lastMessageText?: string | null;
  lastMessage?: string | null;
  lastMessageAt?: string;
  unreadCount?: number;
}

export interface ChatMessage {
  id: string;
  conversationId?: string;
  senderId?: string;
  content?: string;
  message?: string;
  text?: string;
  createdAt?: string;
  isRead?: boolean;
  readAt?: string | null;
  clientMessageId?: string;
  deliveryStatus?: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
}

export interface ConversationDetailResponse {
  conversation?: Conversation;
  messages?: ChatMessage[];
  pagination?: {
    hasMoreOlder?: boolean;
    nextBeforeCursor?: string | null;
    syncedAt?: string;
  };
}

export interface Notification {
  id: string;
  title?: string;
  message?: string;
  body?: string;
  readAt?: string | null;
  isRead?: boolean;
  status?: string;
  createdAt?: string;
  type?: string;
  actionPath?: string | null;
  metadata?: Record<string, any> | null;
}

export interface SupportTicketInput {
  subject: string;
  message: string;
  category?: string;
  orderId?: string;
}

// ─── Delivery Worker Domain ───────────────────────────────────────

export type DeliveryStatusFilter =
  | 'ALL'
  | 'ASSIGNED'
  | 'HEADING_TO_PICKUP'
  | 'PICKED_UP'
  | 'EN_ROUTE'
  | 'DELIVERED';

export interface DeliveryEventSummary {
  id: string;
  status: string;
  notes?: string | null;
  imageUrl?: string | null;
  occurredAt: string;
}

export interface DeliveryJob {
  id: string;
  orderId?: string;
  orderNumber?: string;
  tradeType?: string;
  status?: string;
  paymentMethod?: string;
  pickupAddress?: AddressLike | string | null;
  dropoffAddress?: AddressLike | string | null;
  deliveryAddress?: AddressLike | string | null;
  pickup?: AddressLike | string | null;
  dropoff?: AddressLike | string | null;
  pickupLatitude?: number | null;
  pickupLongitude?: number | null;
  dropoffLatitude?: number | null;
  dropoffLongitude?: number | null;
  customerName?: string;
  buyerName?: string;
  recipientName?: string;
  farmerName?: string;
  customerPhone?: string;
  buyerPhone?: string;
  recipientPhone?: string;
  product?: string;
  quantityKg?: number | null;
  items?: OrderItem[];
  orderItems?: OrderItem[];
  codAmount?: number;
  cashCollected?: number | null;
  totalAmount?: number;
  deliveryFee?: number;
  distanceKm?: number;
  estimatedDistanceKm?: number | null;
  proofOfDeliveryUrl?: string | null;
  events?: DeliveryEventSummary[];
  createdAt?: string;
  updatedAt?: string;
  acceptedAt?: string | null;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
  failedAt?: string | null;
}

export interface DeliveryOffer {
  offerId: string;
  jobId: string;
  orderId: string;
  status?: string;
  product?: string;
  productImage?: string | null;
  productSummary?: string;
  quantityKg?: number | null;
  buyerName?: string;
  farmerName?: string;
  distanceKm?: number | null;
  routeDistKm?: number | null;
  deliveryFee?: number;
  pickupAddress?: string;
  dropoffAddress?: string;
  pickupLatitude?: number;
  pickupLongitude?: number;
  dropoffLatitude?: number;
  dropoffLongitude?: number;
  expiresAt?: string;
  secondsLeft?: number;
  offeredAt?: string;
  requiredVehicleType?: string | null;
  requiredCapacityKg?: number | null;
  paymentMethod?: string;
  tradeType?: string;
}

export interface CorridorBatch {
  id?: string;
  name?: string;
  jobIds?: string[];
  stops?: number;
}

export interface WorkerProfile {
  vehicleType?: string | null;
  vehiclePlate?: string | null;
  vehicleCapacityKg?: number | null;
  usableCargoVolumeM3?: number | null;
  hasRefrigeration?: boolean;
  operatingCities?: string[];
  availability?: 'ONLINE' | 'OFFLINE' | 'BUSY' | string;
  verificationStatus?: string;
  verificationNote?: string | null;
  lastLatitude?: number | null;
  lastLongitude?: number | null;
  intercityEligible?: boolean;
  isLocationRecent?: boolean;
}

export interface WorkerRecentActivity {
  id: string;
  status?: string;
  occurredAt?: string;
  notes?: string | null;
  jobId?: string;
  product?: string;
  dropoffAddress?: string | null;
  deliveryFee?: number | null;
}

export interface WorkerRecentReview {
  id: string;
  rating?: number;
  comment?: string | null;
  reviewerName?: string | null;
  createdAt?: string;
}

export interface WorkerRatingSummary {
  averageRating?: number | null;
  totalReviews?: number;
  distribution?: Record<string, number>;
}

export interface WorkerProfileUpdateInput {
  availability?: 'ONLINE' | 'OFFLINE' | 'BUSY' | string;
  vehicleType?: string;
  vehiclePlate?: string;
  vehicleCapacityKg?: number;
  usableCargoVolumeM3?: number | null;
  hasRefrigeration?: boolean;
  operatingCities?: string[];
  latitude?: number;
  longitude?: number;
  consentGranted?: boolean;
}

export type WorkerIncidentReasonCode =
  | 'FARMER_UNAVAILABLE'
  | 'BUYER_UNAVAILABLE'
  | 'ADDRESS_INACCESSIBLE'
  | 'QUANTITY_MISMATCH'
  | 'DAMAGED_GOODS'
  | 'VEHICLE_BREAKDOWN'
  | 'BUYER_REFUSED'
  | 'OTHER';

export interface WorkerIncidentInput {
  reasonCode: WorkerIncidentReasonCode | string;
  description: string;
  evidenceUrl?: string;
  latitude?: number;
  longitude?: number;
  terminateJob?: boolean;
}

export interface WorkerDashboard {
  worker?: {
    id: string;
    fullName?: string;
    phone?: string | null;
    email?: string | null;
  };
  profile?: WorkerProfile;
  metrics?: {
    availableOrders?: number;
    todayDeliveries?: number;
    completedToday?: number;
    todayEarnings?: number;
    pendingCodBalance?: number;
    pendingCodCount?: number;
    activeIncidents?: number;
    activeIntercityShipments?: number;
    availableIntercityShipments?: number;
    rating?: number;
    averageRating?: number | null;
    ratingCount?: number;
    ratingDistribution?: Record<string, number>;
  };
  activeJob?: DeliveryJob | null;
  todayJobs?: DeliveryJob[];
  recentActivity?: WorkerRecentActivity[];
  ratingSummary?: WorkerRatingSummary;
  recentReviews?: WorkerRecentReview[];
}

export interface WorkerEarningsReport {
  period?: string;
  totalEarnings?: number;
  totalOrderValues?: number;
  deliveryCount?: number;
  pendingCodBalance?: number;
  pendingCodCount?: number;
}

export interface CashReconciliation {
  id: string;
  jobId?: string | null;
  amount?: number;
  total?: number;
  codCollected?: number;
  status?: string;
  notes?: string | null;
  period?: string;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  createdAt?: string;
}

export interface CashReconciliationsPayload {
  pendingTotal?: number;
  records?: CashReconciliation[];
  reconciliations?: CashReconciliation[];
}

export interface SubmitCashReconciliationInput {
  reconciliationIds: string[];
  paymentService: 'Telebirr' | 'CBE Birr' | 'Bank Deposit' | string;
  referenceNumber: string;
  notes?: string;
}

// ─── Farmer & Buyer Dashboards ────────────────────────────────────

export interface FarmerProfileInfo {
  id?: string;
  fullName?: string;
  email?: string | null;
  phone?: string | null;
  farmName?: string;
  farmDescription?: string | null;
  farmSizeHectares?: number | null;
  isOrganic?: boolean;
  verificationStatus?: string;
  verificationNote?: string | null;
  isVerified?: boolean;
  region?: string | null;
  woreda?: string | null;
}

export interface FarmerAnalyticsBucket {
  label: string;
  value: number;
}

export interface FarmerAnalytics {
  period?: 'week' | 'month' | 'year';
  totalRevenue?: number;
  previousRevenue?: number;
  growthPct?: number | null;
  series?: FarmerAnalyticsBucket[];
  bars?: FarmerAnalyticsBucket[];
  growth?: number;
  prevLabel?: string;
}

export interface FarmerEarningsTransaction {
  id?: string;
  type?: string;
  orderId?: string;
  date?: string;
  amount?: string;
  rawAmount?: number;
  status?: string;
  rawStatus?: string;
  externalTransferRef?: string | null;
  rejectionReason?: string | null;
}

export interface FarmerEarnings {
  availableBalance?: number;
  pendingSettlement?: number;
  lifetimeRevenue?: number;
  netRevenue?: number;
  refundDeductions?: number;
  pendingWithdrawals?: number;
  completedWithdrawals?: number;
  totalWithdrawn?: number;
  transactions?: FarmerEarningsTransaction[];
  withdrawals?: FarmerWithdrawalResult[];
  payoutDestination?: {
    type?: string;
    method?: string;
    account?: string;
    phone?: string;
  } | null;
}

export interface FarmerDashboard {
  farmer?: {
    id: string;
    fullName: string;
    email?: string | null;
    phone?: string | null;
  };
  profile?: FarmerProfileInfo;
  metrics?: {
    totalProducts?: number;
    activeProducts?: number;
    totalOrders?: number;
    pendingOrders?: number;
    totalRevenue?: number;
    rating?: number;
    averageRating?: number | null;
    reviewsCount?: number;
  };
}

export interface FarmerProductInput {
  name: string;
  description?: string;
  category?: string;
  categoryId?: string;
  pricePerUnit: number;
  unit: string;
  stockQuantity?: number;
  minOrderQty?: number;
  minBulkOrderQty?: number;
  qualityGrade?: string;
  intercityEligible?: boolean;
  handlingRequirement?: string;
  cargoVolumePerUnitM3?: number;
  status?: string;
  imageUrl?: string;
  imagePublicId?: string;
  removeImage?: boolean;
}

export interface FarmerProfileUpdateInput {
  fullName?: string;
  farmName?: string;
  farmDescription?: string;
  phone?: string;
  region?: string;
  woreda?: string;
  specialties?: string[];
  farmLatitude?: number;
  farmLongitude?: number;
}

export interface FarmerWithdrawalInput {
  amount: number;
  destination: string;
  payoutMethod?: string;
  accountNumber?: string;
}

export interface FarmerWithdrawalResult {
  id: string;
  reference: string;
  amount: number;
  destination: string;
  payoutMethod?: string;
  status: string;
  rawStatus?: string;
  externalTransferRef?: string | null;
  rejectionReason?: string | null;
  date: string;
  remainingBalance: number;
}

export interface FarmerSettings {
  smsOnNewOrder: boolean;
  courierArrivalNotice: boolean;
  marketIntelligenceUpdates: boolean;
  defaultPayout: {
    method: 'TELEBIRR' | 'CBE' | string;
    account: string;
  };
}

export interface FarmerLocalDelivery {
  id: string;
  orderId: string;
  orderNumber: string;
  product: string;
  quantity: string;
  courierName: string;
  courierPhone?: string | null;
  vehicle: string;
  origin: string;
  destination: string;
  pickupLatitude?: number | null;
  pickupLongitude?: number | null;
  dropoffLatitude?: number | null;
  dropoffLongitude?: number | null;
  status: string;
  eta: string;
  trackingActive?: boolean;
}

export interface Review {
  id: string;
  buyer?: string;
  product?: string;
  rating: number;
  date?: string;
  comment?: string | null;
  reply?: string | null;
  repliedAt?: string | null;
  createdAt?: string;
  reviewerName?: string;
  productName?: string;
}

export type ReportTargetType = 'FARMER' | 'DELIVERY_WORKER' | 'POST' | 'COMMENT';

export type ReportReasonCategory =
  | 'FRAUD_OR_SUSPICIOUS'
  | 'FAKE_PRODUCE'
  | 'DELIVERY_MISCONDUCT'
  | 'MISLEADING_INFO'
  | 'UNPROFESSIONAL_BEHAVIOR'
  | 'HARASSMENT_OR_ABUSE'
  | 'INAPPROPRIATE_CONTENT'
  | 'OTHER';

export type ActivityCategory =
  | 'LAND_PREPARATION'
  | 'PLANTING'
  | 'IRRIGATION'
  | 'FERTILIZING'
  | 'CROP_MANAGEMENT'
  | 'HARVESTING'
  | 'PRODUCT_PREPARATION'
  | 'PROGRESS'
  | 'GENERAL';

export interface IntercityShipmentPickup {
  id: string;
  shipmentId?: string;
  orderId?: string;
  pickupSequence: number;
  pickupAddress: string;
  collectedQuantityKg?: number;
  packageCount?: number;
  cargoCondition?: string;
  photoEvidenceUrl?: string | null;
  notes?: string | null;
  driverConfirmed?: boolean;
  farmerConfirmed?: boolean;
  farmerConfirmedAt?: string | null;
  scheduledTime?: string | null;
  status?: string;
  shipment?: {
    id?: string;
    trackingNumber?: string;
    originCityName?: string;
    destinationCityName?: string;
    scheduledPickupDate?: string | null;
    requiredCategory?: string;
    worker?: {
      fullName?: string;
      phone?: string | null;
      deliveryProfile?: {
        vehiclePlate?: string;
        vehicleType?: string;
        hasRefrigeration?: boolean;
      } | null;
    } | null;
  };
}

export interface IntercityShipment {
  id: string;
  trackingNumber: string;
  status: string;
  originCityName?: string;
  destinationCityName?: string;
  requiredCategory?: string;
  totalCargoWeightKg?: number;
  totalCargoVolumeM3?: number;
  totalTransportCost?: number;
  requiresColdChain?: boolean;
  isCompatibleWithVehicle?: boolean;
  vehicleCompatibilityHint?: string | null;
  scheduledPickupDate?: string | null;
  estimatedArrivalDate?: string | null;
  pickups?: IntercityShipmentPickup[];
  events?: { id?: string; status: string; title?: string; description?: string | null; occurredAt: string }[];
  incidents?: {
    id: string;
    type?: string;
    severity?: string;
    title?: string;
    description?: string | null;
    estimatedDelayHours?: number | null;
    status?: string;
    createdAt?: string;
  }[];
}

export interface WorkerFreightEarnings {
  summary?: {
    totalEarned?: number;
    pendingSettlement?: number;
    eligibleForPayout?: number;
    heldDisputed?: number;
  };
  settlements?: {
    id: string;
    transportAmount?: number;
    netCarrierPayout?: number;
    status: string;
    shipment?: {
      trackingNumber?: string;
      originCityName?: string;
      destinationCityName?: string;
    };
  }[];
}

export interface BuyerDashboard {
  metrics?: {
    totalOrders?: number;
    totalOrdersChange?: string | null;
    ongoingDeliveries?: number;
    ongoingStatus?: string | null;
    savedFarmers?: number;
    savedFarmersStatus?: string | null;
    totalSpent?: string;
    totalSpentNumeric?: number;
    totalSpentChange?: string | null;
  };
  nearbyFarmers?: FarmerSummary[];
  popularCategories?: CategoryItem[];
  recentOrders?: Order[];
  unreadNotificationsCount?: number;
  buyerProfile?: {
    fullName?: string;
    role?: string;
    avatarUrl?: string | null;
    greeting?: string;
    subtitle?: string;
  };
}
