'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ChevronDown,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  Tractor,
  X,
} from 'lucide-react';
import { AuthRequiredModal } from '@/components/auth/AuthRequiredModal';
import {
  VerifiedFarmerCard,
  VerifiedFarmerCardData,
} from '@/components/marketplace/VerifiedFarmerCard';
import { useAuth } from '@/context/AuthContext';
import { buyerApi } from '@/lib/buyerApi';

export interface VerifiedFarmersCityOption {
  id: string;
  name: string;
  latitude?: number;
  longitude?: number;
}

interface VerifiedFarmersProps {
  cities?: VerifiedFarmersCityOption[];
  initialFarmers?: VerifiedFarmerCardData[];
  userCoords?: { latitude: number; longitude: number } | null;
  onRequestLocation?: () => Promise<{ latitude: number; longitude: number } | null>;
}

function normalizeFarmerList(raw: unknown): VerifiedFarmerCardData[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const f = (item ?? {}) as Record<string, unknown>;
    const productsList = Array.isArray(f.productsList)
      ? (f.productsList as string[])
      : [];
    const productThumbnails = Array.isArray(f.productThumbnails)
      ? (f.productThumbnails as VerifiedFarmerCardData['productThumbnails'])
      : [];
    return {
      id: String(f.id || ''),
      name: String(f.name || 'Verified Farmer'),
      farmName: String(f.farmName || f.name || 'Verified Farm'),
      isVerified: f.isVerified !== false,
      locationName: String(f.locationName || 'Ethiopia'),
      distanceKm: typeof f.distanceKm === 'number' ? f.distanceKm : null,
      distanceDisplay:
        typeof f.distanceDisplay === 'string' ? f.distanceDisplay : null,
      distanceRangeDisplay:
        typeof f.distanceRangeDisplay === 'string' ? f.distanceRangeDisplay : null,
      rating: typeof f.rating === 'number' ? f.rating : 0,
      reviewsCount: Number(f.reviewsCount ?? 0),
      productsList,
      productThumbnails,
      activeProductsCount:
        typeof f.activeProductsCount === 'number'
          ? f.activeProductsCount
          : productsList.length,
      productsSummary:
        typeof f.productsSummary === 'string'
          ? f.productsSummary
          : productsList.length > 0
          ? productsList.join(', ')
          : 'No active produce listings',
      priceRangeDisplay: String(f.priceRangeDisplay || 'Price unavailable'),
      avatarUrl: typeof f.avatarUrl === 'string' ? f.avatarUrl : null,
    };
  });
}

