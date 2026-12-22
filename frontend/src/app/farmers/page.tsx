'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Tractor,
  MapPin,
  Star,
  Search,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  ShoppingBag,
  ExternalLink,
  MessageSquare,
} from 'lucide-react';
import { Header, Footer } from '@/components/layout';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { AuthRequiredModal } from '@/components/auth/AuthRequiredModal';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { buyerApi } from '@/lib/buyerApi';

interface DisplayFarmer {
  id: string;
  name: string;
  farmName: string;
  locationName: string;
  distanceKm: number;
  distanceDisplay: string;
  rating: number;
  reviewsCount: number;
  productsSummary: string;
  priceRangeDisplay: string;
  avatarUrl: string;
}

export default function FarmersDirectoryPage() {
  const router = useRouter();
  const { isCartDrawerOpen, setIsCartDrawerOpen, cart, updateQuantity, removeItem, clearCart } = useCart();

  const { user, isAuthenticated } = useAuth();
  const [farmers, setFarmers] = useState<DisplayFarmer[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Authentication required modal for guests initiating chats
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authRedirectUrl, setAuthRedirectUrl] = useState<string>('/farmers');
  const [roleNotice, setRoleNotice] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const handleTalkWithFarmer = (farmer: DisplayFarmer, e: React.MouseEvent) => {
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
          name: f.name || 'Local Farmer',
          farmName: f.farmName || f.name || 'Family Farm',
          locationName: f.locationName || 'Ethiopia',
          distanceKm: f.distanceKm ?? 0,
          distanceDisplay: f.distanceDisplay || `${f.distanceKm ?? 0} km`,
          rating: typeof f.rating === 'number' ? f.rating : 0,
          reviewsCount: f.reviewsCount ?? 0,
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
    loadFarmers();
  }, []);

  const handleToggleGps = () => {
    if (coords) {
      setCoords(null);
      setGpsStatus(null);
      loadFarmers(null);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('GPS is unavailable in this browser.');
      return;
    }
    setGpsStatus('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCoords(next);
        setGpsStatus('Ranked from your GPS location');
        loadFarmers(next);
      },
      () => {
        setGpsStatus('Location permission denied. Using default market center.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const filteredFarmers = farmers.filter((f) => {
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

        {/* Search Bar */}
        <div className="bg-white dark:bg-[#11221C] rounded-2xl border border-[#E2EAE5] dark:border-[#1E3A2F] p-4 sm:p-5 mb-8 shadow-xs space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#638275] dark:text-[#7A9C8D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search farmers by name, farm name, or produce..."
                className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
              />
            </div>
            <button
              type="button"
              onClick={handleToggleGps}
              className={`px-3.5 py-2.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                coords
                  ? 'border-[#2E7D32] bg-[#E8F5E9] dark:bg-[#163327] text-[#173F35] dark:text-[#34D399]'
                  : 'border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#FAF8F5] dark:bg-[#0B1512] text-[#173F35] dark:text-[#34D399] hover:bg-[#E8F5E9] dark:hover:bg-[#163327]'
              }`}
            >
              {coords ? 'GPS Active (Clear)' : 'Near Me (Use GPS)'}
            </button>
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="px-3 py-2 text-xs text-[#638275] hover:text-[#11382B] dark:hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          {gpsStatus && <p className="text-[11px] text-[#4A675B] dark:text-[#88A89A]">{gpsStatus}</p>}
        </div>

        {/* Nearest-First Ranking Indicator */}
        <div className="flex items-center justify-between text-xs text-[#638275] dark:text-[#7A9C8D] mb-5">
          <span>
            Ranked by <strong className="font-semibold text-[#11382B] dark:text-[#EDF7F1]">Proximity (Nearest First)</strong> from your market zone
          </span>
          <span className="flex items-center gap-1 text-[#2E7D32] dark:text-[#34D399]">
            <ShieldCheck className="w-3.5 h-3.5" />
            Verified Identity &amp; Land Ownership
          </span>
        </div>

        {/* Farmers Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-52 rounded-2xl bg-slate-100 dark:bg-[#11221C] animate-pulse border border-[#E2EAE5] dark:border-[#1E3A2F]" />
            ))}
          </div>
        ) : error ? (
          <div className="text-center py-14 bg-white dark:bg-[#11221C] rounded-2xl border border-rose-200 dark:border-rose-800/50 space-y-3">
            <h3 className="font-bold text-rose-700 dark:text-rose-300 text-base">Unable to load verified farmers</h3>
            <p className="text-xs text-[#638275] dark:text-[#7A9C8D] max-w-sm mx-auto">{error}</p>
            <button
              onClick={() => loadFarmers()}
              className="px-4 py-2 rounded-xl bg-[#2E7D32] hover:bg-[#1B5E20] text-white text-xs font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : filteredFarmers.length === 0 ? (
          <div className="text-center py-14 bg-white dark:bg-[#11221C] rounded-2xl border border-[#E2EAE5] dark:border-[#1E3A2F] space-y-2">
            <h3 className="font-bold text-[#11382B] dark:text-[#EDF7F1] text-base">No verified farmers found</h3>
            <p className="text-xs text-[#638275] dark:text-[#7A9C8D] max-w-sm mx-auto">
              {searchQuery.trim()
                ? 'Try clearing or adjusting your search query.'
                : 'No verified farmers are currently registered within your service area.'}
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredFarmers.map((farmer) => (
            <div
              key={farmer.id}
              onClick={() => router.push(`/farmers/${farmer.id}`)}
              className="group bg-white dark:bg-[#11221C] rounded-2xl border border-[#E2EAE5] dark:border-[#1E3A2F] hover:border-[#2E7D32]/50 dark:hover:border-[#34D399]/50 hover:shadow-lg transition-all p-5 cursor-pointer flex flex-col justify-between"
            >
              <div>
                {/* Farmer Info Header */}
                <div className="flex items-start gap-4">
                  <UserAvatar
                    src={farmer.avatarUrl}
                    name={farmer.name}
                    size="lg"
                    className="w-16 h-16 rounded-2xl shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-base text-[#11382B] dark:text-[#EDF7F1] group-hover:text-[#2E7D32] dark:group-hover:text-[#34D399] transition-colors truncate">
                        {farmer.farmName}
                      </h3>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2E7D32] dark:text-[#34D399] bg-[#E8F5E9] dark:bg-[#163327] px-2 py-0.5 rounded-full shrink-0">
                        <ShieldCheck className="w-3 h-3" />
                        Verified
                      </span>
                    </div>

                    <p className="text-xs text-[#638275] dark:text-[#7A9C8D] font-medium mt-0.5">
                      Operated by {farmer.name}
                    </p>

                    <div className="flex items-center gap-3 text-xs text-[#638275] dark:text-[#7A9C8D] mt-2">
                      <div className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#2E7D32] dark:text-[#34D399]" />
                        <span>{farmer.distanceDisplay}</span>
                        <span>•</span>
                        <span>{farmer.locationName}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[#2E7D32] dark:text-[#34D399] font-bold">
                        <Star className={`w-3.5 h-3.5 ${farmer.reviewsCount > 0 ? 'fill-amber-400 text-amber-400' : 'text-zinc-300 dark:text-zinc-600'}`} />
                        {farmer.reviewsCount > 0 ? (
                          <>
                            <span>{farmer.rating}</span>
                            <span className="text-[#89A398] dark:text-[#5F8372] font-normal">
                              ({farmer.reviewsCount})
                            </span>
                          </>
                        ) : (
                          <span className="text-[#89A398] dark:text-[#5F8372] font-normal">No ratings yet</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Produce Summary */}
                <div className="mt-4 pt-4 border-t border-[#F0F5F2] dark:border-[#1E3A2F] space-y-2">
                  <div className="text-xs">
                    <span className="font-bold text-[#11382B] dark:text-[#EDF7F1]">Active Harvests: </span>
                    <span className="text-[#4A675B] dark:text-[#88A89A]">{farmer.productsSummary}</span>
                  </div>
                  <div className="text-xs">
                    <span className="font-bold text-[#11382B] dark:text-[#EDF7F1]">Price Range: </span>
                    <span className="text-[#2E7D32] dark:text-[#34D399] font-semibold">{farmer.priceRangeDisplay}</span>
                  </div>
                </div>
              </div>

              {/* Action Button Bar */}
              <div className="mt-5 pt-3 border-t border-[#F0F5F2] dark:border-[#1E3A2F] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={(e) => handleTalkWithFarmer(farmer, e)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-[#2E7D32] dark:text-[#34D399] hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200/60 dark:border-emerald-800/60 text-xs font-bold transition-all cursor-pointer shadow-2xs"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Talk with Farmer</span>
                </button>
                <div className="flex items-center gap-1 text-xs font-semibold text-[#2E7D32] dark:text-[#34D399]">
                  <span>Explore Harvests</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            </div>
          ))}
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

