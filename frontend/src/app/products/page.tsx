'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  ArrowUpDown,
  Check,
  RefreshCw,
  Sparkles,
  ShieldCheck,
  LayoutGrid,
  X,
} from 'lucide-react';
import { Header, Footer } from '@/components/layout';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { AuthRequiredModal } from '@/components/auth/AuthRequiredModal';
import { ProductShowcaseCard } from '@/components/marketplace/ProductShowcaseCard';
import { UrlSearchParamSync } from '@/components/ui/UrlSearchParamSync';
import { SmartImage } from '@/components/ui/SmartImage';
import { formatDistanceRangeKm } from '@/lib/distance';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { buyerApi } from '@/lib/buyerApi';
import { useAutoLocation } from '@/hooks/useAutoLocation';
import { Product } from '@/types';

interface DisplayCategory {
  id: string;
  name: string;
  slug: string;
  itemCount: number;
  image: string;
}

interface DisplayListing {
  id: string;
  name: string;
  farmerId: string;
  farmerName: string;
  farmName: string;
  categoryId: string;
  categoryName: string;
  categorySlug?: string | null;
  description: string;
  pricePerUnit: number;
  unit: string;
  stockQuantity: number;
  minOrderQty?: number | null;
  qualityGrade?: string;
  harvestDate?: string | null;
  farmerVerified?: boolean;
  distanceKm: number;
  distanceRangeDisplay?: string | null;
  distanceDisplay: string;
  rating: number;
  reviewsCount: number;
  imageUrl: string;
  intercityEligible?: boolean;
  originCity?: string;
}

