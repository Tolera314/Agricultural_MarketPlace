'use client';

import React, { useState } from 'react';
import {
  Check,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Sprout,
  Star,
} from 'lucide-react';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { SmartImage } from '@/components/ui/SmartImage';
import { formatDistanceRangeKm } from '@/lib/distance';

export interface FarmerThumbnailItem {
  id: string;
  name: string;
  imageUrl?: string | null;
}

export interface VerifiedFarmerCardData {
  id: string;
  name: string;
  farmName: string;
  isVerified?: boolean;
  locationName: string;
  distanceKm?: number | null;
  distanceDisplay?: string | null;
  distanceRangeDisplay?: string | null;
  rating: number;
  reviewsCount: number;
  productsList: string[];
  productThumbnails?: FarmerThumbnailItem[];
  activeProductsCount?: number;
  productsSummary?: string;
  priceRangeDisplay: string;
  avatarUrl?: string | null;
}

interface VerifiedFarmerCardProps {
  farmer: VerifiedFarmerCardData;
  onCardClick: (farmer: VerifiedFarmerCardData) => void;
  onTalkWithFarmer: (farmer: VerifiedFarmerCardData, e: React.MouseEvent) => void;
}

const FarmerProductThumb: React.FC<{ item: FarmerThumbnailItem }> = ({ item }) => {
  const [failed, setFailed] = useState(false);

  if (!item.imageUrl || failed) {
    return (
      <div
        title={item.name}
        className="w-9 h-9 rounded-lg bg-[#E8F5E9] dark:bg-[#133223] border border-[#D4E4DA] dark:border-[#1E4433] flex items-center justify-center text-[#075C3B] dark:text-[#10B981] shrink-0"
      >
        <Sprout className="w-4 h-4" />
      </div>
    );
  }

  return (
    <SmartImage
      src={item.imageUrl}
      alt={item.name}
      title={item.name}
      width={36}
      height={36}
      onError={() => setFailed(true)}
      className="w-9 h-9 rounded-lg object-cover border border-[#DCE7E0] dark:border-[#1E4433] shrink-0 bg-slate-100 dark:bg-[#0D2419]"
      loading="lazy"
    />
  );
};

