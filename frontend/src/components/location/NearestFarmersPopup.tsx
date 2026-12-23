'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Compass,
  Loader2,
  MapPin,
  MessageSquare,
  Navigation,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { buyerApi } from '@/lib/buyerApi';
import { formatDistanceRangeKm } from '@/lib/distance';
import type {
  BrowserPermissionState,
  GeolocationCoordinates,
  GeolocationErrorState,
  GeolocationStatus,
} from '@/hooks/useGeolocation';
import type { VerifiedFarmerCardData } from '@/components/marketplace/VerifiedFarmerCard';
import { UserAvatar } from '@/components/ui/UserAvatar';

interface NearestFarmersPopupProps {
  coords: GeolocationCoordinates | null;
  status: GeolocationStatus;
  permissionState: BrowserPermissionState;
  error?: GeolocationErrorState | null;
  enablePromptOpen: boolean;
  nearestPopupOpen: boolean;
  onEnableLocation: () => void;
  onDismissEnablePrompt: () => void;
  onCloseNearestPopup: () => void;
  onBrowseNearestProducts?: () => void;
  onTalkWithFarmer?: (farmerId: string) => void;
}

export const NearestFarmersPopup: React.FC<NearestFarmersPopupProps> = ({
  coords,
  status,
  permissionState,
  error,
  enablePromptOpen,
  nearestPopupOpen,
  onEnableLocation,
  onDismissEnablePrompt,
  onCloseNearestPopup,
  onBrowseNearestProducts,
  onTalkWithFarmer,
}) => {
  const router = useRouter();
  const [nearestFarmers, setNearestFarmers] = useState<VerifiedFarmerCardData[]>([]);
  const [loadingFarmers, setLoadingFarmers] = useState(false);

  useEffect(() => {
    if (!coords || (!nearestPopupOpen && !enablePromptOpen)) return;
    let active = true;
    setLoadingFarmers(true);
    buyerApi
      .getNearbyFarmers(coords.latitude, coords.longitude)
      .then((res) => {
        if (!active) return;
        const list: Array<Record<string, unknown>> = Array.isArray(res?.data) ? res.data : [];
        setNearestFarmers(
          list.slice(0, 3).map((f) => ({
            id: String(f.id || ''),
            name: String(f.name || 'Verified Farmer'),
            farmName: String(f.farmName || f.name || 'Verified Farm'),
            isVerified: f.isVerified !== false,
            locationName: String(f.locationName || 'Ethiopia'),
            distanceKm: typeof f.distanceKm === 'number' ? f.distanceKm : null,
            distanceRangeDisplay: typeof f.distanceRangeDisplay === 'string' ? f.distanceRangeDisplay : null,
            rating: typeof f.rating === 'number' ? f.rating : 0,
            reviewsCount: Number(f.reviewsCount ?? 0),
            productsList: Array.isArray(f.productsList) ? (f.productsList as string[]) : [],
            productThumbnails: Array.isArray(f.productThumbnails)
              ? (f.productThumbnails as VerifiedFarmerCardData['productThumbnails'])
              : [],
            activeProductsCount: Number(f.activeProductsCount ?? 0),
            priceRangeDisplay: String(f.priceRangeDisplay || 'Price unavailable'),
            avatarUrl: typeof f.avatarUrl === 'string' ? f.avatarUrl : null,
          }))
        );
      })
      .catch(() => {
        if (active) setNearestFarmers([]);
      })
      .finally(() => {
        if (active) setLoadingFarmers(false);
      });
    return () => {
      active = false;
    };
  }, [coords, nearestPopupOpen, enablePromptOpen]);

  // 1. Prompt User to Enable Location when Location is NOT enabled yet
  if (enablePromptOpen && !coords) {
    const isDenied = permissionState === 'denied' || status === 'denied';
    const isRequesting = status === 'requesting';

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="enable-location-popup-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      >
        <div className="bg-white dark:bg-[#0D2118] rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-[#DCE7E0] dark:border-[#1E4130]">
          <div className="px-6 py-4 bg-[#075C3B] dark:bg-[#0A2E20] text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5 text-emerald-300" />
              </div>
              <div>
                <h3 id="enable-location-popup-title" className="text-sm sm:text-base font-extrabold">
                  Enable Your Location
                </h3>
                <p className="text-[11px] text-emerald-100">
                  Discover the nearest farmers &amp; faster delivery
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissEnablePrompt}
              aria-label="Close location prompt"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <p className="text-xs sm:text-sm text-[#3F6251] dark:text-[#A3C3B4] leading-relaxed">
              AgriMarket checks your current location to show the closest verified farmers first, display approximate delivery ranges, and match nearby delivery riders.
            </p>

            <div className="space-y-2.5 text-xs text-[#254435] dark:text-[#CBE6D7]">
              <div className="flex items-start gap-2.5">
                <Sprout className="w-4 h-4 text-[#075C3B] dark:text-[#10B981] shrink-0 mt-0.5" />
                <span>Instantly pop up verified farmers closest to your location.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-[#075C3B] dark:text-[#10B981] shrink-0 mt-0.5" />
                <span>Check delivery distance ranges and assign the nearest available rider.</span>
              </div>
            </div>

            {isDenied && (
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {error?.userFriendlyMessage ||
                    'Location access is blocked in your browser. Click the site settings icon in the address bar and allow Location.'}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onDismissEnablePrompt}
                className="px-4 py-2.5 rounded-full border border-[#DCE7E0] dark:border-[#1E4130] text-xs font-bold text-[#4A675B] dark:text-[#88A89A] hover:bg-[#F3F8F5] dark:hover:bg-[#133223] transition-colors cursor-pointer"
              >
                Not Now
              </button>
              <button
                type="button"
                disabled={isRequesting}
                onClick={onEnableLocation}
                className="flex-1 py-2.5 px-4 rounded-full bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer disabled:opacity-60"
              >
                {isRequesting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Locating...</span>
                  </>
                ) : (
                  <>
                    <Navigation className="w-4 h-4" />
                    <span>{isDenied ? 'Retry Location' : 'Enable Location'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Pop Up Nearest Verified Farmers once Location is Enabled
  if (nearestPopupOpen && coords) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="nearest-farmers-popup-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      >
        <div className="bg-white dark:bg-[#0D2118] rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-[#DCE7E0] dark:border-[#1E4130] flex flex-col max-h-[88vh]">
          <div className="px-6 py-4 bg-[#075C3B] dark:bg-[#0A2E20] text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5 text-emerald-300" />
              </div>
              <div>
                <h3 id="nearest-farmers-popup-title" className="text-sm sm:text-base font-extrabold">
                  Nearest Verified Farmers
                </h3>
                <p className="text-[11px] text-emerald-100">
                  Ranked closest to your current location
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseNearestPopup}
              aria-label="Close nearest farmers popup"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-3">
            {loadingFarmers ? (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-[#5B7A6C] dark:text-[#86A798]">
                <Loader2 className="w-6 h-6 animate-spin text-[#075C3B] dark:text-[#10B981]" />
                <span>Checking nearest verified farmers &amp; delivery coverage...</span>
              </div>
            ) : nearestFarmers.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#5B7A6C] dark:text-[#86A798]">
                No verified farmers were found near your area yet.
              </div>
            ) : (
              nearestFarmers.map((farmer) => {
                const distRange = formatDistanceRangeKm(
                  farmer.distanceKm,
                  farmer.distanceRangeDisplay
                );
                return (
                  <div
                    key={farmer.id}
                    onClick={() => {
                      onCloseNearestPopup();
                      router.push(`/farmers/${farmer.id}`);
                    }}
                    className="p-3.5 rounded-2xl bg-[#F8FAF9] dark:bg-[#0B1D15] border border-[#E2EAE5] dark:border-[#193829] hover:border-[#075C3B]/50 dark:hover:border-[#10B981]/50 transition-colors cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <UserAvatar
                        src={farmer.avatarUrl}
                        name={farmer.farmName || farmer.name}
                        size="md"
                        className="shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h4 className="font-extrabold text-xs sm:text-sm text-[#11382B] dark:text-white truncate">
                            {farmer.farmName}
                          </h4>
                          <ShieldCheck className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981] shrink-0" />
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5B7A6C] dark:text-[#86A798] mt-0.5">
                          <span className="font-semibold text-[#075C3B] dark:text-[#10B981]">
                            {distRange} · {farmer.locationName}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Star
                              className={`w-3 h-3 ${
                                farmer.reviewsCount > 0
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-zinc-300 dark:text-zinc-600'
                              }`}
                            />
                            {farmer.reviewsCount > 0
                              ? `${farmer.rating.toFixed(1)} (${farmer.reviewsCount})`
                              : 'No ratings yet'}
                          </span>
                        </div>
                        <div className="text-[11px] font-bold text-[#11382B] dark:text-[#D5E8DC] mt-0.5">
                          {farmer.priceRangeDisplay}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCloseNearestPopup();
                        if (onTalkWithFarmer) {
                          onTalkWithFarmer(farmer.id);
                        } else {
                          router.push(`/farmers/${farmer.id}`);
                        }
                      }}
                      className="px-3 py-1.5 rounded-full border border-[#075C3B] dark:border-[#10B981] text-[#075C3B] dark:text-[#E8F7EE] hover:bg-[#075C3B] hover:text-white dark:hover:bg-[#10B981] dark:hover:text-[#042117] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>Open</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="px-5 py-4 border-t border-[#E2EAE5] dark:border-[#193829] flex flex-wrap items-center justify-between gap-2 bg-[#F8FAF9] dark:bg-[#0A1912]">
            <button
              type="button"
              onClick={() => {
                onCloseNearestPopup();
                router.push('/farmers');
              }}
              className="px-4 py-2 rounded-full border border-[#075C3B] dark:border-[#10B981] text-[#075C3B] dark:text-[#10B981] text-xs font-bold hover:bg-[#E8F5E9] dark:hover:bg-[#133223] cursor-pointer transition-colors"
            >
              All Nearby Farmers
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseNearestPopup();
                if (onBrowseNearestProducts) {
                  onBrowseNearestProducts();
                } else {
                  router.push('/products');
                }
              }}
              className="px-4 py-2 rounded-full bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>Shop Nearest Produce</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
