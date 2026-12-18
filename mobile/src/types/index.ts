export type Role = 'FARMER' | 'BUYER' | 'DELIVERY_WORKER' | 'ADMIN' | 'SUPERADMIN' | string;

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

export interface ApiError {
  message: string;
  field?: string;
  code?: string;
  status?: number;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  count?: number;
  meta?: any;
  error?: { message?: string; field?: string; code?: string };
  message?: string;
}

// ─── Shared domain shapes (defensive — backend may add fields) ───

export interface ProductImage {
  url: string;
  isPrimary?: boolean;
}

export interface ProductListing {
  id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  pricePerUnit: number;
  unit?: string | null;
  stockQuantity?: number | null;
  availableQuantity?: number | null;
  status?: string;
  images?: ProductImage[] | string[];
  farmerId?: string;
  farmerName?: string;
  farmName?: string;
  locationName?: string;
  distanceKm?: number;
  distanceDisplay?: string;
  rating?: number;
  isFavorite?: boolean;
  isSaved?: boolean;
  intercityEligible?: boolean;
  pickupLatitude?: number;
  pickupLongitude?: number;
  createdAt?: string;
  [key: string]: any;
}

export interface FarmerSummary {
  id: string;
  userId?: string;
  name: string;
  farmName?: string;
  locationName?: string;
  distanceKm?: number;
  distanceDisplay?: string;
  rating?: number;
  reviewsCount?: number;
  productsSummary?: string;
  priceRangeDisplay?: string;
  isSaved?: boolean;
  avatarUrl?: string | null;
  verificationStatus?: string;
  [key: string]: any;
}

export interface OrderItem {
  id?: string;
  productName?: string;
  name?: string;
  quantity?: number;
  unitPrice?: number;
  pricePerUnit?: number;
  totalPrice?: number;
  unit?: string;
  [key: string]: any;
}

export interface Order {
  id: string;
  orderNumber?: string;
  status: string;
  totalAmount?: number;
  subtotal?: number;
  deliveryFee?: number;
  platformFee?: number;
  paymentStatus?: string;
  paymentMethod?: string;
  createdAt?: string;
  updatedAt?: string;
  buyerName?: string;
  buyerPhone?: string;
  deliveryAddress?: any;
  items?: OrderItem[];
  itemsCount?: number;
  driverName?: string;
  trackingStatus?: string;
  [key: string]: any;
}

export interface Review {
  id: string;
  rating: number;
  comment?: string | null;
  reply?: string | null;
  createdAt?: string;
  reviewerName?: string;
  productName?: string;
  [key: string]: any;
}

export interface Conversation {
  id: string;
  participantName?: string;
  otherUserName?: string;
  name?: string;
  lastMessage?: string;
  lastMessageAt?: string;
  unreadCount?: number;
  [key: string]: any;
}

export interface ChatMessage {
  id: string;
  senderId?: string;
  content?: string;
  message?: string;
  text?: string;
  createdAt?: string;
  isRead?: boolean;
  [key: string]: any;
}

export interface Notification {
  id: string;
  title?: string;
  message?: string;
  body?: string;
  readAt?: string | null;
  createdAt?: string;
  type?: string;
  [key: string]: any;
}

export interface DeliveryJob {
  id: string;
  orderId?: string;
  status?: string;
  pickupAddress?: any;
  dropoffAddress?: any;
  deliveryAddress?: any;
  customerName?: string;
  recipientName?: string;
  customerPhone?: string;
  items?: any[];
  codAmount?: number;
  totalAmount?: number;
  distanceKm?: number;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: any;
}

export interface WorkerDashboard {
  activeDelivery?: DeliveryJob | null;
  availableOffers?: any[];
  pendingCount?: number;
  activeCount?: number;
  completedCount?: number;
  todayEarnings?: number;
  totalEarnings?: number;
  recentDeliveries?: DeliveryJob[];
  [key: string]: any;
}

export interface FarmerDashboard {
  stats?: {
    totalProducts?: number;
    activeProducts?: number;
    pendingOrders?: number;
    completedOrders?: number;
    totalSales?: number;
    [key: string]: any;
  };
  recentOrders?: Order[];
  recentProducts?: ProductListing[];
  profile?: any;
  [key: string]: any;
}

export interface BuyerDashboard {
  stats?: any;
  nearbyFarmers?: FarmerSummary[];
  recentOrders?: Order[];
  notifications?: Notification[];
  [key: string]: any;
}