export default function ProductsCatalogPage() {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();
  const { addToCart, isCartDrawerOpen, setIsCartDrawerOpen, cart, updateQuantity, removeItem, clearCart } = useCart();
  const autoGeo = useAutoLocation();

  const [products, setProducts] = useState<DisplayListing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const searchRequestSeqRef = React.useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'distance' | 'price_asc' | 'price_desc' | 'rating'>('distance');
  const [addedNotice, setAddedNotice] = useState<string | null>(null);
  const [categories, setCategories] = useState<DisplayCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const PAGE_SIZE = 24;

  // Reset pagination whenever filters change
  useEffect(() => {
    setPage(1);
  }, [debouncedSearchQuery, selectedCategory, minPrice, maxPrice, sortBy]);

  // Authentication Required Modal for Guest Purchases
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authRedirectUrl, setAuthRedirectUrl] = useState<string>('/products');
  const [roleNotice, setRoleNotice] = useState<string | null>(null);

  const loadCategories = React.useCallback(async () => {
    setCategoriesLoading(true);
    setCategoriesError(null);
    try {
      const res = await buyerApi.getCategories();
      if (res?.data && Array.isArray(res.data)) {
        setCategories(
          res.data.map((c: any) => ({
            id: c.id,
            name: c.name,
            slug: c.slug || c.id,
            itemCount: Number(c.itemCount ?? 0),
            image: c.image || '/images/cat_vegetables.jpg',
          }))
        );
      } else {
        setCategories([]);
      }
    } catch (err: any) {
      setCategoriesError(err?.message || 'Unable to load categories');
    } finally {
      setCategoriesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const handleSelectCategory = React.useCallback(
    (categoryValue: string) => {
      setSelectedCategory(categoryValue);
      if (typeof window !== 'undefined') {
        const matched = categories.find(
          (c) => c.id === categoryValue || c.slug === categoryValue
        );
        const urlParam = matched ? (matched.id === 'all' ? '' : matched.slug || matched.id) : categoryValue;
        const url = new URL(window.location.href);
        if (!urlParam || urlParam === 'all') {
          url.searchParams.delete('category');
        } else {
          url.searchParams.set('category', urlParam);
        }
        window.history.replaceState({}, '', url.pathname + url.search);
      }
    },
    [categories]
  );

  const handleUrlCategorySync = React.useCallback((rawCategory: string) => {
    if (rawCategory && rawCategory.trim()) {
      setSelectedCategory(rawCategory.trim());
    }
  }, []);

  const loadProducts = React.useCallback(async () => {
    const requestSeq = ++searchRequestSeqRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const parsedMin = minPrice.trim() !== '' && Number.isFinite(Number(minPrice)) ? Number(minPrice) : undefined;
      const parsedMax = maxPrice.trim() !== '' && Number.isFinite(Number(maxPrice)) ? Number(maxPrice) : undefined;
      const res = await buyerApi.searchProducts({
        search: debouncedSearchQuery || undefined,
        category: selectedCategory !== 'all' ? selectedCategory : undefined,
        minPrice: parsedMin,
        maxPrice: parsedMax,
        lat: coords?.lat,
        lng: coords?.lng,
        sortBy,
        page,
        limit: PAGE_SIZE,
      });
      if (requestSeq !== searchRequestSeqRef.current) return;

      if (res?.data && Array.isArray(res.data)) {
        setHasMore(res.data.length >= PAGE_SIZE);
        const mapped: DisplayListing[] = res.data.map((item: any) => {
          const dist = Number(item.distanceKm ?? 0);
          const rangeLabel = formatDistanceRangeKm(dist, item.distanceRangeDisplay);
          return {
            id: item.id,
            name: item.name || item.cropName || 'Farm Harvest',
            farmerId: item.farmerId,
            farmerName: item.farmerName || 'Verified Farmer',
            farmName: item.farmName || item.farmerName || 'Verified Farm',
            categoryId: item.categoryId || '',
            categoryName: item.categoryName || 'Produce',
            categorySlug: item.categorySlug ?? null,
            description: item.description || '',
            pricePerUnit: Number(item.pricePerUnit ?? item.price ?? 0),
            unit: item.unit || 'kg',
            stockQuantity: Number(item.availableStock ?? item.stockQuantity ?? 0),
            minOrderQty: typeof item.minOrderQty === 'number' ? item.minOrderQty : Number(item.minOrderQty || 1),
            qualityGrade: item.qualityGrade || 'A',
            harvestDate: item.harvestDate ?? null,
            farmerVerified: typeof item.farmerVerified === 'boolean' ? item.farmerVerified : true,
            distanceKm: dist,
            distanceRangeDisplay: rangeLabel,
            distanceDisplay: item.originCity ? `${item.originCity} (${rangeLabel})` : rangeLabel,
            rating: typeof item.rating === 'number' ? item.rating : 0,
            reviewsCount: Number(item.reviewsCount ?? 0),
            imageUrl:
              item.imageUrl ||
              (item.images && item.images[0]?.url) ||
              '/images/cat_vegetables.jpg',
            intercityEligible: !!item.intercityEligible,
            originCity: item.originCity,
          };
        });
        setProducts(mapped);
      } else {
        setProducts([]);
      }
    } catch (err: any) {
      if (requestSeq !== searchRequestSeqRef.current) return;
      setProducts([]);
      setError(err?.message || 'Unable to load farm products from marketplace server.');
    } finally {
      if (requestSeq === searchRequestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [debouncedSearchQuery, selectedCategory, minPrice, maxPrice, coords, sortBy, page]);

  useEffect(() => {
    if (autoGeo.coords) {
      setCoords({ lat: autoGeo.coords.latitude, lng: autoGeo.coords.longitude });
      setGpsStatus('Sorting by your live GPS position');
    }
  }, [autoGeo.coords]);

  const handleUseGps = async () => {
    if (coords) {
      setCoords(null);
      setGpsStatus(null);
      return;
    }
    setGpsStatus('Locating...');
    const detected = await autoGeo.requestAndEnableLocation();
    if (detected) {
      setCoords({ lat: detected.latitude, lng: detected.longitude });
      setGpsStatus('Sorting by your live GPS position');
    } else {
      setGpsStatus('Location access disabled. Enable GPS to rank closest produce first.');
    }
  };

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (!isAuthenticated || !user || (user.role !== 'BUYER' && user.role !== 'ADMIN' && user.role !== 'SUPERADMIN')) {
      setFavorites({});
      return;
    }
    buyerApi
      .getFavorites()
      .then((res) => {
        const list = Array.isArray(res?.data) ? res.data : [];
        const map: Record<string, boolean> = {};
        list.forEach((fav: any) => {
          const fid = fav.listingId || fav.id || fav.listing?.id;
          if (fid) map[fid] = true;
        });
        setFavorites(map);
      })
      .catch(() => {});
  }, [isAuthenticated, user]);

  const toggleFavorite = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthenticated || !user) {
      setAuthRedirectUrl('/dashboard/buyer?tab=favorites');
      setShowAuthModal(true);
      return;
    }
    if (user.role !== 'BUYER' && user.role !== 'ADMIN' && user.role !== 'SUPERADMIN') {
      return;
    }
    const prevVal = Boolean(favorites[id]);
    setFavorites((prev) => ({ ...prev, [id]: !prevVal }));
    try {
      const res = await buyerApi.toggleFavorite(id);
      const serverVal = res?.data?.isFavorited ?? res?.data?.isFavorite;
      if (typeof serverVal === 'boolean') {
        setFavorites((prev) => ({ ...prev, [id]: serverVal }));
      }
    } catch {
      setFavorites((prev) => ({ ...prev, [id]: prevVal }));
    }
  };

  // Convert DisplayListing to Product type for Cart
  const toProduct = (item: DisplayListing): Product => ({
    id: item.id,
    name: item.name,
    category: item.categorySlug || item.categoryName || 'produce',
    farmerId: item.farmerId,
    farmerName: item.farmerName,
    farmName: item.farmName,
    farmerLocation: `${item.distanceDisplay} away`,
    price: item.pricePerUnit,
    unit: item.unit,
    availableQty: item.stockQuantity,
    minimumOrder: 1,
    harvestDate: item.harvestDate
      ? new Date(item.harvestDate).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : 'Available Now',
    cultivationMethod: item.qualityGrade ? `Grade ${item.qualityGrade}` : 'Standard Harvest',
    originCity: item.originCity || '',
    isIntercityEligible: !!item.intercityEligible,
    image: item.imageUrl,
    description: item.description,
    storageNotes: 'Keep in ventilated produce crate.',
  });

  // Action: Add to Cart (Allows guests to prepare their cart)
  const handleAddToCart = (item: DisplayListing, e: React.MouseEvent) => {
    e.stopPropagation();
    addToCart(toProduct(item), 1);
    setAddedNotice(item.name);
    setTimeout(() => setAddedNotice(null), 2500);
  };

  // Action: Buy Now (Requires authentication before proceeding to order)
  const handleBuyNow = (item: DisplayListing, e: React.MouseEvent) => {
    e.stopPropagation();
    const prod = toProduct(item);

    // If guest: trigger authentication modal preserving the product purchase intent
    if (!isAuthenticated || !user) {
      setAuthRedirectUrl(`/dashboard/buyer?buyNow=${item.id}`);
      setShowAuthModal(true);
      return;
    }

    // Role check: Only buyers (or admins) can place orders
    if (user.role !== 'BUYER' && user.role !== 'ADMIN' && user.role !== 'SUPERADMIN') {
      setRoleNotice(`Ordering is restricted to Customer (Buyer) accounts. You are signed in as ${user.role}.`);
      setTimeout(() => setRoleNotice(null), 4000);
      return;
    }

    // Add product to cart and open checkout drawer immediately
    addToCart(prod, 1);
    setIsCartDrawerOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#E8F7EE] flex flex-col font-sans transition-colors duration-200">
      {/* 1. Global Navigation Header */}
      <Header
        onOpenCart={() => setIsCartDrawerOpen(true)}
      />

      {/* Spacer for fixed header */}
      <div className="h-16 sm:h-20 shrink-0" aria-hidden="true" />

      {/* Toast Notification */}
      {addedNotice && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#143D2D] dark:bg-[#10B981] text-white px-4 py-3 rounded-2xl shadow-xl text-xs sm:text-sm font-semibold flex items-center gap-2.5 animate-bounce">
          <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
          </div>
          <span>Added {addedNotice} to your cart</span>
        </div>
      )}

      {/* Role Notice Alert */}
      {roleNotice && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 bg-amber-600 text-white px-5 py-3 rounded-2xl shadow-xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <span>{roleNotice}</span>
        </div>
      )}

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <UrlSearchParamSync paramName="category" onSync={handleUrlCategorySync} />
        <UrlSearchParamSync paramName="search" onSync={setSearchQuery} />

        {/* Page Hero Banner */}
        <div className="mb-7">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F5E9] dark:bg-[#163327] text-[#075C3B] dark:text-[#10B981] text-xs font-semibold tracking-wide mb-3 border border-emerald-200/50 dark:border-emerald-800/40">
            <Sparkles className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981]" />
            <span>Direct Farm Catalog</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold text-[#11382B] dark:text-[#E8F7EE] tracking-tight">
            Fresh &amp; Direct Harvests
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-[#4A675B] dark:text-[#88A89A] max-w-2xl">
            Browse active harvests directly from verified Ethiopian family farmers. Unauthenticated visitors can freely explore produce, compare farm prices, and review seller profiles.
          </p>
        </div>

        {/* Search + Proximity + Sort Toolbar */}
        <div className="bg-white dark:bg-[#11221C] rounded-2xl border border-[#E2EAE5] dark:border-[#1E3A2F] p-4 sm:p-5 mb-6 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#638275] dark:text-[#7A9C8D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products by crop, farmer name, or description..."
                className="w-full pl-10 pr-14 py-2.5 text-xs sm:text-sm rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-2 focus:ring-[#075C3B] dark:focus:ring-[#10B981] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#638275] hover:text-[#11382B] dark:hover:text-[#F3FAF6] cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {/* GPS + Sort Controls */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={handleUseGps}
                className={`py-2.5 px-3.5 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                  coords
                    ? 'border-[#075C3B] bg-[#075C3B] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#042117]'
                    : 'border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#FAF8F5] dark:bg-[#0B1512] text-[#075C3B] dark:text-[#10B981] hover:bg-[#E8F5E9] dark:hover:bg-[#163327]'
                }`}
              >
                {coords ? 'GPS Active' : 'Near Me'}
              </button>
              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="w-4 h-4 text-[#638275] dark:text-[#7A9C8D]" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  aria-label="Sort harvests by"
                  className="py-2.5 px-3 text-xs sm:text-sm rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-2 focus:ring-[#075C3B] dark:focus:ring-[#10B981] cursor-pointer"
                >
                  <option value="distance">Nearest First</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="rating">Highest Rated</option>
                </select>
              </div>
            </div>
          </div>

          {gpsStatus && (
            <p className="text-[11px] text-[#4A675B] dark:text-[#88A89A]">{gpsStatus}</p>
          )}

          {/* Mobile (< md): Horizontal Category Strip + Compact Price Filter */}
          <div className="md:hidden space-y-3 pt-1">
            {categoriesLoading ? (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="h-8 w-24 rounded-full bg-slate-100 dark:bg-[#163327] animate-pulse shrink-0" />
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                {categories.map((cat) => {
                  const active =
                    selectedCategory === cat.id ||
                    (selectedCategory !== 'all' && cat.slug === selectedCategory);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleSelectCategory(cat.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        active
                          ? 'bg-[#075C3B] text-white dark:bg-[#10B981] dark:text-[#042117] shadow-xs'
                          : 'bg-[#FAF8F5] dark:bg-[#0B1512] text-[#4A675B] dark:text-[#88A89A] hover:bg-[#EAE6DF] dark:hover:bg-[#1A3329] border border-[#E5EDE4] dark:border-[#1E3A2F]'
                      }`}
                    >
                      <span>{cat.name}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                          active
                            ? 'bg-white/20 text-white dark:bg-black/15 dark:text-[#042117]'
                            : 'bg-[#E8F5E9] text-[#075C3B] dark:bg-[#163327] dark:text-[#10B981]'
                        }`}
                      >
                        {cat.itemCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                inputMode="decimal"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="Min ETB"
                aria-label="Minimum price ETB mobile"
                className="flex-1 py-2 px-3 text-xs rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-2 focus:ring-[#075C3B] dark:focus:ring-[#10B981]"
              />
              <span className="text-xs text-[#638275]">-</span>
              <input
                type="number"
                min={0}
                inputMode="decimal"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max ETB"
                aria-label="Maximum price ETB mobile"
                className="flex-1 py-2 px-3 text-xs rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-2 focus:ring-[#075C3B] dark:focus:ring-[#10B981]"
              />
            </div>
          </div>
        </div>

        {/* Desktop & Tablet Floating Vertical Category Card Rail + Catalog Layout */}
        <div className="grid grid-cols-1 md:grid-cols-[248px_minmax(0,1fr)] lg:grid-cols-[276px_minmax(0,1fr)] gap-6 items-start">
          {/* Floating Vertical Category Card Panel (Desktop & Tablet only, non-rigid sidebar style) */}
          <aside className="hidden md:block md:sticky md:top-24 bg-white dark:bg-[#11221C] rounded-2xl border border-[#E2EAE5] dark:border-[#1E3A2F] p-4 shadow-xs space-y-5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[#E8F5E9] dark:bg-[#163327] flex items-center justify-center text-[#075C3B] dark:text-[#10B981]">
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </div>
                  <h2 className="text-sm font-extrabold text-[#11382B] dark:text-[#E8F7EE]">
                    Categories
                  </h2>
                </div>
                {selectedCategory !== 'all' && (
                  <button
                    type="button"
                    onClick={() => handleSelectCategory('all')}
                    className="text-[11px] font-bold text-[#075C3B] dark:text-[#10B981] hover:underline cursor-pointer"
                  >
                    Show All
                  </button>
                )}
              </div>

              {categoriesLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-10 rounded-xl bg-slate-100 dark:bg-[#163327]/60 animate-pulse"
                    />
                  ))}
                </div>
              ) : categoriesError ? (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40 text-xs text-rose-700 dark:text-rose-300 space-y-2">
                  <p>{categoriesError}</p>
                  <button
                    type="button"
                    onClick={() => void loadCategories()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#075C3B] dark:bg-[#10B981] text-white dark:text-[#042117] font-bold text-[11px] cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                </div>
              ) : categories.length === 0 ? (
                <p className="text-xs text-[#638275] dark:text-[#7A9C8D] py-2">
                  No categories available.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {categories.map((cat) => {
                    const active =
                      selectedCategory === cat.id ||
                      (selectedCategory !== 'all' && cat.slug === selectedCategory);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleSelectCategory(cat.id)}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-[#075C3B] text-white dark:bg-[#10B981] dark:text-[#042117] shadow-xs'
                            : 'text-[#253B30] dark:text-[#D5E8DC] hover:bg-[#F3F8F5] dark:hover:bg-[#163327]/70'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {cat.id === 'all' ? (
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                active
                                  ? 'bg-white/20 text-white dark:bg-black/15 dark:text-[#042117]'
                                  : 'bg-[#E8F5E9] text-[#075C3B] dark:bg-[#163327] dark:text-[#10B981]'
                              }`}
                            >
                              <LayoutGrid className="w-3.5 h-3.5" />
                            </div>
                          ) : (
                            <SmartImage
                              src={cat.image || '/images/cat_vegetables.jpg'}
                              alt={cat.name}
                              width={28}
                              height={28}
                              className="w-7 h-7 rounded-lg object-cover shrink-0 border border-black/5 dark:border-white/10"
                            />
                          )}
                          <span className="text-xs font-bold truncate">{cat.name}</span>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            active
                              ? 'bg-white/20 text-white dark:bg-black/15 dark:text-[#042117]'
                              : 'bg-[#E8F5E9] text-[#075C3B] dark:bg-[#163327] dark:text-[#10B981]'
                          }`}
                        >
                          {cat.itemCount}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-[#E2EAE5] dark:border-[#1E3A2F] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#11382B] dark:text-[#E8F7EE]">
                  Price Range (ETB)
                </span>
                {(minPrice || maxPrice) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMinPrice('');
                      setMaxPrice('');
                    }}
                    className="text-[11px] font-semibold text-[#075C3B] dark:text-[#10B981] hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  placeholder="Min ETB"
                  aria-label="Minimum price ETB"
                  className="w-full py-2 px-2.5 text-xs rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-2 focus:ring-[#075C3B] dark:focus:ring-[#10B981]"
                />
                <input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="Max ETB"
                  aria-label="Maximum price ETB"
                  className="w-full py-2 px-2.5 text-xs rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-2 focus:ring-[#075C3B] dark:focus:ring-[#10B981]"
                />
              </div>
            </div>
          </aside>

          {/* Main Product Catalog Column */}
          <div className="min-w-0">
            {/* Results Counter */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#638275] dark:text-[#7A9C8D] mb-4">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  Showing <strong className="font-semibold text-[#11382B] dark:text-[#EDF7F1]">{products.length}</strong> available farm harvests
                </span>
                {selectedCategory !== 'all' && (
                  <button
                    type="button"
                    onClick={() => handleSelectCategory('all')}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E8F5E9] dark:bg-[#163327] text-[#075C3B] dark:text-[#10B981] font-bold cursor-pointer hover:opacity-85"
                  >
                    <span>
                      {categories.find((c) => c.id === selectedCategory || c.slug === selectedCategory)?.name ||
                        selectedCategory}
                    </span>
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <span className="flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981]" />
                Direct from Ethiopian farmers
              </span>
            </div>

        {/* Products Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-80 rounded-2xl bg-slate-100 dark:bg-[#11221C] animate-pulse border border-[#E2EAE5] dark:border-[#1E3A2F]" />
            ))}
          </div>
        ) : error ? (
          <div className="text-center py-16 bg-white dark:bg-[#11221C] rounded-2xl border border-rose-200 dark:border-rose-800/50 space-y-3">
            <h3 className="font-bold text-rose-700 dark:text-rose-300 text-base">
              Unable to load marketplace products
            </h3>
            <p className="text-xs text-[#638275] dark:text-[#7A9C8D] max-w-sm mx-auto">
              {error}
            </p>
            <button
              onClick={loadProducts}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-[#11221C] rounded-2xl border border-[#E2EAE5] dark:border-[#1E3A2F] space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#E8F5E9] dark:bg-[#163327] text-[#2E7D32] dark:text-[#34D399] flex items-center justify-center mx-auto">
              <Search className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-[#11382B] dark:text-[#EDF7F1] text-base">
              No matching produce found
            </h3>
            <p className="text-xs text-[#638275] dark:text-[#7A9C8D] max-w-sm mx-auto">
              We couldn&apos;t find any active listings matching your filters. Try clearing your search or selecting a different category.
            </p>
            <button
              onClick={() => {
                setSearchQuery('');
                handleSelectCategory('all');
                setMinPrice('');
                setMaxPrice('');
                setSortBy('distance');
              }}
              className="mt-2 px-4 py-2 bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
            {products.map((item) => (
              <ProductShowcaseCard
                key={item.id}
                product={{
                  id: item.id,
                  name: item.name,
                  farmerId: item.farmerId,
                  farmerName: item.farmerName,
                  farmName: item.farmName,
                  categoryName: item.categoryName,
                  categorySlug: item.categorySlug,
                  description: item.description,
                  pricePerUnit: item.pricePerUnit,
                  unit: item.unit,
                  stockQuantity: item.stockQuantity,
                  qualityGrade: item.qualityGrade,
                  harvestDate: item.harvestDate,
                  minOrderQty: item.minOrderQty,
                  farmerVerified: item.farmerVerified,
                  distanceKm: item.distanceKm,
                  distanceRangeDisplay: item.distanceRangeDisplay,
                  rating: item.rating,
                  reviewsCount: item.reviewsCount,
                  imageUrl: item.imageUrl,
                  intercityEligible: item.intercityEligible,
                  originCity: item.originCity,
                }}
                isFavorite={!!favorites[item.id]}
                onCardClick={() => router.push(`/products/${item.id}`)}
                onAddToCart={(_, e) => handleAddToCart(item, e)}
                onBuyNow={(_, e) => handleBuyNow(item, e)}
                onToggleFavorite={toggleFavorite}
              />
            ))}
          </div>
          {(page > 1 || hasMore) && (
            <div className="mt-6 flex items-center justify-between gap-4 bg-white dark:bg-[#11221C] rounded-2xl border border-[#E2EAE5] dark:border-[#1E3A2F] px-4 py-3">
              <button
                type="button"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-4 py-2 rounded-xl border border-[#D4E2DA] dark:border-[#214536] text-xs font-bold text-[#11382B] dark:text-[#EDF7F1] disabled:opacity-40 hover:bg-[#F3F8F5] dark:hover:bg-[#163327] transition-colors cursor-pointer"
              >
                Previous Page
              </button>
              <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">
                Page {page}
              </span>
              <button
                type="button"
                disabled={!hasMore || isLoading}
                onClick={() => setPage((p) => p + 1)}
                className="px-4 py-2 rounded-xl bg-[#075C3B] dark:bg-[#10B981] text-white dark:text-[#042117] text-xs font-bold disabled:opacity-40 hover:opacity-90 transition-opacity cursor-pointer"
              >
                Next Page
              </button>
            </div>
          )}
          </>
        )}
          </div>
        </div>
      </main>

      {/* 2. Global Footer */}
      <Footer />

      {/* 3. Global Cart Drawer */}
      <CartDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        items={cart}
        onUpdateQuantity={updateQuantity}
        onRemoveItem={removeItem}
        onClearCart={clearCart}
      />

      {/* 4. Auth Required Modal for Guests on Purchase Actions */}
      <AuthRequiredModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        redirectUrl={authRedirectUrl}
      />
    </div>
  );
}

