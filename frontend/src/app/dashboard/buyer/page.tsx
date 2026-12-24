'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter, useParams, usePathname, useSearchParams } from 'next/navigation';
import {
  LayoutDashboard,
  Search,
  Package,
  Store,
  Heart,
  MapPin,
  MessageSquare,
  User,
  Settings,
  HelpCircle,
  Bell,
  ChevronDown,
  ShoppingBag,
  Star,
  Clock,
  Truck,
  CheckCircle2,
  AlertCircle,
  Plus,
  Minus,
  Trash2,
  X,
  ArrowRight,
  TrendingUp,
  ShieldCheck,
  Send,
  Phone,
  RefreshCw,
  LogOut,
  SlidersHorizontal,
  Compass,
  Check,
  Building,
  ChevronRight,
  Menu,
  Loader2,
  Crosshair,
  Scale,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { LanguageSelector } from '@/components/layout/LanguageSelector';
import { buyerApi } from '@/lib/buyerApi';
import { logisticsApi } from '@/lib/logisticsApi';
import { paymentApi } from '@/lib/paymentApi';
import { locationApi, type NearbyFarmerItem } from '@/lib/locationApi';
import { useNotificationSocket } from '@/hooks/useNotificationSocket';
import { ratingApi, type OrderRatingEligibilityResponse } from '@/lib/ratingApi';
import { VerifiedFarmerCard } from '@/components/marketplace/VerifiedFarmerCard';
import { ProductShowcaseCard } from '@/components/marketplace/ProductShowcaseCard';
import { formatDistanceRangeKm } from '@/lib/distance';
import { RatingSubmissionForm, type RatingModalTarget } from '@/components/ratings/RatingSubmissionForm';
import { ReportDialog, type ReportTargetPayload } from '@/components/moderation/ReportDialog';
import { useAutoLocation } from '@/hooks/useAutoLocation';
import { useGeolocation } from '@/hooks/useGeolocation';
import { LocationPermission } from '@/components/map/LocationPermission';
import {
  authFetch,
  getCachedUserProfile,
  updateUserProfile,
  updateUserPreferences,
  changeUserPassword,
  uploadUserAvatar,
  deleteUserAvatar,
} from '@/lib/auth';
import { API_BASE_URL } from '@/lib/apiConfig';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useLanguage } from '@/context/LanguageContext';
import { t } from '@/lib/i18n';
import { BuyerBottomNav } from '@/components/layout/MobileBottomNav';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { DashboardScreenSkeleton } from '@/components/ui/Skeleton';

const BuyerChatView = dynamic(
  () => import('@/components/chat/BuyerChatView').then((mod) => mod.BuyerChatView),
  {
    ssr: false,
    loading: () => <div className="h-64 rounded-2xl bg-white dark:bg-[#0D221A] animate-pulse" />,
  }
);
const BuyerNearbyMapCard = dynamic(() => import('@/components/buyer/BuyerNearbyMapCard'), {
  ssr: false,
  loading: () => <div className="h-56 rounded-2xl bg-[#EBF2EE] dark:bg-[#11241B] animate-pulse" />,
});
const BuyerOrdersTab = dynamic(() => import('@/components/buyer/BuyerOrdersTab'), {
  ssr: false,
  loading: () => <DashboardScreenSkeleton />,
});
const BuyerCommunityLocationsTabs = dynamic(
  () => import('@/components/buyer/BuyerCommunityLocationsTabs'),
  {
    ssr: false,
    loading: () => <DashboardScreenSkeleton />,
  }
);
const BuyerProfileSettingsTab = dynamic(
  () => import('@/components/buyer/BuyerProfileSettingsTab'),
  {
    ssr: false,
    loading: () => <DashboardScreenSkeleton />,
  }
);
const BuyerDeliveryTrackingModal = dynamic(
  () => import('@/components/buyer/BuyerDeliveryTrackingModal'),
  { ssr: false }
);
const BuyerAddAddressModal = dynamic(
  () => import('@/components/buyer/BuyerAddAddressModal'),
  { ssr: false }
);

const BUYER_NAV_ITEMS = [
  { id: 'dashboard', label: 'Overview', href: '/dashboard/buyer', icon: LayoutDashboard },
  { id: 'products', label: 'Browse Products', href: '/dashboard/buyer/products', icon: Search },
  { id: 'orders', label: 'My Orders', href: '/dashboard/buyer/orders', icon: Package },
  { id: 'farmers', label: 'Saved Farmers', href: '/dashboard/buyer/farmers', icon: Store },
  { id: 'favorites', label: 'Favorites', href: '/dashboard/buyer/favorites', icon: Heart },
  { id: 'addresses', label: 'Delivery Addresses', href: '/dashboard/buyer/addresses', icon: MapPin },
  { id: 'messages', label: 'Messages', href: '/dashboard/buyer/messages', icon: MessageSquare },
  { id: 'profile', label: 'Profile', href: '/dashboard/buyer/profile', icon: User },
  { id: 'settings', label: 'Settings', href: '/dashboard/buyer/settings', icon: Settings },
] as const;

// ─── Interfaces ───────────────────────────────────────────────

interface CartItem {
  listingId: string;
  name: string;
  pricePerUnit: number;
  unit: string;
  quantity: number;
  farmerName: string;
  imageUrl: string;
}

interface Address {
  id: string;
  label: string;
  streetAddress: string;
  city: string;
  subcity?: string;
  latitude: number;
  longitude: number;
  isDefault: boolean;
  deliveryNotes?: string;
}

interface BuyerCategory {
  id: string;
  name: string;
  image: string;
  count: string;
}

export type BuyerTab =
  | 'dashboard'
  | 'products'
  | 'orders'
  | 'farmers'
  | 'favorites'
  | 'addresses'
  | 'messages'
  | 'profile'
  | 'settings';