export const VerifiedFarmerCard: React.FC<VerifiedFarmerCardProps> = ({
  farmer,
  onCardClick,
  onTalkWithFarmer,
}) => {
  const distanceLabel = formatDistanceRangeKm(
    farmer.distanceKm,
    farmer.distanceRangeDisplay
  );
  const thumbnails = Array.isArray(farmer.productThumbnails)
    ? farmer.productThumbnails
    : [];
  const totalProduceCount =
    farmer.activeProductsCount ??
    (farmer.productsList.length > 0 ? farmer.productsList.length : thumbnails.length);
  const remainingCount = Math.max(0, totalProduceCount - 3);
  const hasPrice =
    farmer.priceRangeDisplay &&
    farmer.priceRangeDisplay.toLowerCase() !== 'price unavailable';
  const showVerified = farmer.isVerified !== false;

  return (
    <div
      onClick={() => onCardClick(farmer)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onCardClick(farmer);
        }
      }}
      className="group bg-white dark:bg-[#0C2017] rounded-2xl border border-[#E2EAE5] dark:border-[#193829] hover:border-[#075C3B]/45 dark:hover:border-[#10B981]/50 hover:shadow-lg dark:hover:shadow-[0_14px_34px_-12px_rgba(16,185,129,0.18)] transition-all duration-200 p-4 cursor-pointer flex flex-col justify-between gap-4"
    >
      {/* Top Row: Avatar + Farm Identity + Verified Pill */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="relative shrink-0">
            <UserAvatar
              src={farmer.avatarUrl}
              name={farmer.farmName || farmer.name}
              size="lg"
              className="w-12 h-12 rounded-full border border-emerald-500/25"
            />
            {showVerified && (
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#075C3B] dark:bg-[#10B981] text-white dark:text-[#042117] border-2 border-white dark:border-[#0C2017] flex items-center justify-center shadow-xs"
              >
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="font-extrabold text-sm text-[#11382B] dark:text-white group-hover:text-[#075C3B] dark:group-hover:text-[#10B981] transition-colors truncate">
              {farmer.farmName}
            </h3>

            <div className="flex items-center gap-1 text-[11px] text-[#5B7A6C] dark:text-[#86A798] mt-0.5 truncate">
              <MapPin className="w-3 h-3 text-[#075C3B] dark:text-[#10B981] shrink-0" />
              <span className="truncate">
                {distanceLabel} · {farmer.locationName}
              </span>
            </div>

            <div className="flex items-center gap-1 text-[11px] font-semibold mt-1">
              <Star
                className={`w-3.5 h-3.5 shrink-0 ${
                  farmer.reviewsCount > 0
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-zinc-300 dark:text-zinc-600'
                }`}
              />
              {farmer.reviewsCount > 0 ? (
                <>
                  <span className="text-[#11382B] dark:text-white font-bold">
                    {farmer.rating.toFixed(1)}
                  </span>
                  <span className="text-[#5B7A6C] dark:text-[#86A798] font-normal">
                    ({farmer.reviewsCount} {farmer.reviewsCount === 1 ? 'review' : 'reviews'})
                  </span>
                </>
              ) : (
                <span className="text-[#5B7A6C] dark:text-[#86A798] font-normal">
                  No ratings yet
                </span>
              )}
            </div>
          </div>
        </div>

        {showVerified && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E8F5E9] dark:bg-[#103826] text-[#075C3B] dark:text-[#34D399] border border-emerald-200/70 dark:border-emerald-700/50 text-[10px] font-bold shrink-0">
            <ShieldCheck className="w-3 h-3 shrink-0" />
            <span>Verified</span>
          </span>
        )}
      </div>

      {/* Bottom Row: Active Product Thumbnails + Price Range & Talk CTA */}
      <div className="flex items-end justify-between gap-2.5 pt-2 border-t border-[#F0F5F2] dark:border-[#143023]">
        <div className="flex items-center gap-1.5 min-w-0">
          {thumbnails.length > 0 ? (
            <>
              {thumbnails.slice(0, 3).map((thumb) => (
                <FarmerProductThumb key={thumb.id} item={thumb} />
              ))}
              {remainingCount > 0 && (
                <span className="h-9 min-w-[34px] px-1.5 rounded-lg bg-[#F1F6F3] dark:bg-[#143023] border border-[#DCE7E0] dark:border-[#214634] flex items-center justify-center text-[11px] font-bold text-[#11382B] dark:text-[#C8E6D5] shrink-0">
                  +{remainingCount}
                </span>
              )}
            </>
          ) : farmer.productsList.length > 0 ? (
            <div className="flex flex-wrap gap-1 min-w-0">
              {farmer.productsList.slice(0, 2).map((prodName, idx) => (
                <span
                  key={`${farmer.id}-p-${idx}`}
                  className="px-2 py-1 rounded-lg bg-[#F1F6F3] dark:bg-[#143023] text-[#11382B] dark:text-[#C8E6D5] border border-[#DCE7E0] dark:border-[#214634] text-[10px] font-semibold truncate max-w-[90px]"
                >
                  {prodName}
                </span>
              ))}
              {farmer.productsList.length > 2 && (
                <span className="px-1.5 py-1 rounded-lg bg-[#E8F5E9] dark:bg-[#163327] text-[#075C3B] dark:text-[#34D399] text-[10px] font-bold shrink-0">
                  +{farmer.productsList.length - 2}
                </span>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-[#638275] dark:text-[#7A9C8D] truncate">
              No active harvests
            </span>
          )}
        </div>

        <div className="flex flex-col items-end gap-2 shrink-0">
          <span
            className={`text-xs font-extrabold whitespace-nowrap ${
              hasPrice
                ? 'text-[#075C3B] dark:text-[#10B981]'
                : 'text-[#638275] dark:text-[#7A9C8D] font-semibold'
            }`}
          >
            {farmer.priceRangeDisplay || 'Price unavailable'}
          </span>

          <button
            type="button"
            onClick={(e) => onTalkWithFarmer(farmer, e)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#075C3B]/75 dark:border-[#10B981]/65 text-[#075C3B] dark:text-[#E8F7EE] hover:bg-[#075C3B] hover:text-white dark:hover:bg-[#10B981] dark:hover:text-[#042117] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <MessageSquare className="w-3 h-3 shrink-0" />
            <span>Talk with Farmer</span>
          </button>
        </div>
      </div>
    </div>
  );
};
