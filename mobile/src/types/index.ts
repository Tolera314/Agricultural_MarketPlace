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
  rating?: number | null;
  averageRating?: number | null;
  reviewsCount?: number | null;
  productsSummary?: string;
  priceRangeDisplay?: string;
  bio?: string | null;
  description?: string | null;
  isSaved?: boolean;
  isVerified?: boolean;
  avatarUrl?: string | null;
  verificationStatus?: string;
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
  status: string;
  totalAmount?: number;
  subtotal?: number;
  totalPrice?: number;
  productSubtotal?: number;
  deliveryFee?: number;
  platformCommission?: number;
  paymentStatus?: string;
  paymentMethod?: string;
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
  items?: OrderItem[];
  orderItems?: OrderItem[];
  itemsCount?: number;
  trackingStatus?: string;
}

export interface TrackingCoordinate {
  latitude: number;
  longitude: number;
  address?: string | null;
  accuracy?: number | null;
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

export interface DeliveryTrackingSnapshot {
  orderId: string;
  orderNumber?: string;
  orderStatus: string;
  deliveryId?: string | null;
  deliveryStatus?: string;
  trackingActive?: boolean;
  trackingStopped?: boolean;
  courier?: TrackingCourier | null;
  pickupAddress?: string | null;
  destinationAddress?: string | null;
  pickup?: TrackingCoordinate | null;
  dropoff?: TrackingCoordinate | null;
  workerLocation?: TrackingCoordinate | null;
  distances?: {
    farmerToCustomer?: number | null;
    workerToPickup?: number | null;
    workerToCustomer?: number | null;
  } | null;
  route?: {
    distanceKm?: number | null;
    estimatedDurationMinutes?: number | null;
    etaAvailable?: boolean;
  } | null;
  estimatedDeliveryTime?: string | null;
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
  senderId?: string;
  content?: string;
  message?: string;
  text?: string;
  createdAt?: string;
  isRead?: boolean;
}

export interface ConversationDetailResponse {
  conversation?: Conversation;
  messages?: ChatMessage[];
}

export interface Notification {
  id: string;
  title?: string;
  message?: string;
  body?: string;
  readAt?: string | null;
  isRead?: boolean;
  createdAt?: string;
  type?: string;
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

export interface DeliveryJob {
  id: string;
  orderId?: string;
  orderNumber?: string;
  status?: string;
  pickupAddress?: AddressLike | string | null;
  dropoffAddress?: AddressLike | string | null;
  deliveryAddress?: AddressLike | string | null;
  pickup?: AddressLike | string | null;
  dropoff?: AddressLike | string | null;
  customerName?: string;
  buyerName?: string;
  recipientName?: string;
  customerPhone?: string;
  buyerPhone?: string;
  recipientPhone?: string;
  product?: string;
  items?: OrderItem[];
  orderItems?: OrderItem[];
  codAmount?: number;
  totalAmount?: number;
  deliveryFee?: number;
  distanceKm?: number;
  estimatedDistanceKm?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface DeliveryOffer {
  offerId: string;
  jobId: string;
  orderId: string;
  status?: string;
  product?: string;
  buyerName?: string;
  farmerName?: string;
  distanceKm?: number | null;
  routeDistKm?: number | null;
  deliveryFee?: number;
  pickupAddress?: string;
  dropoffAddress?: string;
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
}

export interface WorkerProfileUpdateInput {
  availability?: 'ONLINE' | 'OFFLINE' | 'BUSY' | string;
  vehicleType?: string;
  vehiclePlate?: string;
  vehicleCapacityKg?: number;
}

export interface WorkerDashboard {
  profile?: WorkerProfile;
  metrics?: {
    availableOrders?: number;
    todayDeliveries?: number;
    completedToday?: number;
    todayEarnings?: number;
    pendingCodBalance?: number;
    pendingCodCount?: number;
    activeIncidents?: number;
  };
  activeJob?: DeliveryJob | null;
  todayJobs?: DeliveryJob[];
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
  amount?: number;
  total?: number;
  codCollected?: number;
  status?: string;
  period?: string;
  createdAt?: string;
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
  status?: string;
  imageUrl?: string;
  imagePublicId?: string;
}

export interface FarmerProfileUpdateInput {
  farmName?: string;
  farmDescription?: string;
  phone?: string;
  region?: string;
  woreda?: string;
}

export interface Review {
  id: string;
  rating: number;
  comment?: string | null;
  reply?: string | null;
  createdAt?: string;
  reviewerName?: string;
  productName?: string;
}

export interface BuyerDashboard {
  metrics?: {
    totalOrders?: number;
    ongoingDeliveries?: number;
    savedFarmers?: number;
    totalSpent?: string;
    totalSpentNumeric?: number;
  };
  nearbyFarmers?: FarmerSummary[];
  recentOrders?: Order[];
  unreadNotificationsCount?: number;
}