export const VerifiedFarmers: React.FC<VerifiedFarmersProps> = ({
  cities = [],
  initialFarmers,
  userCoords,
  onRequestLocation,
}) => {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const [farmers, setFarmers] = useState<VerifiedFarmerCardData[]>(() =>
    initialFarmers ? initialFarmers : []
  );
  const [loading, setLoading] = useState(!initialFarmers);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    userCoords ? { lat: userCoords.latitude, lng: userCoords.longitude } : null
  );
  const [gpsStatus, setGpsStatus] = useState<string | null>(
    userCoords ? 'Showing distance ranges from your live location.' : null
  );
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authRedirectUrl, setAuthRedirectUrl] = useState('/farmers');
  const [roleNotice, setRoleNotice] = useState<string | null>(null);

  const loadFarmers = useCallback(
    async (customCoords?: { lat: number; lng: number } | null) => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await buyerApi.getNearbyFarmers(customCoords?.lat, customCoords?.lng);
        setFarmers(normalizeFarmerList(res?.data));
      } catch (err: unknown) {
        setFarmers([]);
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to load verified farmers from server.'
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (initialFarmers) return;
    if (userCoords) {
      const next = { lat: userCoords.latitude, lng: userCoords.longitude };
      setCoords(next);
      setGpsStatus('Showing distance ranges from your live location.');
      void loadFarmers(next);
      return;
    }
    void loadFarmers(null);
  }, [initialFarmers, loadFarmers, userCoords]);

  const cityOptions = useMemo(() => {
    const map = new Map<string, VerifiedFarmersCityOption>();
    for (const c of cities) {
      if (c?.name?.trim()) {
        map.set(c.name.trim().toLowerCase(), {
          id: c.id || c.name,
          name: c.name.trim(),
          latitude: c.latitude,
          longitude: c.longitude,
        });
      }
    }
    for (const f of farmers) {
      const loc = f.locationName?.trim();
      if (loc && loc.toLowerCase() !== 'ethiopia' && !map.has(loc.toLowerCase())) {
        map.set(loc.toLowerCase(), { id: loc, name: loc });
      }
    }
    return Array.from(map.values());
  }, [cities, farmers]);

  const handleCityChange = (cityValue: string) => {
    setSelectedCity(cityValue);
    if (coords) return;
    if (cityValue === 'all') {
      void loadFarmers(null);
      return;
    }
    const matched = cityOptions.find(
      (c) => c.name.toLowerCase() === cityValue.toLowerCase()
    );
    if (
      matched &&
      typeof matched.latitude === 'number' &&
      typeof matched.longitude === 'number'
    ) {
      void loadFarmers({ lat: matched.latitude, lng: matched.longitude });
    }
  };

  const handleNearMe = async () => {
    if (coords) {
      setCoords(null);
      setGpsStatus(null);
      void loadFarmers(null);
      return;
    }
    if (onRequestLocation) {
      setGpsStatus('Detecting your location...');
      const detected = await onRequestLocation();
      if (detected) {
        const next = { lat: detected.latitude, lng: detected.longitude };
        setCoords(next);
        setSelectedCity('all');
        setGpsStatus('Showing distance ranges from your live location.');
        void loadFarmers(next);
      } else {
        setGpsStatus('Location access is disabled. Please enable GPS to sort nearest farmers.');
      }
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('Location services are unavailable in this browser.');
      return;
    }
    setGpsStatus('Detecting your location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCoords(next);
        setSelectedCity('all');
        setGpsStatus('Showing distance ranges from your live location.');
        void loadFarmers(next);
      },
      () => {
        setGpsStatus('Location access declined. Showing verified farmers across Ethiopia.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleTalkWithFarmer = (farmer: VerifiedFarmerCardData, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthenticated || !user) {
      setAuthRedirectUrl(`/dashboard/buyer?tab=messages&farmerId=${farmer.id}`);
      setShowAuthModal(true);
      return;
    }
    if (user.role !== 'BUYER' && user.role !== 'ADMIN' && user.role !== 'SUPERADMIN') {
      setRoleNotice(
        `Direct farmer messaging requires a Customer (Buyer) account. You are signed in as ${user.role}.`
      );
      setTimeout(() => setRoleNotice(null), 4000);
      return;
    }
    router.push(`/dashboard/buyer?tab=messages&farmerId=${farmer.id}`);
  };

  const filteredFarmers = useMemo(() => {
    return farmers.filter((f) => {
      if (
        selectedCity !== 'all' &&
        f.locationName.toLowerCase() !== selectedCity.toLowerCase()
      ) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        f.name.toLowerCase().includes(q) ||
        f.farmName.toLowerCase().includes(q) ||
        f.locationName.toLowerCase().includes(q) ||
        (f.productsSummary || '').toLowerCase().includes(q)
      );
    });
  }, [farmers, selectedCity, searchQuery]);

  const displayedFarmers = filteredFarmers.slice(0, 4);

  return (
    <section
      id="farmers"
      aria-label="Verified Farmers Section"
      className="py-12 sm:py-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-[#EDF3EF] dark:border-[#1A3329] scroll-mt-20"
    >
      {roleNotice && (
        <div className="mb-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
          {roleNotice}
        </div>
      )}

      {/* Search & Location Filter Pill Bar */}
      <div className="rounded-3xl md:rounded-full bg-white dark:bg-[#0B1D15] border border-[#DCE7E0] dark:border-[#183829] p-2 sm:p-2.5 shadow-sm mb-7">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
          {/* Farmer Search Input */}
          <div className="relative flex-1 flex items-center">
            <Search className="w-4 h-4 text-[#638275] dark:text-[#7A9C8D] absolute left-4 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search farmers by name, farm name, city, or produce..."
              aria-label="Search farmers by name, farm name, city, or produce"
              className="w-full pl-11 pr-9 py-2.5 text-xs sm:text-sm bg-[#F8FAF8] dark:bg-[#091812] text-[#11382B] dark:text-[#F3FAF6] placeholder-[#638275] dark:placeholder-[#7A9C8D] rounded-full border border-[#E5EDE4] dark:border-[#193829] focus:outline-none focus:ring-2 focus:ring-[#075C3B] dark:focus:ring-[#10B981]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear farmer search"
                className="absolute right-3 p-1 text-[#638275] hover:text-[#11382B] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* City Selector Pill + Near Me Button */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative flex-1 md:flex-none">
              <MapPin className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedCity}
                onChange={(e) => handleCityChange(e.target.value)}
                aria-label="Select farmer city"
                className="w-full md:w-auto appearance-none pl-9 pr-8 py-2.5 text-xs font-bold rounded-full bg-[#F8FAF8] dark:bg-[#091812] text-[#11382B] dark:text-[#E8F7EE] border border-[#DCE7E0] dark:border-[#193829] focus:outline-none focus:ring-2 focus:ring-[#075C3B] dark:focus:ring-[#10B981] cursor-pointer"
              >
                <option value="all">All Cities</option>
                {cityOptions.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#638275] dark:text-[#7A9C8D] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <button
              type="button"
              onClick={handleNearMe}
              className={`px-4 py-2.5 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0 shadow-xs ${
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

      {gpsStatus && (
        <p className="text-[11px] text-[#4A675B] dark:text-[#88A89A] -mt-4 mb-5 px-2">
          {gpsStatus}
        </p>
      )}

      {/* Section Heading Row */}
      <div className="flex items-end justify-between gap-3 mb-6">
        <div className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className="w-1.5 h-10 sm:h-11 rounded-full bg-[#075C3B] dark:bg-[#10B981] shrink-0 mt-0.5"
          />
          <div>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-[#11382B] dark:text-white tracking-tight">
              Verified Farmers
            </h2>
            <p className="text-xs sm:text-sm text-[#4A675B] dark:text-[#88A89A] mt-0.5">
              Discover trusted farmers near you
            </p>
          </div>
        </div>

        <Link
          href="/farmers"
          className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#075C3B] dark:text-[#10B981] hover:underline shrink-0"
        >
          <span>View All Farmers</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 rounded-2xl bg-slate-100 dark:bg-[#0C2017] border border-[#E2EAE5] dark:border-[#193829] animate-pulse"
            />
          ))}
        </div>
      ) : loadError ? (
        <div className="p-8 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-center space-y-2.5">
          <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => void loadFarmers(coords)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#075C3B] dark:bg-[#10B981] text-white dark:text-[#042117] text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : displayedFarmers.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-[#0C2017] border border-[#E2EAE5] dark:border-[#193829] text-center space-y-2.5">
          <Tractor className="w-8 h-8 text-[#075C3B] dark:text-[#10B981] mx-auto opacity-80" />
          <p className="text-xs sm:text-sm font-bold text-[#11382B] dark:text-white">
            No verified farmers match your current filter
          </p>
          <p className="text-xs text-[#638275] dark:text-[#7A9C8D]">
            {searchQuery.trim() || selectedCity !== 'all'
              ? 'Try clearing your search query or choosing All Cities.'
              : 'Verified farmers will appear here as soon as onboarding approvals complete.'}
          </p>
          {(searchQuery.trim() || selectedCity !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCity('all');
                void loadFarmers(coords);
              }}
              className="px-4 py-1.5 rounded-full bg-[#075C3B] dark:bg-[#10B981] text-white dark:text-[#042117] text-xs font-bold cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {displayedFarmers.map((farmer) => (
            <VerifiedFarmerCard
              key={farmer.id}
              farmer={farmer}
              onCardClick={(f) => router.push(`/farmers/${f.id}`)}
              onTalkWithFarmer={handleTalkWithFarmer}
            />
          ))}
        </div>
      )}

      <AuthRequiredModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        redirectUrl={authRedirectUrl}
        title="Sign In to Message Farmers"
        message="Connect directly with verified growers to discuss produce harvests, wholesale quantities, and pickup availability."
      />
    </section>
  );
};
