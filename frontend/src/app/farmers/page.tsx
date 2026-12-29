'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Tractor,
  MapPin,
  Search,
  ShieldCheck,
  Navigation,
  ChevronDown,
  X,
} from 'lucide-react';
import { Header, Footer } from '@/components/layout';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { AuthRequiredModal } from '@/components/auth/AuthRequiredModal';
import { PaginationBar } from '@/components/ui/PaginationBar';
import {
  VerifiedFarmerCard,
  VerifiedFarmerCardData,
} from '@/components/marketplace/VerifiedFarmerCard';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { buyerApi } from '@/lib/buyerApi';
import { useAutoLocation } from '@/hooks/useAutoLocation';

interface DisplayFarmer extends VerifiedFarmerCardData {
  distanceDisplay: string;
  productsSummary: string;
}

export default function FarmersDirectoryPage() {
  const router = useRouter();
  const { isCartDrawerOpen, setIsCartDrawerOpen, cart, updateQuantity, removeItem, clearCart } = useCart();
  const autoGeo = useAutoLocation();

  const { user, isAuthenticated } = useAuth();
  const [farmers, setFarmers] = useState<DisplayFarmer[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Authentication required modal for guests initiating chats
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authRedirectUrl, setAuthRedirectUrl] = useState<string>('/farmers');
  const [roleNotice, setRoleNotice] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const FARMERS_PER_PAGE = 12;

  useEffect(() => {
    setPage(1);
  }, [searchQuery, selectedCity]);

  const handleTalkWithFarmer = (farmer: VerifiedFarmerCardData, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthenticated || !user) {
      setAuthRedirectUrl(`/dashboard/buyer?tab=messages&farmerId=${farmer.id}`);
      setShowAuthModal(true);
      return;
    }
    if (user.role !== 'BUYER' && user.role !== 'ADMIN' && user.role !== 'SUPERADMIN') {
      setRoleNotice(`Direct farmer messaging requires a Customer (Buyer) account. You are signed in as ${user.role}.`);
      setTimeout(() => setRoleNotice(null), 4000);
      return;
    }
    router.push(`/dashboard/buyer?tab=messages&farmerId=${farmer.id}`);
  };

  const loadFarmers = async (customCoords?: { lat: number; lng: number } | null) => {
    setIsLoading(true);
    setError(null);
    try {
      const targetCoords = customCoords === undefined ? coords : customCoords;
      const res = await buyerApi.getNearbyFarmers(targetCoords?.lat, targetCoords?.lng);
      if (res?.data && Array.isArray(res.data)) {
        const mapped: DisplayFarmer[] = res.data.map((f: any) => ({
          id: f.id,
          name: f.name || 'Verified Farmer',
          farmName: f.farmName || f.name || 'Verified Farm',
          isVerified: f.isVerified !== false,
          locationName: f.locationName || 'Ethiopia',
          distanceKm: Number(f.distanceKm ?? 0),
          distanceDisplay: f.distanceDisplay || `${f.distanceKm ?? 0} km`,
          distanceRangeDisplay: f.distanceRangeDisplay ?? null,
          rating: typeof f.rating === 'number' ? f.rating : 0,
          reviewsCount: Number(f.reviewsCount ?? 0),
          productsList: Array.isArray(f.productsList) ? f.productsList : [],
          productThumbnails: Array.isArray(f.productThumbnails) ? f.productThumbnails : [],
          activeProductsCount:
            typeof f.activeProductsCount === 'number'
              ? f.activeProductsCount
              : Array.isArray(f.productsList)
              ? f.productsList.length
              : 0,
          productsSummary: f.productsSummary || (Array.isArray(f.productsList) ? f.productsList.join(', ') : 'No active listings'),
          priceRangeDisplay: f.priceRangeDisplay || 'Price unavailable',
          avatarUrl: f.avatarUrl || '',
        }));
        setFarmers(mapped);
      } else {
        setFarmers([]);
      }
    } catch (err: any) {
      setFarmers([]);
      setError(err?.message || 'Unable to load verified farmers directory from database.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (autoGeo.coords) {
      const next = { lat: autoGeo.coords.latitude, lng: autoGeo.coords.longitude };
      setCoords(next);
      setGpsStatus('Ranked from your live GPS location');
      void loadFarmers(next);
      return;
    }
    void loadFarmers();
  }, [autoGeo.coords]);

  const handleToggleGps = async () => {
    if (coords) {
      setCoords(null);
      setGpsStatus(null);
      void loadFarmers(null);
      return;
    }
    setGpsStatus('Locating...');
    const detected = await autoGeo.requestAndEnableLocation();
    if (detected) {
      const next = { lat: detected.latitude, lng: detected.longitude };
      setCoords(next);
      setGpsStatus('Ranked from your GPS location');
      void loadFarmers(next);
    } else {
      setGpsStatus('Location access disabled. Please enable GPS to locate nearest farmers.');
    }
  };

  const cityCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    farmers.forEach((f) => {
      if (f.locationName) {
        counts.set(f.locationName, (counts.get(f.locationName) || 0) + 1);
      }
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [farmers]);

  const filteredFarmers = farmers.filter((f) => {
    if (selectedCity !== 'all' && f.locationName !== selectedCity) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      f.name.toLowerCase().includes(q) ||
      f.farmName.toLowerCase().includes(q) ||
      f.locationName.toLowerCase().includes(q) ||
      f.productsSummary.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#E8F7EE] flex flex-col font-sans transition-colors duration-200">
      {/* 1. Global Navigation Header */}
      <Header
        onOpenCart={() => setIsCartDrawerOpen(true)}
      />

      <div className="h-16 sm:h-20 shrink-0" aria-hidden="true" />

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {/* Page Hero Banner */}
        <div className="mb-8">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F5E9] dark:bg-[#163327] text-[#2E7D32] dark:text-[#34D399] text-xs font-semibold tracking-wide mb-3 border border-emerald-200/50 dark:border-emerald-800/40">
            <Tractor className="w-3.5 h-3.5 text-[#2E7D32] dark:text-[#34D399]" />
            <span>Verified Grower Directory</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold text-[#11382B] dark:text-[#EDF7F1] tracking-tight">
            Meet Verified Family Farmers
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-[#4A675B] dark:text-[#88A89A] max-w-2xl">
            Explore verified agricultural producers in your region. View farm practices, discover fresh harvests, and purchase direct without middleman markups.
          </p>
        </div>

        {/* Search & City Filter Bar */}
        <div className="rounded-3xl md:rounded-full bg-white dark:bg-[#0B1D15] border border-[#DCE7E0] dark:border-[#183829] p-2 sm:p-2.5 mb-6 shadow-sm">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
            <div className="relative flex-1 flex items-center">
              <Search className="w-4 h-4 text-[#638275] dark:text-[#7A9C8D] absolute left-4 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search farmers by name, farm name, city, or produce..."
                className="w-full pl-11 pr-9 py-2.5 text-xs sm:text-sm rounded-full border border-[#E5EDE4] dark:border-[#193829] bg-[#FAF8F5] dark:bg-[#091812] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-2 focus:ring-[#075C3B] dark:focus:ring-[#10B981]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 p-1 text-[#638275] hover:text-[#11382B] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {cityCounts.length > 0 && (
                <div className="relative flex-1 md:flex-none">
                  <MapPin className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={selectedCity}
                    onChange={(e) => setSelectedCity(e.target.value)}
                    aria-label="Filter by city"
                    className="w-full md:w-auto appearance-none pl-9 pr-8 py-2.5 text-xs font-bold rounded-full bg-[#FAF8F5] dark:bg-[#091812] text-[#11382B] dark:text-[#E8F7EE] border border-[#DCE7E0] dark:border-[#193829] focus:outline-none focus:ring-2 focus:ring-[#075C3B] dark:focus:ring-[#10B981] cursor-pointer"
                  >
                    <option value="all">All Cities</option>
                    {cityCounts.map(([city]) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[#638275] dark:text-[#7A9C8D] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              )}
              <button
                type="button"
                onClick={handleToggleGps}
                className={`px-4 py-2.5 text-xs font-bold rounded-full inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  coords
                    ? 'bg-[#05482E] ring-2 ring-[#10B981]/50 text-white dark:bg-[#10B981] dark:text-[#042117]'
                    : 'bg-[#075C3B] hover:bg-[#05482E] text-white dark:bg-[#10B981] dark:hover:bg-[#059669] dark:text-[#042117]'
                }`}
              >
                <span>{coords ? 'Near Me Active' : 'Near Me'}</span>
                <Navigation className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
        {gpsStatus && <p className="text-[11px] text-[#4A675B] dark:text-[#88A89A] -mt-3 mb-5 px-2">{gpsStatus}</p>}

        {/* Nearest-First Ranking Indicator */}
        <div className="flex items-center justify-between text-xs text-[#638275] dark:text-[#7A9C8D] mb-5">
          <span>
            Showing <strong className="font-semibold text-[#11382B] dark:text-[#EDF7F1]">{filteredFarmers.length}</strong> verified producer{filteredFarmers.length === 1 ? '' : 's'} sorted <strong className="font-semibold text-[#11382B] dark:text-[#EDF7F1]">Nearest First</strong>
          </span>
          <span className="flex items-center gap-1 text-[#075C3B] dark:text-[#10B981]">
            <ShieldCheck className="w-3.5 h-3.5" />
            Verified Identity &amp; Land Ownership
          </span>
        </div>

        {cityCounts.length > 1 && !isLoading && (
          <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6 scrollbar-none">
            <button
              type="button"
              onClick={() => setSelectedCity('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                selectedCity === 'all'
                  ? 'bg-[#075C3B] text-white dark:bg-[#10B981] dark:text-[#042117]'
                  : 'bg-white dark:bg-[#11221C] text-[#4A675B] dark:text-[#88A89A] border border-[#E2EAE5] dark:border-[#1E3A2F] hover:border-[#075C3B]/40'
              }`}
            >
              All Regions ({farmers.length})
            </button>
            {cityCounts.map(([city, count]) => {
              const active = selectedCity === city;
              return (
                <button
                  key={city}
                  type="button"
                  onClick={() => setSelectedCity(city)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#075C3B] text-white dark:bg-[#10B981] dark:text-[#042117]'
                      : 'bg-white dark:bg-[#11221C] text-[#4A675B] dark:text-[#88A89A] border border-[#E2EAE5] dark:border-[#1E3A2F] hover:border-[#075C3B]/40'
                  }`}
                >
                  {city} ({count})
                </button>
              );
            })}
          </div>
        )}

        {/* Farmers Grid */}
        {roleNotice && (
          <div className="mb-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            {roleNotice}
          </div>
        )}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-44 rounded-2xl bg-slate-100 dark:bg-[#0C2017] animate-pulse border border-[#E2EAE5] dark:border-[#193829]" />
            ))}
          </div>
        ) : error ? (
          <div className="text-center py-14 bg-white dark:bg-[#0C2017] rounded-2xl border border-rose-200 dark:border-rose-800/50 space-y-3">
            <h3 className="font-bold text-rose-700 dark:text-rose-300 text-base">Unable to load verified farmers</h3>
            <p className="text-xs text-[#638275] dark:text-[#7A9C8D] max-w-sm mx-auto">{error}</p>
            <button
              onClick={() => loadFarmers()}
              className="px-4 py-2 rounded-full bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : filteredFarmers.length === 0 ? (
          <div className="text-center py-14 bg-white dark:bg-[#0C2017] rounded-2xl border border-[#E2EAE5] dark:border-[#193829] space-y-2">
            <h3 className="font-bold text-[#11382B] dark:text-[#EDF7F1] text-base">No verified farmers found</h3>
            <p className="text-xs text-[#638275] dark:text-[#7A9C8D] max-w-sm mx-auto">
              {searchQuery.trim() || selectedCity !== 'all'
                ? 'Try clearing or adjusting your search query or city filter.'
                : 'No verified farmers are currently registered within your service area.'}
            </p>
          </div>
        ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredFarmers.slice((page - 1) * FARMERS_PER_PAGE, page * FARMERS_PER_PAGE).map((farmer) => (
              <VerifiedFarmerCard
                key={farmer.id}
                farmer={farmer}
                onCardClick={(f) => router.push(`/farmers/${f.id}`)}
                onTalkWithFarmer={handleTalkWithFarmer}
              />
            ))}
          </div>
          <div className="bg-white dark:bg-[#0C2017] rounded-2xl border border-[#E2EAE5] dark:border-[#193829] overflow-hidden">
            <PaginationBar
              page={page}
              totalPages={Math.max(1, Math.ceil(filteredFarmers.length / FARMERS_PER_PAGE))}
              totalItems={filteredFarmers.length}
              pageSize={FARMERS_PER_PAGE}
              loading={isLoading}
              itemLabel="farmers"
              onPageChange={setPage}
            />
          </div>
        </div>
        )}
      </main>

      {/* 2. Global Footer */}
      <Footer />

      {/* 3. Auth Modal for Guests */}
      <AuthRequiredModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        redirectUrl={authRedirectUrl}
        title="Sign In to Message Farmers"
        message="Connect directly with verified growers to discuss produce reservations, bulk orders, and harvest dates."
      />

      {/* 4. Global Cart Drawer */}
      <CartDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        items={cart}
        onUpdateQuantity={updateQuantity}
        onRemoveItem={removeItem}
        onClearCart={clearCart}
      />
    </div>
  );
}