function BuyerDashboardContent(props: any) {
  const initialTab = props?.initialTab as BuyerTab | undefined;
  const router = useRouter();
  const searchParams = useSearchParams();
  const buyNowParam = searchParams.get('buyNow');
  const checkoutParam = searchParams.get('checkout');
  const tabParam = searchParams.get('tab');
  const farmerIdParam = searchParams.get('farmerId');
  const params = useParams();
  const pathname = usePathname();

  const [chatFarmerId, setChatFarmerId] = useState<string | null>(farmerIdParam || null);

  const currentTab: BuyerTab = useMemo(() => {
    if (initialTab) return initialTab;
    const urlTab = params?.tab as string;
    const validTabs: BuyerTab[] = [
      'dashboard',
      'products',
      'orders',
      'farmers',
      'favorites',
      'addresses',
      'messages',
      'profile',
      'settings',
    ];
    if (urlTab && validTabs.includes(urlTab as BuyerTab)) {
      return urlTab as BuyerTab;
    }
    const matched = validTabs.find(
      (t) => t !== 'dashboard' && pathname?.includes(`/dashboard/buyer/${t}`)
    );
    if (matched) return matched;
    return 'dashboard';
  }, [initialTab, params, pathname]);

  const [activeTab, setActiveTab] = useState<BuyerTab>(currentTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    const validTabs: BuyerTab[] = [
      'dashboard',
      'products',
      'orders',
      'farmers',
      'favorites',
      'addresses',
      'messages',
      'profile',
      'settings',
    ];
    if (tabParam === 'messages' || farmerIdParam) {
      setActiveTab('messages');
      if (farmerIdParam) setChatFarmerId(farmerIdParam);
    } else if (tabParam && validTabs.includes(tabParam as BuyerTab)) {
      setActiveTab(tabParam as BuyerTab);
    } else {
      setActiveTab(currentTab);
    }
  }, [currentTab, tabParam, farmerIdParam]);

  const handleStartChatWithFarmer = (farmerId: string) => {
    setChatFarmerId(farmerId);
    setActiveTab('messages');
  };

  const navigateToTab = (tab: BuyerTab) => {
    setActiveTab(tab);
    router.push(tab === 'dashboard' ? '/dashboard/buyer' : `/dashboard/buyer/${tab}`);
  };

  // Core Data States
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [nearbyFarmers, setNearbyFarmers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [savedFarmers, setSavedFarmers] = useState<any[]>([]);
  const [favorites, setFavorites] = useState<any[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'distance' | 'price_asc' | 'price_desc' | 'rating'>('distance');

  // Shared Cart & Checkout State (synchronized with Guest localStorage & PostgreSQL BuyerCartItem)
  const sharedCartCtx = useCart();
  const cart: CartItem[] = useMemo(
    () =>
      sharedCartCtx.cart.map((entry) => ({
        listingId: entry.product.id,
        name: entry.product.name,
        pricePerUnit: entry.product.price,
        unit: entry.product.unit || 'kg',
        quantity: entry.quantity,
        farmerName: entry.product.farmerName || entry.product.farmName || 'Local Farmer',
        imageUrl: entry.product.image || '/images/prod_tomatoes.jpg',
      })),
    [sharedCartCtx.cart]
  );
  const [categories, setCategories] = useState<BuyerCategory[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<'cart' | 'checkout' | 'confirmed'>('cart');
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'CHAPA' | 'CASH_ON_DELIVERY'>('CHAPA');
  const [checkoutNotes, setCheckoutNotes] = useState<string>('');
  const [confirmedOrderRef, setConfirmedOrderRef] = useState<string>('');
  const [pendingPaymentOrderId, setPendingPaymentOrderId] = useState<string | null>(null);
  const [chapaInitError, setChapaInitError] = useState<string | null>(null);
  const [isRetryingPayment, setIsRetryingPayment] = useState(false);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [checkoutPreview, setCheckoutPreview] = useState<any | null>(null);
  const [checkoutPreviewError, setCheckoutPreviewError] = useState<string | null>(null);
  const [loadingCheckoutPreview, setLoadingCheckoutPreview] = useState(false);
  const [uploadingVerifyPhoto, setUploadingVerifyPhoto] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [isIncidentOpen, setIsIncidentOpen] = useState(false);
  const [incidentForm, setIncidentForm] = useState({ incidentType: 'DAMAGE', description: '' });
  const [isSubmittingIncident, setIsSubmittingIncident] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [profileForm, setProfileForm] = useState({ fullName: '', phone: '', email: '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [savingPassword, setSavingPassword] = useState(false);
  const { language: buyerLanguage, isSavingLanguage } = useLanguage();
  const [smsUpdates, setSmsUpdates] = useState<boolean>(true);

  // Modals & Drawers
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [trackingOrder, setTrackingOrder] = useState<any | null>(null);
  const [verifyDeliveryModal, setVerifyDeliveryModal] = useState<{
    orderId: string;
    shipmentOrderId: string;
    orderNumber: string;
    expectedWeightKg: number;
    otpCode: string;
  } | null>(null);
  const [verifyForm, setVerifyForm] = useState({
    receivedQuantityKg: 0,
    cargoCondition: 'SATISFACTORY',
    buyerNotes: '',
    photoEvidenceUrl: '',
    raiseDispute: false,
  });
  const [isSubmittingVerification, setIsSubmittingVerification] = useState(false);
  const [cancelOrderTarget, setCancelOrderTarget] = useState<{ id: string; orderNumber?: string } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancellingOrder, setIsCancellingOrder] = useState(false);
  const [copiedOtp, setCopiedOtp] = useState(false);
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [addressForm, setAddressForm] = useState({
    label: 'Home',
    streetAddress: '',
    city: 'Addis Ababa',
    subcity: 'Bole',
    latitude: 9.0125,
    longitude: 38.7636,
    isDefault: false,
    deliveryNotes: '',
  });

  // Automated GPS Real Data Tracking for Delivery Address
  const [isDetectingAddressGps, setIsDetectingAddressGps] = useState(false);
  const [addressGpsStatus, setAddressGpsStatus] = useState<string | null>(null);

  // PostGIS Radius Search & Discovery Map for Buyer Overview
  const buyerGeo = useGeolocation();
  const buyerAutoGeo = useAutoLocation();
  const [searchRadiusKm, setSearchRadiusKm] = useState<number>(10);
  const [postgisFarmers, setPostgisFarmers] = useState<NearbyFarmerItem[] | null>(null);
  const [loadingNearbyMap, setLoadingNearbyMap] = useState(false);

  // Order Rating & Safety Reporting Modals
  const [feedbackOrderId, setFeedbackOrderId] = useState<string | null>(null);
  const [feedbackEligibility, setFeedbackEligibility] = useState<OrderRatingEligibilityResponse | null>(null);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [ratingTarget, setRatingTarget] = useState<RatingModalTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTargetPayload | null>(null);

  const openOrderFeedbackModal = useCallback(async (orderId: string) => {
    setFeedbackOrderId(orderId);
    setFeedbackLoading(true);
    try {
      const data = await ratingApi.getOrderEligibility(orderId);
      setFeedbackEligibility(data);
    } catch {
      setFeedbackEligibility(null);
    } finally {
      setFeedbackLoading(false);
    }
  }, []);

  const runNearbyFarmerRadiusSearch = useCallback(
    async (coords: { latitude: number; longitude: number }, radius: number) => {
      setLoadingNearbyMap(true);
      try {
        await locationApi
          .updateLiveLocation({
            latitude: coords.latitude,
            longitude: coords.longitude,
            source: 'BROWSER_GPS',
          })
          .catch(() => undefined);

        const res = await locationApi.getNearbyFarmers({
          lat: coords.latitude,
          lng: coords.longitude,
          radiusKm: radius,
          limit: 20,
        });
        setPostgisFarmers(res.farmers || []);
      } catch {
        setPostgisFarmers(null);
      } finally {
        setLoadingNearbyMap(false);
      }
    },
    []
  );

  const handleDetectAddressLocation = async () => {
    setIsDetectingAddressGps(true);
    setAddressGpsStatus('Contacting GPS satellites for real delivery coordinates...');
    try {
      const coords = await buyerGeo.requestLocation({ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
      const lat = coords.latitude;
      const lon = coords.longitude;
      setAddressForm((prev) => ({
        ...prev,
        latitude: lat,
        longitude: lon,
      }));
      setAddressGpsStatus(`Real GPS Captured: ${lat.toFixed(4)}° N, ${lon.toFixed(4)}° E (±${coords.accuracy}m accuracy)`);

      // Smart reverse geocoding via backend proxy to fill address fields without raw client Nominatim dependencies
      try {
        const rev = await locationApi.reverseGeocode(lat, lon);
        if (rev) {
          setAddressForm((prev) => ({
            ...prev,
            city: rev.city || prev.city,
            subcity: rev.subcity || prev.subcity,
            streetAddress: rev.streetAddress
              ? `${rev.streetAddress}${rev.subcity ? `, ${rev.subcity}` : ''}`
              : prev.streetAddress || rev.label || prev.streetAddress,
          }));
        }
      } catch {
        // Ignore reverse geocode failures
      }
    } catch (err: any) {
      setAddressGpsStatus(err?.userFriendlyMessage || 'Location permission denied or timed out.');
    } finally {
      setIsDetectingAddressGps(false);
    }
  };

  // Support Form State
  const [supportForm, setSupportForm] = useState({
    subject: '',
    category: 'ORDER_ISSUE',
    orderId: '',
    message: '',
  });

  // Loading & Feedback States
  const [isLoading, setIsLoading] = useState(true);
  const [feedbackMessage, setFeedbackMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // User Profile
  const { user, setUser: setAuthUser } = useAuth();
  const cachedUser = getCachedUserProfile();
  const [userProfile, setUserProfile] = useState<{ fullName: string; phone: string; role: string }>(() => ({
    fullName: user?.fullName || cachedUser?.fullName || 'Customer',
    phone: user?.phone || cachedUser?.phone || '',
    role: 'Buyer',
  }));

  useEffect(() => {
    if (user) {
      setUserProfile((prev) => ({
        ...prev,
        fullName: user.fullName || prev.fullName,
        phone: user.phone || prev.phone,
      }));
      setProfileForm({
        fullName: user.fullName || '',
        phone: user.phone || '',
        email: user.email || '',
      });
      if (typeof user.orderSmsUpdates === 'boolean') {
        setSmsUpdates(user.orderSmsUpdates);
      }
    }
  }, [user]);

  const showNotification = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedbackMessage({ text, type });
    setTimeout(() => setFeedbackMessage(null), 4000);
  };

  // ─── Initial Data Loading ───────────────────────────────────
  const fetchAllData = useCallback(async () => {
    setIsLoading(true);
    try {
      // 1. Dashboard Overview & Full Order History
      const lat = buyerAutoGeo.coords?.latitude ?? buyerGeo.coordinates?.latitude;
      const lng = buyerAutoGeo.coords?.longitude ?? buyerGeo.coordinates?.longitude;
      const [dashRes, ordersRes] = await Promise.all([
        buyerApi.getDashboard(lat, lng).catch(() => null),
        buyerApi.getOrders().catch(() => null),
      ]);
      if (dashRes?.data) {
        setDashboardData(dashRes.data);
        if (dashRes.data.nearbyFarmers) setNearbyFarmers(dashRes.data.nearbyFarmers);
        if (!ordersRes?.data && dashRes.data.recentOrders) setOrders(dashRes.data.recentOrders);
      }
      if (ordersRes?.data) {
        setOrders(ordersRes.data);
      }

      // 2. Products with nearest-first default & real category catalog
      const [prodRes, catRes] = await Promise.all([
        buyerApi.searchProducts({ sortBy: 'distance', lat, lng }).catch(() => null),
        buyerApi.getCategories().catch(() => null),
      ]);
      if (prodRes?.data) setProducts(prodRes.data);
      if (catRes?.data && Array.isArray(catRes.data)) {
        setCategories(catRes.data.filter((c: any) => c.id !== 'all'));
      }

      // 3. Addresses
      const addrRes = await buyerApi.getAddresses().catch(() => null);
      if (addrRes?.data) {
        setAddresses(addrRes.data);
        const def = addrRes.data.find((a: Address) => a.isDefault);
        if (def) setSelectedAddressId(def.id);
        else if (addrRes.data.length > 0) setSelectedAddressId(addrRes.data[0].id);
      }

      // 4. Saved Farmers & Favorites
      const savedRes = await buyerApi.getSavedFarmers().catch(() => null);
      if (savedRes?.data) setSavedFarmers(savedRes.data);

      const favRes = await buyerApi.getFavorites().catch(() => null);
      if (favRes?.data) setFavorites(favRes.data);

      // 5. Notifications
      const notifRes = await buyerApi.getNotifications().catch(() => null);
      if (notifRes?.data) setNotifications(notifRes.data);

      // 6. Check Local Storage User
      try {
        const rawUser = JSON.stringify(getCachedUserProfile());
        if (rawUser) {
          const u = JSON.parse(rawUser);
          if (u) {
            setUserProfile((prev) => ({
              ...prev,
              fullName: u?.fullName || prev.fullName,
              phone: u?.phone || prev.phone,
            }));
          }
        }
      } catch {
        // ignore
      }
    } catch (err: any) {
      console.error('Error fetching dashboard data:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  useNotificationSocket((incoming: any) => {
    setNotifications((prev) => (prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev]));
    setDashboardData((prev: any) =>
      prev
        ? {
            ...prev,
            unreadNotificationsCount: Number(prev.unreadNotificationsCount || 0) + 1,
          }
        : prev
    );
  });

  useEffect(() => {
    const activeCoords = buyerAutoGeo.coords ?? buyerGeo.coordinates;
    if (activeCoords) {
      void runNearbyFarmerRadiusSearch(activeCoords, searchRadiusKm);
    }
  }, [buyerAutoGeo.coords, buyerGeo.coordinates, runNearbyFarmerRadiusSearch, searchRadiusKm]);

  // Handle return redirect from Chapa Gateway payment (never trust redirect param alone; always verify via backend)
  useEffect(() => {
    const txRef = searchParams.get('tx_ref');
    const paymentParam = searchParams.get('payment');
    if (txRef) {
      paymentApi
        .verifyChapaPayment(txRef)
        .then(() => {
          showNotification('Payment verified with Chapa! Your order is confirmed.');
        })
        .catch((err: any) => {
          showNotification(
            err?.message || 'Payment verification is pending or failed. Please check My Orders.',
            'error'
          );
        })
        .finally(() => {
          fetchAllData();
          setActiveTab('orders');
          router.replace('/dashboard/buyer/orders');
        });
    } else if (paymentParam) {
      fetchAllData();
      setActiveTab('orders');
      router.replace('/dashboard/buyer/orders');
    }
  }, [searchParams, fetchAllData, router]);

  // Refetch products when category, search, or sortBy change
  useEffect(() => {
    const fetchFiltered = async () => {
      try {
        const activeCoords = buyerAutoGeo.coords ?? buyerGeo.coordinates;
        const res = await buyerApi.searchProducts({
          search: searchQuery,
          category: selectedCategory === 'all' ? undefined : selectedCategory,
          lat: activeCoords?.latitude,
          lng: activeCoords?.longitude,
          sortBy,
        });
        if (Array.isArray(res?.data)) {
          setProducts(res.data);
        }
      } catch (err) {
        console.warn('Unable to reach products service:', err);
      }
    };
    fetchFiltered();
  }, [searchQuery, selectedCategory, sortBy, buyerAutoGeo.coords, buyerGeo.coordinates]);

  // ─── Cart Management ─────────────────────────────────────────
  const addToCart = (product: any, quantity = 1) => {
    const mappedProduct = {
      id: product.id || product.listingId,
      name: product.name || 'Produce Item',
      category: 'vegetables' as const,
      farmerId: product.farmerId || '',
      farmerName: product.farmerName || 'Local Farmer',
      farmName: product.farmName || product.farmerName || 'Family Farm',
      farmerLocation: product.originCity || product.distanceDisplay || 'Ethiopia',
      price: Number(product.pricePerUnit ?? product.price ?? 0),
      unit: product.unit || 'kg',
      availableQty: Number(product.availableStock ?? product.stockQuantity ?? 1),
      minimumOrder: Number(product.minOrderQty || 1),
      harvestDate: 'Fresh Harvest',
      cultivationMethod: 'Heirloom / Natural' as const,
      originCity: product.originCity || 'Ethiopia',
      isIntercityEligible: Boolean(product.intercityEligible),
      image: product.imageUrl || product.images?.[0]?.url || '/images/prod_tomatoes.jpg',
      description: product.description || '',
      storageNotes: 'Keep in ventilated produce crate.',
    };
    sharedCartCtx.addToCart(mappedProduct, quantity);
    showNotification(`Added ${mappedProduct.name} to cart.`);
  };

  const updateCartQty = (listingId: string, quantity: number) => {
    sharedCartCtx.updateQuantity(listingId, quantity);
  };

  const totalCartCount = sharedCartCtx.totalCartCount;

  useEffect(() => {
    if (cart.length === 0) {
      setCheckoutPreview(null);
      setCheckoutPreviewError(null);
      return;
    }
    let cancelled = false;
    const selectedAddr = addresses.find((a) => a.id === selectedAddressId) || addresses[0];
    setLoadingCheckoutPreview(true);
    setCheckoutPreviewError(null);
    buyerApi
      .calculateCheckout(
        cart.map((c) => ({ listingId: c.listingId, quantity: c.quantity })),
        selectedAddr?.id,
        selectedAddr
          ? {
              destinationCity: selectedAddr.city,
              destinationLat: selectedAddr.latitude,
              destinationLng: selectedAddr.longitude,
            }
          : undefined
      )
      .then((res) => {
        if (!cancelled) {
          setCheckoutPreview(res?.data || null);
          setCheckoutPreviewError(null);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setCheckoutPreview(null);
          setCheckoutPreviewError(
            err?.message || 'Unable to retrieve live delivery quotation. Please verify your address and retry.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCheckoutPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cart, selectedAddressId, addresses]);

  const checkoutIdempotencyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const cartCalculations = useMemo(() => {
    const subtotal = cart.reduce((sum, item) => sum + item.pricePerUnit * item.quantity, 0);
    if (checkoutPreview) {
      return {
        quotationReady: true,
        subtotal: Number(checkoutPreview.productSubtotal ?? subtotal),
        deliveryFee: Number(checkoutPreview.deliveryFee || 0),
        platformCommission: Number(checkoutPreview.platformCommission || 0),
        total: Number(checkoutPreview.totalAmount ?? subtotal),
        fulfillmentType: checkoutPreview.fulfillmentType,
        isFulfillable: checkoutPreview.isFulfillable !== false,
        unfulfillableReason: checkoutPreview.unfulfillableReason,
        requiresAdminApproval: Boolean(checkoutPreview.requiresAdminApproval),
        transportBreakdown: checkoutPreview.transportBreakdown || null,
      };
    }
    return {
      quotationReady: false,
      subtotal,
      deliveryFee: null as number | null,
      platformCommission: null as number | null,
      total: null as number | null,
      fulfillmentType: 'LOCAL_DELIVERY',
      isFulfillable: true,
      unfulfillableReason: undefined,
      requiresAdminApproval: false,
      transportBreakdown: null,
    };
  }, [cart, checkoutPreview]);

  // Handle post-authentication purchase resumption (Buy Now / Checkout)
  useEffect(() => {
    if (buyNowParam) {
      const targetId: string = buyNowParam;
      const resumeBuyNow = async (id: string) => {
        try {
          const res = await buyerApi.getProductDetails(id);
          const avail = Number(res?.data?.availableStock ?? res?.data?.stockQuantity ?? 0);
          if (res?.data && avail > 0) {
            addToCart(res.data, 1);
            setIsCartOpen(true);
            setCheckoutStep('checkout');
          } else {
            showNotification('The selected harvest is no longer available in stock.', 'error');
          }
        } catch {
          showNotification('Unable to verify the selected product for purchase.', 'error');
        } finally {
          router.replace('/dashboard/buyer');
        }
      };
      resumeBuyNow(targetId);
    } else if (checkoutParam === 'true') {
      setIsCartOpen(true);
      router.replace('/dashboard/buyer');
    }
  }, [buyNowParam, checkoutParam]);

  // ─── Checkout Flow ──────────────────────────────────────────
  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;

    const selectedAddr = addresses.find((a) => a.id === selectedAddressId) || addresses[0];
    if (!selectedAddr) {
      showNotification('Please add a delivery address before placing your order.', 'error');
      setEditingAddressId(null);
      setIsAddressModalOpen(true);
      return;
    }

    if (loadingCheckoutPreview || !cartCalculations.quotationReady || checkoutPreviewError || cartCalculations.isFulfillable === false) {
      showNotification(
        cartCalculations.unfulfillableReason ||
          checkoutPreviewError ||
          'Please wait for the live delivery & fee quotation before placing your order.',
        'error'
      );
      return;
    }

    const deliveryAddressStr = `${selectedAddr.streetAddress}, ${selectedAddr.city}`;
    const checkoutFingerprint = [
      selectedAddr.id,
      paymentMethod,
      ...cart.map((c) => `${c.listingId}:${c.quantity}`).sort(),
    ].join('|');

    if (!checkoutIdempotencyRef.current || checkoutIdempotencyRef.current.fingerprint !== checkoutFingerprint) {
      const stableKey =
        typeof globalThis.crypto?.randomUUID === 'function'
          ? `idemp-${globalThis.crypto.randomUUID()}`
          : `idemp-${Date.now()}-${checkoutFingerprint.length}`;
      checkoutIdempotencyRef.current = { fingerprint: checkoutFingerprint, key: stableKey };
    }

    setIsCheckingOut(true);
    setChapaInitError(null);
    setPendingPaymentOrderId(null);
    try {
      const idempotencyKey = checkoutIdempotencyRef.current.key;
      const res = await buyerApi.createOrder({
        items: cart.map((c) => ({ listingId: c.listingId, quantity: c.quantity })),
        deliveryAddress: deliveryAddressStr,
        deliveryAddressId: selectedAddr.id,
        destinationCity: selectedAddr.city,
        deliveryLatitude: selectedAddr.latitude,
        deliveryLongitude: selectedAddr.longitude,
        quotationToken: cartCalculations.transportBreakdown?.quotationToken,
        paymentMethod,
        idempotencyKey,
        buyerNotes: checkoutNotes,
      });

      if (res?.data) {
        checkoutIdempotencyRef.current = null;
        setConfirmedOrderRef(res.data.orderNumber || `#AGRI-${res.data.id?.slice(-6)?.toUpperCase()}`);
        sharedCartCtx.clearCart();
        fetchAllData();

        // If Chapa payment chosen and not awaiting admin approval, initiate hosted gateway checkout
        if (paymentMethod === 'CHAPA' && res.data.id && res.data.status !== 'PENDING_APPROVAL') {
          try {
            const returnUrl = `${window.location.origin}/dashboard/buyer?tab=orders&orderId=${encodeURIComponent(res.data.id)}`;
            const chapaRes = await paymentApi.initializeChapa(res.data.id, returnUrl);
            if (chapaRes?.data?.checkoutUrl) {
              window.location.href = chapaRes.data.checkoutUrl;
              return;
            }
            setPendingPaymentOrderId(res.data.id);
            setChapaInitError('Chapa checkout link was not returned. Retry payment below without creating a duplicate order.');
            setCheckoutStep('confirmed');
            return;
          } catch (chapaErr: any) {
            setPendingPaymentOrderId(res.data.id);
            setChapaInitError(
              chapaErr?.message || 'Unable to start Chapa checkout. Your order is saved—retry payment below or from My Orders.'
            );
            setCheckoutStep('confirmed');
            return;
          }
        }

        setCheckoutStep('confirmed');
        showNotification(
          res.data.status === 'PENDING_APPROVAL'
            ? 'Inter-city order submitted for admin review (stock reserved).'
            : 'Order confirmed successfully!'
        );
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to place order.', 'error');
    } finally {
      setIsCheckingOut(false);
    }
  };

  // ─── Order Cancellation ─────────────────────────────────────
  const handleCancelOrder = (order: any) => {
    setCancelReason('');
    setCancelOrderTarget({ id: order.id, orderNumber: order.orderNumber });
  };

  const confirmCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelOrderTarget) return;
    setIsCancellingOrder(true);
    try {
      await buyerApi.cancelOrder(
        cancelOrderTarget.id,
        cancelReason.trim() || 'Cancelled from buyer dashboard.'
      );
      showNotification('Order cancelled successfully.');
      setCancelOrderTarget(null);
      setCancelReason('');
      fetchAllData();
    } catch (err: any) {
      showNotification(err.message || 'Cannot cancel order.', 'error');
    } finally {
      setIsCancellingOrder(false);
    }
  };

  // ─── Delivery Tracking & Logistics Verification ──────────────
  const handleTrackOrder = async (orderId: string) => {
    try {
      // 1. Check for Inter-City Bulk Freight Shipment first
      const shipRes = await logisticsApi.getBuyerShipment(orderId).catch(() => null);
      const shipData = shipRes?.shipmentCreated !== undefined || shipRes?.shipmentOrderId ? shipRes : shipRes?.data;
      if (shipData && (shipData.shipmentCreated !== false || shipData.shipmentOrderId)) {
        const orderMatch = orders.find((o) => o.id === orderId);
        setTrackingOrder({
          isIntercity: true,
          orderId,
          orderNumber: orderMatch?.orderNumber || `#${orderId.slice(-6).toUpperCase()}`,
          shipmentOrderId: shipData.shipmentOrderId,
          trackingNumber: shipData.trackingNumber,
          status: shipData.status,
          originCity: shipData.originCity,
          destinationCity: shipData.destinationCity,
          scheduledPickupDate: shipData.scheduledPickupDate,
          estimatedArrivalDate: shipData.estimatedArrivalDate,
          cargoWeightKg: shipData.cargoWeightKg,
          allocatedTransportCost: shipData.allocatedTransportCost,
          pickups: shipData.pickups || [],
          worker: shipData.worker,
          events: shipData.events || [],
          incidents: shipData.incidents || [],
          deliveryOtp: shipData.deliveryOtp || orderMatch?.deliveryOtp,
          confirmation: shipData.confirmation,
          orderStatus: shipData.customerOrderStatus || shipData.orderStatus,
        });
        return;
      }

      // 2. Standard Local Courier Tracking fallback
      const res = await buyerApi.getDeliveryTracking(orderId);
      if (res?.data) {
        setTrackingOrder({
          ...res.data,
          orderId,
          deliveryId: res.data.deliveryId || orderId,
        });
      }
    } catch (err: any) {
      showNotification('Tracking information not yet available.', 'error');
    }
  };

  const openVerifyDeliveryModal = async (order: any) => {
    try {
      let shipmentOrderId = '';
      let otpCode = order.deliveryOtp || '';
      const shipRes = await logisticsApi.getBuyerShipment(order.id).catch(() => null);
      const shipData = shipRes?.shipmentOrderId ? shipRes : shipRes?.data;
      if (shipData) {
        shipmentOrderId = shipData.shipmentOrderId || '';
        if (!otpCode && shipData.deliveryOtp) otpCode = shipData.deliveryOtp;
      }
      const totalKg = order.items?.reduce((sum: number, it: any) => sum + (Number(it.quantity) || 0), 0) || 500;
      setVerifyDeliveryModal({
        orderId: order.id,
        shipmentOrderId: shipmentOrderId || order.id,
        orderNumber: order.orderNumber,
        expectedWeightKg: shipData?.cargoWeightKg || totalKg,
        otpCode,
      });
      setVerifyForm({
        receivedQuantityKg: shipData?.cargoWeightKg || totalKg,
        cargoCondition: 'SATISFACTORY',
        buyerNotes: '',
        photoEvidenceUrl: '',
        raiseDispute: false,
      });
    } catch {
      showNotification('Unable to prepare delivery verification modal.', 'error');
    }
  };

  const handleUploadVerifyPhoto = async (file?: File) => {
    if (!file) return;
    setUploadingVerifyPhoto(true);
    try {
      const uploaded = await logisticsApi.uploadMedia(file, 'delivery_evidence');
      setVerifyForm((prev) => ({ ...prev, photoEvidenceUrl: uploaded.secureUrl }));
      showNotification('Offloading evidence photo uploaded.');
    } catch (err: any) {
      showNotification(err?.message || 'Failed to upload evidence photo.', 'error');
    } finally {
      setUploadingVerifyPhoto(false);
    }
  };

  const handleRefreshOtp = async (orderId: string) => {
    try {
      const res = await logisticsApi.regenerateOtp(orderId);
      if (res?.deliveryOtp) {
        setVerifyDeliveryModal((m) => (m ? { ...m, otpCode: res.deliveryOtp } : m));
        setTrackingOrder((t: any) => (t ? { ...t, deliveryOtp: res.deliveryOtp } : t));
        showNotification(`Fresh delivery OTP generated: ${res.deliveryOtp}`);
      }
    } catch (err: any) {
      showNotification(err?.message || 'Failed to refresh OTP.', 'error');
    }
  };

  const handleConfirmDeliveryVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyDeliveryModal) return;
    setIsSubmittingVerification(true);
    try {
      await logisticsApi.verifyDelivery({
        shipmentOrderId: verifyDeliveryModal.shipmentOrderId,
        otpCode: verifyDeliveryModal.otpCode,
        receivedQuantityKg: Number(verifyForm.receivedQuantityKg),
        cargoCondition: verifyForm.cargoCondition,
        buyerNotes: verifyForm.buyerNotes,
        photoEvidenceUrl: verifyForm.photoEvidenceUrl || undefined,
        raiseDispute: verifyForm.raiseDispute || undefined,
      });
      showNotification('Delivery and scale receipt verified successfully!');
      setVerifyDeliveryModal(null);
      fetchAllData();
    } catch (err: any) {
      showNotification(err.message || 'Delivery verification failed.', 'error');
    } finally {
      setIsSubmittingVerification(false);
    }
  };

  // ─── Retry Payment Helper ───────────────────────────────────
  const handleRetryChapaOrder = async (orderId: string) => {
    setIsRetryingPayment(true);
    setChapaInitError(null);
    try {
      const returnUrl = `${window.location.origin}/dashboard/buyer?tab=orders&orderId=${encodeURIComponent(orderId)}`;
      const res = await paymentApi.initializeChapa(orderId, returnUrl);
      if (res?.data?.checkoutUrl) {
        window.location.href = res.data.checkoutUrl;
        return;
      }
      const msg = 'Chapa checkout link was not returned. Please try again.';
      setChapaInitError(msg);
      showNotification(msg, 'error');
    } catch (err: any) {
      const msg = err?.message || 'Unable to start Chapa checkout.';
      setChapaInitError(msg);
      showNotification(msg, 'error');
    } finally {
      setIsRetryingPayment(false);
    }
  };

  // ─── Address Management ─────────────────────────────────────
  const handleCreateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingAddressId) {
        await buyerApi.updateAddress(editingAddressId, addressForm);
        showNotification('Delivery address updated.');
      } else {
        await buyerApi.createAddress(addressForm);
        showNotification('New delivery address saved.');
      }
      setIsAddressModalOpen(false);
      setEditingAddressId(null);
      setAddressForm({
        label: 'Home',
        streetAddress: '',
        city: 'Addis Ababa',
        subcity: 'Bole',
        latitude: 9.0125,
        longitude: 38.7636,
        isDefault: false,
        deliveryNotes: '',
      });
      const addrRes = await buyerApi.getAddresses();
      if (addrRes?.data) setAddresses(addrRes.data);
    } catch (err: any) {
      showNotification(err.message || 'Failed to save address.', 'error');
    }
  };

  const handleSetDefaultAddress = async (addr: Address) => {
    try {
      await buyerApi.updateAddress(addr.id, { isDefault: true });
      showNotification(`"${addr.label}" set as default delivery address.`);
      const addrRes = await buyerApi.getAddresses();
      if (addrRes?.data) setAddresses(addrRes.data);
    } catch (err: any) {
      showNotification(err?.message || 'Could not update default address.', 'error');
    }
  };

  // ─── Incident Reporting on Active Shipment ──────────────────
  const handleSubmitIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingOrder?.shipmentOrderId || !incidentForm.description.trim()) return;
    setIsSubmittingIncident(true);
    try {
      await logisticsApi.reportIncident(trackingOrder.shipmentOrderId, {
        type: incidentForm.incidentType,
        title: `Buyer Report: ${incidentForm.incidentType.replace(/_/g, ' ')}`,
        description: incidentForm.description.trim(),
      });
      showNotification('Transit incident reported. Our logistics team will review it promptly.');
      setIsIncidentOpen(false);
      setIncidentForm({ incidentType: 'DAMAGE', description: '' });
      await handleTrackOrder(trackingOrder.orderId);
    } catch (err: any) {
      showNotification(err?.message || 'Could not report incident.', 'error');
    } finally {
      setIsSubmittingIncident(false);
    }
  };

  // ─── Profile, Avatar, Password & Preferences ────────────────
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await updateUserProfile({
        fullName: profileForm.fullName.trim(),
        phone: profileForm.phone.trim(),
        email: profileForm.email.trim(),
      });
      if (!res.success) {
        showNotification(res.error || 'Failed to update profile.', 'error');
      } else {
        if (res.data) setAuthUser(res.data);
        showNotification('Profile updated successfully.');
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const res = await uploadUserAvatar(file);
      if (!res.success) {
        showNotification(res.error || 'Failed to upload photo.', 'error');
      } else {
        if (res.data) setAuthUser(res.data);
        showNotification('Profile photo updated.');
      }
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    try {
      const res = await deleteUserAvatar();
      if (!res.success) {
        showNotification(res.error || 'Failed to remove photo.', 'error');
      } else {
        if (res.data) setAuthUser(res.data);
        showNotification('Profile photo removed.');
      }
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      showNotification('New passwords do not match.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await changeUserPassword(passwordForm.currentPassword, passwordForm.newPassword);
      if (!res.success) {
        showNotification(res.error || 'Failed to update password.', 'error');
      } else {
        setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        showNotification('Password changed successfully.');
      }
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSmsPreferenceChange = async (enabled: boolean) => {
    const prev = smsUpdates;
    setSmsUpdates(enabled);
    setSavingPreferences(true);
    try {
      const res = await updateUserPreferences({ orderSmsUpdates: enabled });
      if (!res.success) {
        setSmsUpdates(prev);
        showNotification(res.error || t(buyerLanguage, 'settings.saveError'), 'error');
      } else {
        if (res.data) setAuthUser(res.data);
        showNotification(t(buyerLanguage, 'settings.saved'));
      }
    } finally {
      setSavingPreferences(false);
    }
  };

  const handleMarkNotificationRead = async (notifId: string) => {
    try {
      await buyerApi.markNotificationRead(notifId);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, readAt: n.readAt || new Date().toISOString(), status: 'READ' } : n))
      );
    } catch {
      // ignore transient error
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    if (!confirm('Delete this delivery address?')) return;
    try {
      await buyerApi.deleteAddress(addressId);
      showNotification('Address removed.');
      const addrRes = await buyerApi.getAddresses();
      if (addrRes?.data) setAddresses(addrRes.data);
    } catch (err: any) {
      showNotification(err.message || 'Cannot delete address.', 'error');
    }
  };

  // ─── Saved Farmers & Favorites Toggles ──────────────────────
  const handleToggleSavedFarmer = async (farmerId: string) => {
    try {
      const res = await buyerApi.toggleSavedFarmer(farmerId);
      showNotification(res.data.isSaved ? 'Farmer saved.' : 'Farmer removed from saved.');
      fetchAllData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleFavorite = async (listingId: string) => {
    try {
      const res = await buyerApi.toggleFavorite(listingId);
      showNotification(res.data.isFavorite ? 'Saved to Favorites.' : 'Removed from Favorites.');
      fetchAllData();
    } catch (err) {
      console.error(err);
    }
  };

  // ─── Support Request ────────────────────────────────────────
  const handleSubmitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await buyerApi.createSupportTicket(supportForm);
      showNotification('Support inquiry submitted. We will contact you shortly.');
      setIsSupportOpen(false);
      setSupportForm({ subject: '', category: 'ORDER_ISSUE', orderId: '', message: '' });
    } catch (err: any) {
      showNotification(err.message || 'Failed to submit inquiry.', 'error');
    }
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#003D31] text-white">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-[#064E3F] flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#10B981]/20 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" viewBox="0 0 36 36" fill="none">
              <path d="M18 4C18 4 23 11 23 18C23 21 21 24 18 25C15 24 13 21 13 18C13 11 18 4 18 4Z" fill="#10B981" />
              <path d="M16 26C16 26 9 24 7 18C5 12 11 9 11 9C11 9 13 16 17 21C17.5 21.6 18 22.2 18 22.2" fill="#059669" />
              <path d="M20 26C20 26 27 24 29 18C31 12 25 9 25 9C25 9 23 16 19 21C18.5 21.6 18 22.2 18 22.2" fill="#34D399" />
            </svg>
          </div>
          <div>
            <span className="font-black text-white text-base tracking-tight leading-none">AgriMarket</span>
            <p className="text-[9px] text-[#71A88F] font-semibold tracking-wider uppercase mt-0.5">
              Buyer Portal
            </p>
          </div>
        </Link>
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden text-white/70 hover:text-white cursor-pointer"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Items */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {BUYER_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => {
                setActiveTab(item.id as BuyerTab);
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${isActive
                ? 'bg-[#027A5B] text-white shadow-sm'
                : 'text-[#A2C2B5] hover:bg-[#054E3F] hover:text-white'
                }`}
            >
              <div className="flex items-center gap-3">
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-[#8AA899]'}`} />
                <span>{item.label}</span>
              </div>
            </Link>
          );
        })}
      </nav>

      {/* Need Help Card */}
      <div className="p-3.5 border-t border-[#064E3F]">
        <div className="bg-[#085441] rounded-2xl p-3.5 border border-[#0D6B53]">
          <p className="text-[11px] font-bold text-white mb-2">Need Help?</p>
          <button
            onClick={() => setIsSupportOpen(true)}
            className="w-full py-2 px-3 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs"
          >
            <HelpCircle className="w-3.5 h-3.5 text-emerald-300" />
            <span>Contact Support</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F7F5] dark:bg-[#07130D] text-[#1E2923] dark:text-[#E8F7EE] font-sans transition-colors duration-200 flex">
      {/* Toast Feedback */}
      {feedbackMessage && (
        <div
          className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold animate-in slide-in-from-top-2 duration-200 ${feedbackMessage.type === 'error'
            ? 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/80 dark:text-red-300 dark:border-red-900'
            : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-900'
            }`}
        >
          {feedbackMessage.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          <span>{feedbackMessage.text}</span>
        </div>
      )}

      {/* Desktop Left Sidebar (Fixed and Sticky - does not scroll) */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:left-0 lg:top-0 lg:bottom-0 lg:w-60 lg:z-30 shadow-[4px_0_24px_rgba(0,0,0,0.06)]">
        <SidebarContent />
      </aside>

      {/* Mobile Sidebar Overlay Drawer */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <div className="relative w-64 max-w-full h-full z-10">
            <SidebarContent />
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/90 dark:bg-[#003D31] text-slate-800 dark:text-white flex items-center justify-center shadow-md cursor-pointer z-20"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Main Content Container with lg:ml-60 and bottom padding for mobile tabs */}
      <div className="flex-1 flex flex-col lg:ml-60 min-w-0 pb-20 lg:pb-0">
        {/* Top Header Navigation Bar */}
        <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0A1A14]/95 backdrop-blur-md border-b border-[#E5EDE7] dark:border-[#132A20] px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl text-[#0B3322] dark:text-[#EEFAF3] hover:bg-[#EBF6EE] dark:hover:bg-[#163828] transition-colors cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Mobile Logo Fallback */}
            <Link href="/" className="lg:hidden flex items-center gap-2">
              <span className="font-bold text-base text-[#075C3B] dark:text-[#34D399]">AgriMarket</span>
            </Link>
          </div>

          {/* Center: Search Bar */}
          <div className="flex-1 max-w-xl mx-2 hidden sm:block">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7A9988] dark:text-[#64947C]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeTab === 'dashboard') setActiveTab('products');
                }}
                placeholder="Search products, farmers..."
                className="w-full pl-10 pr-4 py-2 text-xs rounded-full bg-[#EBF2EE] dark:bg-[#11241B] border border-transparent focus:border-[#075C3B] dark:focus:border-[#34D399] focus:bg-white dark:focus:bg-[#07130D] outline-none text-[#1E2923] dark:text-[#E8F7EE] placeholder-[#7A9988] dark:placeholder-[#64947C] transition-all"
              />
            </div>
          </div>

          {/* Right: Actions & User Badge */}
          <div className="flex items-center gap-3">
            <LanguageSelector />
            <ThemeToggle />

            {/* Cart Trigger */}
            <button
              onClick={() => {
                setCheckoutStep('cart');
                setIsCartOpen(true);
              }}
              className="relative p-2 rounded-xl text-[#517663] dark:text-[#88B8A0] hover:bg-[#EBF2EE] dark:hover:bg-[#11241B] transition-colors cursor-pointer"
              title="Shopping Cart"
            >
              <ShoppingBag className="w-5 h-5" />
              {totalCartCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#075C3B] dark:bg-[#10B981] text-white text-[10px] font-bold flex items-center justify-center">
                  {totalCartCount}
                </span>
              )}
            </button>

            {/* Notification Bell */}
            <button
              onClick={() => setIsNotificationsOpen(true)}
              className="relative p-2 rounded-xl text-[#517663] dark:text-[#88B8A0] hover:bg-[#EBF2EE] dark:hover:bg-[#11241B] transition-colors cursor-pointer"
              title="Notifications"
            >
              <Bell className="w-5 h-5" />
              {dashboardData?.unreadNotificationsCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              )}
            </button>

            {/* User Profile Pill */}
            <div className="flex items-center gap-2.5 pl-2 border-l border-[#E5EDE7] dark:border-[#132A20]">
              <UserAvatar
                name={userProfile.fullName || user?.fullName}
                src={(user as any)?.avatarUrl}
                size="sm"
              />
              <div className="hidden md:block text-left">
                <div className="text-xs font-bold text-[#1E2923] dark:text-[#EDF7F1] leading-tight">
                  {userProfile.fullName}
                </div>
                <div className="text-[10px] text-[#517663] dark:text-[#88B8A0] font-medium leading-tight">
                  {user?.role
                    ? user.role.charAt(0).toUpperCase() + user.role.slice(1).toLowerCase()
                    : 'Buyer'}
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-[#7A9988] hidden md:block" />
            </div>
          </div>
        </header>

        {/* Main Dynamic View Content Area */}
        <main className="flex-1 p-5 sm:p-6 lg:p-8 overflow-y-auto max-w-7xl mx-auto space-y-6 w-full">

          {/* TAB 1: OVERVIEW DASHBOARD (Exact Match to Screenshot) */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">

              {/* Top Greeting Banner */}
              <div className="relative rounded-3xl bg-white dark:bg-[#0D221A] border border-[#E5EDE7] dark:border-[#132A20] p-6 lg:p-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xs overflow-hidden">
                <div className="space-y-2 z-10">
                  <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#075C3B] dark:text-[#34D399] tracking-tight">
                    {(() => {
                      const hour = new Date().getHours();
                      const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
                      const rawName = userProfile.fullName || user?.fullName || cachedUser?.fullName || 'Customer';
                      const firstName = rawName.trim().split(' ')[0] || rawName;
                      return `${greeting}, ${firstName}! 🌱`;
                    })()}
                  </h1>
                  <p className="text-sm text-[#517663] dark:text-[#88B8A0] font-medium">
                    Fresh products. Local farmers. Better food.
                  </p>
                </div>
                {/* Produce Banner Image on Right */}
                <div className="relative w-48 h-32 md:w-64 md:h-36 rounded-2xl overflow-hidden shrink-0 shadow-xs">
                  <Image
                    src="/images/cat_vegetables.jpg"
                    alt="Fresh organic produce basket"
                    fill
                    className="object-cover"
                  />
                </div>
              </div>

              {/* 4 Metric Summary Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">

                {/* Metric 1: Total Orders */}
                <div className="bg-white dark:bg-[#0D221A] p-5 rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] shadow-xs space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-[#EBF2EE] dark:bg-[#112D22] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center">
                      <Package className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">
                      Total Orders
                    </span>
                  </div>
                  <div>
                    <div className="text-2xl sm:text-3xl font-bold font-display text-[#1E2923] dark:text-white">
                      {dashboardData?.metrics?.totalOrders ?? 0}
                    </div>
                    <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-0.5">
                      <span>{dashboardData?.metrics?.totalOrdersChange ?? ''}</span>
                    </div>
                  </div>
                </div>

                {/* Metric 2: Ongoing Deliveries */}
                <div className="bg-white dark:bg-[#0D221A] p-5 rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] shadow-xs space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-[#EBF2EE] dark:bg-[#112D22] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center">
                      <Truck className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">
                      Ongoing Deliveries
                    </span>
                  </div>
                  <div>
                    <div className="text-2xl sm:text-3xl font-bold font-display text-[#1E2923] dark:text-white">
                      {dashboardData?.metrics?.ongoingDeliveries ?? 0}
                    </div>
                    <div className="text-[11px] font-semibold text-[#7A9988] dark:text-[#64947C] mt-1">
                      {dashboardData?.metrics?.ongoingStatus ?? 'active'}
                    </div>
                  </div>
                </div>

                {/* Metric 3: Saved Farmers */}
                <div className="bg-white dark:bg-[#0D221A] p-5 rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] shadow-xs space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-[#EBF2EE] dark:bg-[#112D22] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center">
                      <Store className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">
                      Saved Farmers
                    </span>
                  </div>
                  <div>
                    <div className="text-2xl sm:text-3xl font-bold font-display text-[#1E2923] dark:text-white">
                      {dashboardData?.metrics?.savedFarmers ?? savedFarmers.length}
                    </div>
                    <div className="text-[11px] font-semibold text-[#7A9988] dark:text-[#64947C] mt-1">
                      {dashboardData?.metrics?.savedFarmersStatus ?? 'saved farms'}
                    </div>
                  </div>
                </div>

                {/* Metric 4: Total Spent */}
                <div className="bg-white dark:bg-[#0D221A] p-5 rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] shadow-xs space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-[#EBF2EE] dark:bg-[#112D22] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">
                      Total Spent
                    </span>
                  </div>
                  <div>
                    <div className="text-2xl sm:text-3xl font-bold font-display text-[#1E2923] dark:text-white">
                      {dashboardData?.metrics?.totalSpent ?? 'ETB 0'}
                    </div>
                    <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-0.5">
                      <span>{dashboardData?.metrics?.totalSpentChange ?? ''}</span>
                    </div>
                  </div>
                </div>

              </div>

              {/* Middle Section: Two Columns (Nearby Farmers & Popular Categories) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

                {/* Left Column (7 cols): Nearby Farmers (PostGIS Radius & Map) */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-display font-bold text-[#1E2923] dark:text-white">
                      Nearby Farmers {postgisFarmers ? `(within ${searchRadiusKm} km)` : ''}
                    </h2>
                    <div className="flex items-center gap-2">
                      {buyerGeo.coordinates && (
                        <select
                          aria-label="Search radius"
                          value={searchRadiusKm}
                          onChange={(e) => {
                            const nextRadius = Number(e.target.value);
                            setSearchRadiusKm(nextRadius);
                            if (buyerGeo.coordinates) {
                              runNearbyFarmerRadiusSearch(buyerGeo.coordinates, nextRadius);
                            }
                          }}
                          className="text-xs px-2.5 py-1 rounded-lg border border-[#D5E6DC] dark:border-[#1E4130] bg-white dark:bg-[#11241B] text-[#0B3322] dark:text-[#EEFAF3] font-semibold"
                        >
                          <option value={5}>5 km</option>
                          <option value={10}>10 km</option>
                          <option value={15}>15 km</option>
                          <option value={20}>20 km</option>
                        </select>
                      )}
                      <button
                        onClick={() => navigateToTab('farmers')}
                        className="text-xs font-bold text-[#075C3B] dark:text-[#34D399] hover:underline cursor-pointer"
                      >
                        View All
                      </button>
                    </div>
                  </div>

                  <LocationPermission
                    status={buyerGeo.coordinates ? buyerGeo.status : buyerAutoGeo.status}
                    permissionState={buyerGeo.coordinates ? buyerGeo.permissionState : buyerAutoGeo.permissionState}
                    error={buyerGeo.error ?? buyerAutoGeo.error}
                    accuracy={(buyerGeo.coordinates ?? buyerAutoGeo.coords)?.accuracy ?? null}
                    onRequestLocation={async () => {
                      const detected = await buyerAutoGeo.requestAndEnableLocation();
                      if (detected) {
                        await runNearbyFarmerRadiusSearch(detected, searchRadiusKm);
                      }
                    }}
                    title="Discover Farms Near You"
                    description="Allow GPS to measure exact PostGIS distances and sort verified farmers within your search radius."
                    compact
                  />

                  {(buyerGeo.coordinates ?? buyerAutoGeo.coords) && (() => {
                    const activeCoords = (buyerGeo.coordinates ?? buyerAutoGeo.coords)!;
                    return (
                      <BuyerNearbyMapCard
                        activeCoords={activeCoords}
                        postgisFarmers={postgisFarmers}
                        searchRadiusKm={searchRadiusKm}
                        loadingNearbyMap={loadingNearbyMap}
                        onSelectFarmer={(query) => {
                          setSearchQuery(query);
                          navigateToTab('products');
                        }}
                      />
                    );
                  })()}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {(postgisFarmers && postgisFarmers.length > 0
                      ? postgisFarmers.slice(0, 4).map((pf) => {
                          const matched = nearbyFarmers.find((nf) => nf.id === pf.farmerId);
                          return {
                            id: pf.farmerId,
                            name: matched?.name || pf.fullName,
                            farmName: pf.farmName || pf.fullName,
                            isVerified: matched?.isVerified !== false,
                            locationName: pf.farmLocation || matched?.locationName || 'Ethiopia',
                            distanceKm: pf.straightLineDistanceKm,
                            distanceDisplay: matched?.distanceDisplay || null,
                            distanceRangeDisplay: formatDistanceRangeKm(
                              pf.straightLineDistanceKm,
                              matched?.distanceRangeDisplay
                            ),
                            rating: matched?.rating ?? 0,
                            reviewsCount: matched?.reviewsCount ?? 0,
                            productsList: matched?.productsList || [],
                            productThumbnails: matched?.productThumbnails || [],
                            activeProductsCount:
                              matched?.activeProductsCount ?? pf.activeProductCount ?? 0,
                            productsSummary:
                              matched?.productsSummary ||
                              `${pf.activeProductCount} active listing(s)`,
                            priceRangeDisplay:
                              matched?.priceRangeDisplay || 'Price unavailable',
                            avatarUrl: matched?.avatarUrl ?? null,
                          };
                        })
                      : nearbyFarmers.slice(0, 4).map((farmer) => ({
                          id: farmer.id,
                          name: farmer.name || farmer.farmName || 'Verified Farmer',
                          farmName: farmer.farmName || farmer.name || 'Verified Farm',
                          isVerified: farmer.isVerified !== false,
                          locationName: farmer.locationName || 'Ethiopia',
                          distanceKm: farmer.distanceKm ?? null,
                          distanceDisplay: farmer.distanceDisplay ?? null,
                          distanceRangeDisplay: formatDistanceRangeKm(
                            farmer.distanceKm,
                            farmer.distanceRangeDisplay
                          ),
                          rating: farmer.rating ?? 0,
                          reviewsCount: farmer.reviewsCount ?? 0,
                          productsList: Array.isArray(farmer.productsList)
                            ? farmer.productsList
                            : [],
                          productThumbnails: Array.isArray(farmer.productThumbnails)
                            ? farmer.productThumbnails
                            : [],
                          activeProductsCount:
                            typeof farmer.activeProductsCount === 'number'
                              ? farmer.activeProductsCount
                              : Array.isArray(farmer.productsList)
                              ? farmer.productsList.length
                              : 0,
                          productsSummary: farmer.productsSummary || 'Fresh Produce',
                          priceRangeDisplay:
                            farmer.priceRangeDisplay || 'Price unavailable',
                          avatarUrl: farmer.avatarUrl ?? null,
                        }))
                    ).map((farmer) => (
                      <VerifiedFarmerCard
                        key={farmer.id}
                        farmer={farmer}
                        onCardClick={(f) => {
                          setSearchQuery(f.farmName || f.name);
                          navigateToTab('products');
                        }}
                        onTalkWithFarmer={(f, e) => {
                          e.stopPropagation();
                          handleStartChatWithFarmer(f.id);
                        }}
                      />
                    ))}
                  </div>
                </div>

                {/* Right Column (5 cols): Popular Categories + Promo Banner */}
                <div className="lg:col-span-5 space-y-5">

                  {/* Popular Categories Card */}
                  <div className="bg-white dark:bg-[#0D221A] p-5 rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] shadow-xs space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold font-display text-[#1E2923] dark:text-white uppercase tracking-wider">
                        Popular Categories
                      </h3>
                      <button
                        onClick={() => {
                          setSelectedCategory('all');
                          navigateToTab('products');
                        }}
                        className="text-xs font-bold text-[#075C3B] dark:text-[#34D399] hover:underline cursor-pointer"
                      >
                        View All
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-3 text-center">
                      {categories.length === 0 ? (
                        <p className="col-span-3 text-xs text-[#6B8F7C] py-3">No categories loaded yet.</p>
                      ) : categories.map((cat) => (
                        <button
                          key={cat.id}
                          onClick={() => {
                            setSelectedCategory(cat.id);
                            navigateToTab('products');
                          }}
                          className="group p-2 rounded-xl hover:bg-[#EBF2EE] dark:hover:bg-[#11241B] transition-colors cursor-pointer flex flex-col items-center gap-1.5"
                        >
                          <div className="w-12 h-12 rounded-full overflow-hidden border border-[#E5EDE7] dark:border-[#132A20] relative group-hover:scale-105 transition-transform">
                            <Image
                              src={cat.image}
                              alt={cat.name}
                              fill
                              className="object-cover"
                            />
                          </div>
                          <span className="text-[11px] font-semibold text-[#1E2923] dark:text-[#EDF7F1] leading-tight">
                            {cat.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Promo Feature Card: Fast & Reliable Delivery */}
                  <div className="relative rounded-2xl overflow-hidden shadow-xs border border-[#E5EDE7] dark:border-[#132A20] h-48 flex flex-col justify-end p-5 text-white">
                    <Image
                      src="/images/worker_banner_van.jpg"
                      alt="Fast & Reliable Delivery Truck"
                      fill
                      className="object-cover"
                    />
                    {/* Dark gradient overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />

                    <div className="relative z-10 space-y-2">
                      <h4 className="font-display font-bold text-base leading-tight">
                        Fast & Reliable Delivery
                      </h4>
                      <p className="text-[11px] text-white/90">
                        Fresh from farm to your door
                      </p>
                      <button
                        onClick={() => setActiveTab('orders')}
                        className="px-3.5 py-1.5 bg-[#075C3B] hover:bg-[#05482D] text-white rounded-lg text-xs font-semibold cursor-pointer transition-colors inline-block"
                      >
                        Learn More
                      </button>
                    </div>
                  </div>

                </div>

              </div>

              {/* Bottom Section: Recent Orders */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-display font-bold text-[#1E2923] dark:text-white">
                    Recent Orders
                  </h2>
                  <button
                    onClick={() => navigateToTab('orders')}
                    className="text-xs font-bold text-[#075C3B] dark:text-[#34D399] hover:underline cursor-pointer"
                  >
                    View All
                  </button>
                </div>

                <div className="space-y-3">
                  {orders.slice(0, 2).map((order) => {
                    const firstItem = order.items?.[0];
                    return (
                      <div
                        key={order.id}
                        className="bg-white dark:bg-[#0D221A] p-4 rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] flex items-center justify-between gap-4 shadow-xs"
                      >
                        <div className="flex items-center gap-3.5">
                          <div className="w-12 h-12 rounded-xl overflow-hidden border border-[#E5EDE7] dark:border-[#132A20] relative shrink-0">
                            <Image
                              src={firstItem?.imageUrl || '/images/prod_tomatoes.jpg'}
                              alt={firstItem?.productName || 'Produce'}
                              fill
                              className="object-cover"
                            />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#1E2923] dark:text-white">
                              {firstItem?.productName || 'Direct Farm Harvest'}
                            </div>
                            <div className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                              {firstItem?.quantity} {firstItem?.unit || 'kg'} • {order.orderNumber}
                            </div>
                          </div>
                        </div>

                        <div className="text-xs font-bold text-[#1E2923] dark:text-white">
                          ETB {order.totalAmount?.toLocaleString() ?? 600}
                        </div>

                        {/* Status Badge */}
                        <div className="flex items-center gap-3">
                          <span
                            className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                              order.status === 'DELIVERED' || order.status === 'PARTIALLY_DELIVERED'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                                : order.status === 'CANCELLED' || order.status === 'REFUNDED' || order.status === 'DISPUTED'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                                : order.status === 'IN_TRANSIT' || order.status === 'OUT_FOR_DELIVERY'
                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                            }`}
                          >
                            {order.status
                              ? order.status
                                  .toLowerCase()
                                  .split('_')
                                  .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1))
                                  .join(' ')
                              : 'Pending'}
                          </span>

                          <span className="text-xs text-[#7A9988] dark:text-[#64947C] hidden sm:block">
                            {new Date(order.createdAt).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>

                          <button
                            onClick={() => handleTrackOrder(order.id)}
                            className="text-xs font-bold text-[#075C3B] dark:text-[#34D399] hover:underline cursor-pointer"
                          >
                            Track
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          )}

          {/* TAB 2: BROWSE PRODUCTS */}
          {activeTab === 'products' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-display font-bold text-[#1E2923] dark:text-white">
                    Direct Farm Produce
                  </h2>
                  <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
                    Prioritizing nearest verified local farmers with farmer-controlled pricing
                  </p>
                </div>

                {/* Sort Controls */}
                <div className="flex items-center gap-2 self-stretch sm:self-auto">
                  <span className="text-xs text-[#517663] dark:text-[#88B8A0] font-medium">Sort by:</span>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="text-xs p-2 rounded-xl bg-white dark:bg-[#0D221A] border border-[#E5EDE7] dark:border-[#132A20] text-[#1E2923] dark:text-white outline-none cursor-pointer"
                  >
                    <option value="distance">Nearest First (Default)</option>
                    <option value="price_asc">Price: Low to High</option>
                    <option value="price_desc">Price: High to Low</option>
                    <option value="rating">Top Rated</option>
                  </select>
                </div>
              </div>

              {/* Category Filter Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
                <button
                  onClick={() => setSelectedCategory('all')}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-colors cursor-pointer ${selectedCategory === 'all'
                    ? 'bg-[#075C3B] text-white'
                    : 'bg-white dark:bg-[#0D221A] text-[#517663] dark:text-[#88B8A0] border border-[#E5EDE7] dark:border-[#132A20]'
                    }`}
                >
                  All Products
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-colors cursor-pointer ${selectedCategory === cat.id
                      ? 'bg-[#075C3B] text-white'
                      : 'bg-white dark:bg-[#0D221A] text-[#517663] dark:text-[#88B8A0] border border-[#E5EDE7] dark:border-[#132A20]'
                      }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>

              {/* Product Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-start">
                {products.map((prod) => (
                  <ProductShowcaseCard
                    key={prod.id}
                    product={{
                      id: prod.id,
                      name: prod.name || 'Farm Harvest',
                      farmerId: prod.farmerId || '',
                      farmerName: prod.farmerName || 'Verified Farmer',
                      farmName: prod.farmName || prod.farmerName || 'Verified Farm',
                      categoryName: prod.categoryName || 'Produce',
                      categorySlug: prod.categorySlug ?? null,
                      description: prod.description || '',
                      pricePerUnit: Number(prod.pricePerUnit ?? prod.price ?? 0),
                      unit: prod.unit || 'kg',
                      stockQuantity: Number(prod.availableStock ?? prod.stockQuantity ?? 0),
                      qualityGrade: prod.qualityGrade || 'A',
                      harvestDate: prod.harvestDate ?? null,
                      minOrderQty: typeof prod.minOrderQty === 'number' ? prod.minOrderQty : Number(prod.minOrderQty || 1),
                      farmerVerified: typeof prod.farmerVerified === 'boolean' ? prod.farmerVerified : true,
                      distanceKm: typeof prod.distanceKm === 'number' ? prod.distanceKm : null,
                      distanceRangeDisplay: prod.distanceRangeDisplay ?? null,
                      rating: typeof prod.rating === 'number' ? prod.rating : 0,
                      reviewsCount: Number(prod.reviewsCount ?? 0),
                      imageUrl: prod.imageUrl || prod.images?.[0]?.url || '/images/prod_tomatoes.jpg',
                      intercityEligible: Boolean(prod.intercityEligible),
                      originCity: prod.originCity || null,
                    }}
                    isFavorite={!!prod.isFavorite}
                    onCardClick={() => router.push(`/products/${prod.id}`)}
                    onAddToCart={(_, e) => {
                      e.stopPropagation();
                      addToCart(prod, 1);
                    }}
                    onBuyNow={(_, e) => {
                      e.stopPropagation();
                      addToCart(prod, 1);
                      setIsCartOpen(true);
                    }}
                    onToggleFavorite={(pid, e) => {
                      e.stopPropagation();
                      handleToggleFavorite(pid);
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: MY ORDERS */}
          {activeTab === 'orders' && (
            <BuyerOrdersTab
              orders={orders}
              isRetryingPayment={isRetryingPayment}
              onRetryChapaOrder={handleRetryChapaOrder}
              onTrackOrder={handleTrackOrder}
              onOpenFeedbackModal={openOrderFeedbackModal}
              onOpenVerifyDeliveryModal={openVerifyDeliveryModal}
              onCancelOrder={handleCancelOrder}
            />
          )}

          {/* TABS 4–6: SAVED FARMERS, FAVORITES, ADDRESSES */}
          {(activeTab === 'farmers' || activeTab === 'favorites' || activeTab === 'addresses') && (
            <BuyerCommunityLocationsTabs
              activeTab={activeTab}
              savedFarmers={savedFarmers}
              favorites={favorites}
              addresses={addresses}
              onNavigateProducts={() => setActiveTab('products')}
              onStartChatWithFarmer={handleStartChatWithFarmer}
              onViewFarmerHarvest={(farmerName) => {
                setSearchQuery(farmerName);
                setActiveTab('products');
              }}
              onToggleSavedFarmer={handleToggleSavedFarmer}
              onAddToCart={addToCart}
              onOpenNewAddressModal={() => {
                setEditingAddressId(null);
                setAddressForm({
                  label: 'Home',
                  streetAddress: '',
                  city: 'Addis Ababa',
                  subcity: 'Bole',
                  latitude: 9.0125,
                  longitude: 38.7636,
                  isDefault: false,
                  deliveryNotes: '',
                });
                setIsAddressModalOpen(true);
              }}
              onOpenEditAddressModal={(addr) => {
                setEditingAddressId(addr.id);
                setAddressForm({
                  label: addr.label,
                  streetAddress: addr.streetAddress,
                  city: addr.city,
                  subcity: addr.subcity || '',
                  latitude: addr.latitude,
                  longitude: addr.longitude,
                  isDefault: addr.isDefault,
                  deliveryNotes: addr.deliveryNotes || '',
                });
                setIsAddressModalOpen(true);
              }}
              onSetDefaultAddress={handleSetDefaultAddress}
              onDeleteAddress={handleDeleteAddress}
            />
          )}

          {/* TAB 7: MESSAGES */}
          {activeTab === 'messages' && (
            <BuyerChatView
              initialFarmerId={chatFarmerId}
              onClearInitialFarmer={() => setChatFarmerId(null)}
              onNavigateToFarmers={() => setActiveTab('farmers')}
            />
          )}

          {/* TABS 8–9: PROFILE & SETTINGS */}
          {(activeTab === 'profile' || activeTab === 'settings') && (
            <BuyerProfileSettingsTab
              activeTab={activeTab}
              buyerLanguage={buyerLanguage}
              user={user}
              userProfile={userProfile}
              profileForm={profileForm}
              setProfileForm={setProfileForm}
              savingProfile={savingProfile}
              uploadingAvatar={uploadingAvatar}
              passwordForm={passwordForm}
              setPasswordForm={setPasswordForm}
              savingPassword={savingPassword}
              smsUpdates={smsUpdates}
              savingPreferences={savingPreferences}
              isSavingLanguage={isSavingLanguage}
              onAvatarSelected={handleAvatarSelected}
              onRemoveAvatar={handleRemoveAvatar}
              onSaveProfile={handleSaveProfile}
              onChangePassword={handleChangePassword}
              onSmsPreferenceChange={handleSmsPreferenceChange}
              onShowNotification={showNotification}
              onRedirectToLogin={() => router.push('/login')}
            />
          )}

        </main>
      </div>

      {/* ─── MODAL: CART & CHECKOUT ────────────────────────────────── */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#0A1A14] h-full shadow-2xl flex flex-col justify-between border-l border-[#E5EDE7] dark:border-[#132A20] animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="p-4 border-b border-[#E5EDE7] dark:border-[#132A20] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#075C3B] dark:text-[#34D399]" />
                <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">
                  {checkoutStep === 'cart' && 'Direct Farm Harvest Bag'}
                  {checkoutStep === 'checkout' && 'Checkout & Delivery Info'}
                  {checkoutStep === 'confirmed' && 'Order Confirmed'}
                </h3>
              </div>
              <button
                onClick={() => setIsCartOpen(false)}
                className="p-1 rounded-lg text-[#7A9988] hover:text-[#1E2923] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content Body */}
            <div className="p-5 flex-1 overflow-y-auto">
              {checkoutStep === 'cart' && (
                <>
                  {cart.length === 0 ? (
                    <div className="text-center py-16 space-y-3">
                      <ShoppingBag className="w-12 h-12 text-[#7A9988] mx-auto opacity-40" />
                      <div className="font-bold text-sm text-[#1E2923] dark:text-white">
                        Your bag is empty
                      </div>
                      <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
                        Explore fresh produce from nearby farmers to start an order.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {cart.map((item) => (
                        <div
                          key={item.listingId}
                          className="bg-[#F4F7F5] dark:bg-[#0D221A] p-3 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] flex items-center gap-3"
                        >
                          <div className="w-12 h-12 rounded-lg overflow-hidden relative shrink-0">
                            <Image
                              src={item.imageUrl}
                              alt={item.name}
                              fill
                              className="object-cover"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-xs text-[#1E2923] dark:text-white truncate">
                              {item.name}
                            </div>
                            <div className="text-[10px] text-[#517663] dark:text-[#88B8A0]">
                              {item.farmerName}
                            </div>
                            <div className="text-xs font-bold text-[#075C3B] dark:text-[#34D399] mt-0.5">
                              ETB {item.pricePerUnit * item.quantity} (ETB {item.pricePerUnit}/{item.unit})
                            </div>
                          </div>

                          {/* Quantity stepper */}
                          <div className="flex items-center gap-1.5 bg-white dark:bg-[#07130D] p-1 rounded-lg border border-[#E5EDE7] dark:border-[#132A20]">
                            <button
                              onClick={() => updateCartQty(item.listingId, item.quantity - 1)}
                              className="p-1 text-[#517663] hover:text-black cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-bold px-1.5">{item.quantity}</span>
                            <button
                              onClick={() => updateCartQty(item.listingId, item.quantity + 1)}
                              className="p-1 text-[#517663] hover:text-black cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {checkoutStep === 'checkout' && (
                <form id="checkoutForm" onSubmit={handleConfirmOrder} className="space-y-4 text-xs">
                  <div>
                    <label className="block font-bold text-[#1E2923] dark:text-white mb-1">
                      Delivery Destination
                    </label>
                    <select
                      value={selectedAddressId}
                      onChange={(e) => setSelectedAddressId(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#0D221A] text-[#1E2923] dark:text-white"
                    >
                      {addresses.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}: {a.streetAddress}, {a.city}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-[#1E2923] dark:text-white mb-1">
                      Payment Method
                    </label>
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('CHAPA')}
                        className={`w-full p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          paymentMethod === 'CHAPA'
                            ? 'border-[#075C3B] bg-emerald-50 text-[#075C3B] dark:bg-emerald-950/60 dark:text-[#34D399]'
                            : 'border-[#E5EDE7] dark:border-[#132A20]'
                        }`}
                      >
                        <div className="font-bold">{t(buyerLanguage, 'checkout.payWithChapa')}</div>
                        <div className="text-[10px] text-[#517663] dark:text-[#88B8A0] mt-0.5">
                          {t(buyerLanguage, 'checkout.payWithChapaHint')}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('CASH_ON_DELIVERY')}
                        className={`w-full p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          paymentMethod === 'CASH_ON_DELIVERY'
                            ? 'border-[#075C3B] bg-emerald-50 text-[#075C3B] dark:bg-emerald-950/60 dark:text-[#34D399]'
                            : 'border-[#E5EDE7] dark:border-[#132A20]'
                        }`}
                      >
                        <div className="font-bold">{t(buyerLanguage, 'checkout.cod')}</div>
                        <div className="text-[10px] text-[#517663] dark:text-[#88B8A0] mt-0.5">
                          {t(buyerLanguage, 'checkout.codHint')}
                        </div>
                      </button>
                    </div>
                  </div>

                  {checkoutPreviewError && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                      {checkoutPreviewError}
                    </div>
                  )}

                  {addresses.length === 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                      <span>No saved delivery address yet.</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAddressId(null);
                          setIsAddressModalOpen(true);
                        }}
                        className="font-bold underline cursor-pointer shrink-0"
                      >
                        Add Address
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-[#1E2923] dark:text-white mb-1">
                      Special Delivery Notes (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={checkoutNotes}
                      onChange={(e) => setCheckoutNotes(e.target.value)}
                      placeholder="e.g. Call when outside compound gate"
                      className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#0D221A]"
                    />
                  </div>
                </form>
              )}

              {checkoutStep === 'confirmed' && (
                <div className="text-center py-12 space-y-4">
                  <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto ${
                    chapaInitError
                      ? 'bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400'
                      : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'
                  }`}>
                    {chapaInitError ? <AlertCircle className="w-8 h-8" /> : <CheckCircle2 className="w-8 h-8" />}
                  </div>
                  <h3 className="font-bold text-lg text-[#1E2923] dark:text-white">
                    {chapaInitError ? 'Order Saved — Payment Pending' : 'Order Placed Successfully!'}
                  </h3>
                  <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
                    Order reference: <strong>{confirmedOrderRef}</strong>.{' '}
                    {chapaInitError
                      ? chapaInitError
                      : 'Your order is recorded. Check My Orders for live status and updates.'}
                  </p>
                  {chapaInitError && pendingPaymentOrderId && (
                    <button
                      type="button"
                      disabled={isRetryingPayment}
                      onClick={() => handleRetryChapaOrder(pendingPaymentOrderId)}
                      className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      {isRetryingPayment ? 'Opening Chapa...' : t(buyerLanguage, 'checkout.retryPayment')}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setIsCartOpen(false);
                      setCheckoutStep('cart');
                      setChapaInitError(null);
                      setPendingPaymentOrderId(null);
                      setActiveTab('orders');
                    }}
                    className="px-5 py-2 bg-[#075C3B] text-white rounded-xl text-xs font-bold cursor-pointer"
                  >
                    View My Orders
                  </button>
                </div>
              )}
            </div>

            {/* Bottom Summary Bar */}
            {cart.length > 0 && checkoutStep !== 'confirmed' && (
              <div className="p-4 border-t border-[#E5EDE7] dark:border-[#132A20] space-y-3 bg-[#FAF8F5] dark:bg-[#0D221A]">
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#517663] dark:text-[#88B8A0]">
                    <span>Produce Subtotal:</span>
                    <span>ETB {cartCalculations.subtotal}</span>
                  </div>
                  <div className="flex justify-between text-[#517663] dark:text-[#88B8A0]">
                    <span>
                      {cartCalculations.fulfillmentType === 'INTERCITY_BULK'
                        ? 'Inter-City Fixed Freight:'
                        : 'Local Courier Delivery:'}
                    </span>
                    <span>
                      {loadingCheckoutPreview
                        ? '...'
                        : cartCalculations.deliveryFee !== null
                        ? `ETB ${cartCalculations.deliveryFee}`
                        : 'Quoted at checkout'}
                    </span>
                  </div>
                  {cartCalculations.isFulfillable === false && cartCalculations.unfulfillableReason && (
                    <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[11px] font-semibold">
                      {cartCalculations.unfulfillableReason}
                    </div>
                  )}
                  <div className="flex justify-between text-[#517663] dark:text-[#88B8A0]">
                    <span>Platform Fee (5%):</span>
                    <span>
                      {loadingCheckoutPreview
                        ? '...'
                        : cartCalculations.platformCommission !== null
                        ? `ETB ${cartCalculations.platformCommission}`
                        : 'Quoted at checkout'}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-[#075C3B] dark:text-[#34D399] pt-1 border-t border-[#E5EDE7] dark:border-[#132A20]">
                    <span>Total Amount:</span>
                    <span>
                      {loadingCheckoutPreview
                        ? '...'
                        : cartCalculations.total !== null
                        ? `ETB ${cartCalculations.total}`
                        : `ETB ${cartCalculations.subtotal} + quote`}
                    </span>
                  </div>
                </div>

                {checkoutStep === 'cart' ? (
                  <button
                    onClick={() => setCheckoutStep('checkout')}
                    disabled={cartCalculations.isFulfillable === false}
                    className="w-full py-2.5 rounded-xl bg-[#075C3B] hover:bg-[#05482D] disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Proceed to Delivery Info
                  </button>
                ) : (
                  <button
                    form="checkoutForm"
                    type="submit"
                    disabled={
                      isCheckingOut ||
                      loadingCheckoutPreview ||
                      !cartCalculations.quotationReady ||
                      Boolean(checkoutPreviewError) ||
                      cartCalculations.isFulfillable === false
                    }
                    className="w-full py-2.5 rounded-xl bg-[#075C3B] hover:bg-[#05482D] disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isCheckingOut ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {cartCalculations.total !== null
                            ? `Confirm Order (ETB ${cartCalculations.total})`
                            : 'Awaiting Quote...'}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── MODAL: DELIVERY TRACKING ───────────────────────────────── */}
      {trackingOrder && (
        <BuyerDeliveryTrackingModal
          trackingOrder={trackingOrder}
          orders={orders}
          copiedOtp={copiedOtp}
          setCopiedOtp={setCopiedOtp}
          isIncidentOpen={isIncidentOpen}
          setIsIncidentOpen={setIsIncidentOpen}
          incidentForm={incidentForm}
          setIncidentForm={setIncidentForm}
          isSubmittingIncident={isSubmittingIncident}
          onSubmitIncident={handleSubmitIncident}
          onClose={() => setTrackingOrder(null)}
          onOpenVerifyDeliveryModal={openVerifyDeliveryModal}
          onReportTarget={(target) => setReportTarget(target)}
        />
      )}

      {/* ─── MODAL: VERIFY DELIVERY & SCALE WEIGHT ─────────────────────── */}
      {verifyDeliveryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5EDE7] dark:border-[#132A20]">
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">
                  Verify Delivery: #{verifyDeliveryModal.orderNumber}
                </h3>
              </div>
              <button onClick={() => setVerifyDeliveryModal(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDeliveryVerification} className="space-y-4 text-xs">
              <div className="bg-amber-50/70 dark:bg-amber-950/30 p-3 rounded-xl border border-amber-200 dark:border-amber-800 space-y-1">
                <div className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  <span>Physical Cargo Inspection Protocol</span>
                </div>
                <p className="text-[11px] text-amber-800/80 dark:text-amber-400">
                  Measure the total net weight received at your gate scale before providing the OTP to the carrier driver.
                </p>
              </div>

              <div>
                <label className="block font-bold text-[#1E2923] dark:text-white mb-1">
                  Measured Scale Weight Received (kg)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={verifyForm.receivedQuantityKg}
                    onChange={(e) => setVerifyForm({ ...verifyForm, receivedQuantityKg: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                    className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D] font-mono font-bold"
                  />
                  <span className="absolute right-3 top-2.5 text-gray-400 font-bold">kg</span>
                </div>
                <div className="flex justify-between items-center mt-1 text-[11px] text-gray-500">
                  <span>Manifest Expected: {verifyDeliveryModal.expectedWeightKg} kg</span>
                  {verifyForm.receivedQuantityKg > 0 && verifyForm.receivedQuantityKg < verifyDeliveryModal.expectedWeightKg && (
                    <span className="font-bold text-red-600 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      Shortage: {(verifyDeliveryModal.expectedWeightKg - verifyForm.receivedQuantityKg).toFixed(1)} kg
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#1E2923] dark:text-white mb-1">
                  Produce & Packaging Condition
                </label>
                <select
                  value={verifyForm.cargoCondition}
                  onChange={(e) => setVerifyForm({ ...verifyForm, cargoCondition: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
                >
                  <option value="SATISFACTORY">Satisfactory - High Quality, Undamaged</option>
                  <option value="MINOR_DAMAGE">Minor Packaging Abrasion</option>
                  <option value="DAMAGED">Damaged Cargo (Auto-Dispute)</option>
                  <option value="SPOILED">Spoiled / Temperature Compromised (Auto-Dispute)</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-[#1E2923] dark:text-white">
                    6-Digit Carrier Release PIN
                  </label>
                  <button
                    type="button"
                    onClick={() => handleRefreshOtp(verifyDeliveryModal.orderId)}
                    className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Refresh Expired/Locked OTP
                  </button>
                </div>
                <input
                  type="text"
                  maxLength={6}
                  required
                  placeholder="e.g. 583921"
                  value={verifyDeliveryModal.otpCode}
                  onChange={(e) => setVerifyDeliveryModal({ ...verifyDeliveryModal, otpCode: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D] font-mono font-bold tracking-widest text-center text-base"
                />
              </div>

              <div>
                <label className="block font-bold text-[#1E2923] dark:text-white mb-1">
                  Scale / Shortage Photo Proof (Optional)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => handleUploadVerifyPhoto(e.target.files?.[0])}
                    className="text-[11px] file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-emerald-50 file:text-emerald-700 file:font-bold"
                  />
                  {uploadingVerifyPhoto && <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />}
                  {verifyForm.photoEvidenceUrl && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#1E2923] dark:text-white mb-1">
                  Receiving Inspector Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={verifyForm.buyerNotes}
                  onChange={(e) => setVerifyForm({ ...verifyForm, buyerNotes: e.target.value })}
                  placeholder="Notes regarding scale reading, driver seal number, or cargo quality..."
                  className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
                />
              </div>

              <label className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifyForm.raiseDispute}
                  onChange={(e) => setVerifyForm({ ...verifyForm, raiseDispute: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-rose-600 cursor-pointer"
                />
                <span className="text-[11px] text-rose-800 dark:text-rose-300 leading-snug">
                  <strong>Flag Cargo Dispute (Hold Carrier Settlement):</strong> Hold escrow payout for admin review even if measured shortage is under 0.5 kg.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5EDE7] dark:border-[#132A20]">
                <button
                  type="button"
                  onClick={() => setVerifyDeliveryModal(null)}
                  className="px-4 py-2 border rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingVerification}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmittingVerification ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Verify & Release Cargo</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: ADD ADDRESS ────────────────────────────────────── */}
      {isAddressModalOpen && (
        <BuyerAddAddressModal
          open={isAddressModalOpen}
          editingAddressId={editingAddressId}
          addressForm={addressForm}
          setAddressForm={setAddressForm}
          isDetectingAddressGps={isDetectingAddressGps}
          addressGpsStatus={addressGpsStatus}
          setAddressGpsStatus={setAddressGpsStatus}
          onDetectAddressLocation={handleDetectAddressLocation}
          onCreateAddress={handleCreateAddress}
          onClose={() => setIsAddressModalOpen(false)}
        />
      )}

      {/* ─── MODAL: SUPPORT & ISSUES ───────────────────────────────── */}
      {isSupportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-[#E5EDE7] dark:border-[#132A20]">
              <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">
                Contact AgriMarket Support
              </h3>
              <button onClick={() => setIsSupportOpen(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitSupport} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#517663] mb-1">Topic / Subject</label>
                <input
                  type="text"
                  required
                  value={supportForm.subject}
                  onChange={(e) => setSupportForm({ ...supportForm, subject: e.target.value })}
                  placeholder="e.g. Delivery delay inquiry or quality question"
                  className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#517663] mb-1">Category</label>
                <select
                  value={supportForm.category}
                  onChange={(e) => setSupportForm({ ...supportForm, category: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
                >
                  <option value="ORDER_ISSUE">Order / Delivery Issue</option>
                  <option value="PAYMENT_INQUIRY">Payment Verification</option>
                  <option value="PRODUCE_QUALITY">Produce Quality Feedback</option>
                  <option value="GENERAL">General Platform Inquiry</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-[#517663] mb-1">Related Order (Optional)</label>
                <select
                  value={supportForm.orderId}
                  onChange={(e) => setSupportForm({ ...supportForm, orderId: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
                >
                  <option value="">No specific order</option>
                  {orders.map((ord) => (
                    <option key={ord.id} value={ord.id}>
                      #{ord.orderNumber || ord.id.slice(-6).toUpperCase()} — {ord.status} (ETB {ord.totalAmount})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-[#517663] mb-1">Message</label>
                <textarea
                  rows={4}
                  required
                  value={supportForm.message}
                  onChange={(e) => setSupportForm({ ...supportForm, message: e.target.value })}
                  placeholder="Describe your request or issue..."
                  className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSupportOpen(false)}
                  className="px-4 py-2 border rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#075C3B] hover:bg-[#05482D] text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  Submit Inquiry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── DRAWER: NOTIFICATIONS ─────────────────────────────────── */}
      {isNotificationsOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white dark:bg-[#0A1A14] h-full shadow-2xl flex flex-col justify-between border-l border-[#E5EDE7] dark:border-[#132A20] animate-in slide-in-from-right duration-200">
            <div className="p-4 border-b border-[#E5EDE7] dark:border-[#132A20] flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">Notifications</h3>
              <button onClick={() => setIsNotificationsOpen(false)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 flex-1 overflow-y-auto space-y-3">
              {notifications.length === 0 ? (
                <div className="text-center py-12 text-xs text-[#7A9988]">
                  You have no notifications yet.
                </div>
              ) : notifications.map((notif) => (
                <button
                  type="button"
                  key={notif.id}
                  onClick={() => handleMarkNotificationRead(notif.id)}
                  className={`w-full text-left p-3 rounded-xl border text-xs space-y-1 transition-colors cursor-pointer ${notif.readAt
                    ? 'bg-gray-50/50 dark:bg-[#0D221A]/50 border-[#E5EDE7] dark:border-[#132A20]'
                    : 'bg-emerald-50/60 dark:bg-[#112D22] border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100/70'
                    }`}
                >
                  <div className="font-bold text-[#1E2923] dark:text-white flex items-center justify-between gap-2">
                    <span>{notif.title}</span>
                    <span className="text-[10px] text-[#7A9988] shrink-0">
                      {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#517663] dark:text-[#88B8A0]">{notif.message}</p>
                  {!notif.readAt && (
                    <span className="inline-block text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                      Tap to mark as read
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: ORDER FEEDBACK & SAFETY REPORTING ────────────────── */}
      {feedbackOrderId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" role="dialog" aria-modal="true">
          <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5EDE7] dark:border-[#132A20]">
              <div>
                <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">
                  Order Feedback, Ratings &amp; Safety
                </h3>
                <p className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                  Rate your farmer and delivery worker separately after delivery, or submit a private report.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFeedbackOrderId(null);
                  setFeedbackEligibility(null);
                }}
                aria-label="Close order feedback modal"
                className="p-1 cursor-pointer text-zinc-400 hover:text-zinc-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {feedbackLoading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#517663]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Checking rating &amp; report eligibility...</span>
              </div>
            ) : !feedbackEligibility ? (
              <p className="text-xs text-rose-600 py-4 text-center">
                Unable to load participants for this order right now.
              </p>
            ) : (
              <div className="space-y-4">
                {!feedbackEligibility.orderCompleted && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                    You can submit star ratings after your order is delivered. Private safety reports remain available anytime.
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[#517663] dark:text-[#88B8A0]">
                    Farmers in this Order
                  </div>
                  {feedbackEligibility.farmers.map((f) => (
                    <div
                      key={f.userId}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-[#FAFDFB] dark:bg-[#11241B]"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/farmers/${encodeURIComponent(f.userId)}`}
                          className="text-xs font-bold text-[#1E2923] dark:text-white hover:text-emerald-700 hover:underline"
                        >
                          {f.farmName}
                        </Link>
                        <div className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                          {f.fullName}
                          {f.existingRating && ` • Rated ${f.existingRating.rating}★`}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {feedbackEligibility.orderCompleted && (
                          <button
                            type="button"
                            onClick={() =>
                              setRatingTarget({
                                orderId: feedbackEligibility.orderId,
                                targetUserId: f.userId,
                                targetRole: 'FARMER',
                                targetName: f.farmName,
                                listingId: f.primaryListingId,
                                existingRating: f.existingRating,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                          >
                            {f.existingRating ? 'Edit Rating' : 'Rate Farmer'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setReportTarget({
                              targetType: 'FARMER',
                              targetId: f.userId,
                              targetLabel: f.farmName,
                              relatedOrderId: feedbackEligibility.orderId,
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 cursor-pointer"
                        >
                          Report
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {feedbackEligibility.deliveryWorker && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-[#517663] dark:text-[#88B8A0]">
                      Assigned Delivery Worker
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-[#FAFDFB] dark:bg-[#11241B]">
                      <div className="min-w-0">
                        <Link
                          href={`/workers/${encodeURIComponent(feedbackEligibility.deliveryWorker.userId)}`}
                          className="text-xs font-bold text-[#1E2923] dark:text-white hover:text-emerald-700 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{feedbackEligibility.deliveryWorker.fullName}</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                        <div className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                          {feedbackEligibility.deliveryWorker.vehicleType?.replace(/_/g, ' ') || 'Delivery Courier'}
                          {feedbackEligibility.deliveryWorker.existingRating &&
                            ` • Rated ${feedbackEligibility.deliveryWorker.existingRating.rating}★`}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {feedbackEligibility.deliveryWorker.deliveryCompleted && (
                          <button
                            type="button"
                            onClick={() =>
                              setRatingTarget({
                                orderId: feedbackEligibility.orderId,
                                targetUserId: feedbackEligibility.deliveryWorker!.userId,
                                targetRole: 'DELIVERY_WORKER',
                                targetName: feedbackEligibility.deliveryWorker!.fullName,
                                existingRating: feedbackEligibility.deliveryWorker!.existingRating,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                          >
                            {feedbackEligibility.deliveryWorker.existingRating ? 'Edit Rating' : 'Rate Driver'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setReportTarget({
                              targetType: 'DELIVERY_WORKER',
                              targetId: feedbackEligibility.deliveryWorker!.userId,
                              targetLabel: feedbackEligibility.deliveryWorker!.fullName,
                              relatedOrderId: feedbackEligibility.orderId,
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 cursor-pointer"
                        >
                          Report
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <RatingSubmissionForm
        open={Boolean(ratingTarget)}
        target={ratingTarget}
        onClose={() => setRatingTarget(null)}
        onSubmitted={() => {
          if (feedbackOrderId) openOrderFeedbackModal(feedbackOrderId);
        }}
      />

      <ReportDialog
        open={Boolean(reportTarget)}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
      />

      {cancelOrderTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" role="dialog" aria-modal="true">
          <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-[#E5EDE7] dark:border-[#132A20]">
              <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">
                Cancel Order {cancelOrderTarget.orderNumber ? `#${cancelOrderTarget.orderNumber}` : ''}
              </h3>
              <button
                type="button"
                onClick={() => setCancelOrderTarget(null)}
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={confirmCancelOrder} className="space-y-3 text-xs">
              <p className="text-[#517663] dark:text-[#88B8A0]">
                Reserved stock will be released immediately back to the farm. Only pre-transit orders can be cancelled.
              </p>
              <div>
                <label className="block font-bold text-[#517663] dark:text-[#88B8A0] mb-1">
                  Reason (Optional)
                </label>
                <textarea
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Changed delivery schedule or ordered wrong quantity"
                  className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelOrderTarget(null)}
                  className="px-4 py-2 border rounded-xl font-semibold cursor-pointer"
                >
                  Keep Order
                </button>
                <button
                  type="submit"
                  disabled={isCancellingOrder}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white rounded-xl font-bold cursor-pointer"
                >
                  {isCancellingOrder ? 'Cancelling...' : 'Confirm Cancellation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Native-style Mobile Bottom Tab Bar */}
      <BuyerBottomNav
        activeTab={activeTab === 'dashboard' ? 'overview' : activeTab}
        onSelectTab={(tab) => {
          if (tab === 'cart') {
            setIsCartOpen(true);
            return;
          }
          setActiveTab(tab === 'overview' ? 'dashboard' : tab);
        }}
        onOpenMenu={() => setSidebarOpen(true)}
        cartCount={totalCartCount}
        activeOrdersCount={orders.filter((o: any) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED').length}
      />
    </div>
  );
}

export default function BuyerDashboardPage(props: any) {
  return (
    <Suspense fallback={<DashboardScreenSkeleton />}>
      <BuyerDashboardContent {...props} />
    </Suspense>
  );
}
