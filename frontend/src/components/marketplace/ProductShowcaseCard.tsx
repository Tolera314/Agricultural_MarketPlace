'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Box,
  ChevronDown,
  Heart,
  Leaf,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingCart,
  Star,
  Tractor,
  Truck,
  Zap,
} from 'lucide-react';
import { formatProductLocationRange } from '@/lib/distance';
import { SmartImage } from '@/components/ui/SmartImage';

export interface ProductShowcaseCardData {
  id: string;
  name: string;
  farmerId: string;
  farmerName: string;
  farmName: string;
  categoryName: string;
  categorySlug?: string | null;
  description?: string;
  pricePerUnit: number;
  unit: string;
  stockQuantity: number;
  qualityGrade?: string | null;
  harvestDate?: string | null;
  minOrderQty?: number | null;
  farmerVerified?: boolean;
  distanceKm?: number | null;
  distanceRangeDisplay?: string | null;
  rating: number;
  reviewsCount: number;
  imageUrl?: string | null;
  intercityEligible?: boolean;
  originCity?: string | null;
}

interface ProductShowcaseCardProps {
  product: ProductShowcaseCardData;
  isFavorite?: boolean;
  onCardClick: (product: ProductShowcaseCardData) => void;
  onAddToCart: (product: ProductShowcaseCardData, e: React.MouseEvent) => void;
  onBuyNow: (product: ProductShowcaseCardData, e: React.MouseEvent) => void;
  onToggleFavorite?: (productId: string, e: React.MouseEvent) => void;
}

export const ProductShowcaseCard: React.FC<ProductShowcaseCardProps> = ({
  product,
  isFavorite = false,
  onCardClick,
  onAddToCart,
  onBuyNow,
  onToggleFavorite,
}) => {
  const [showMoreInfo, setShowMoreInfo] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const locationRangeLabel = formatProductLocationRange({
    originCity: product.originCity,
    distanceKm: product.distanceKm,
    distanceRangeDisplay: product.distanceRangeDisplay,
  });

  const formattedHarvest =
    product.harvestDate && !Number.isNaN(Date.parse(product.harvestDate))
      ? new Date(product.harvestDate).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : null;

  const isVerifiedSeller = product.farmerVerified !== false;

  return (
    <div
      onClick={() => onCardClick(product)}
      role="article"
      className="group bg-white dark:bg-[#0B2016] rounded-2xl overflow-hidden border border-[#E2EAE5] dark:border-[#183829] hover:border-[#075C3B]/45 dark:hover:border-[#10B981]/50 hover:shadow-xl dark:hover:shadow-[0_16px_38px_-14px_rgba(16,185,129,0.2)] transition-all duration-200 cursor-pointer flex flex-col self-start w-full"
    >
      {/* Top Product Image Only (+ optional subtle Favorite action & curved wave seam) */}
      <div className="relative w-full h-44 sm:h-48 overflow-hidden bg-[#EEF4F0] dark:bg-[#0D281B] flex items-center justify-center">
        {!imgFailed && product.imageUrl && !product.imageUrl.startsWith('/images/') ? (
          <SmartImage
            src={product.imageUrl}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
            onError={() => setImgFailed(true)}
            className="object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1.5 text-[#075C3B]/45 dark:text-[#10B981]/50">
            <Package className="w-10 h-10" />
            <span className="text-[11px] font-semibold">Fresh Produce</span>
          </div>
        )}

        {onToggleFavorite && (
          <button
            type="button"
            onClick={(e) => onToggleFavorite(product.id, e)}
            aria-label={`Favorite ${product.name}`}
            className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[#0D2319]/65 hover:bg-[#0D2319]/85 backdrop-blur-md flex items-center justify-center border border-white/20 transition-colors text-white cursor-pointer"
          >
            <Heart
              className={`w-4 h-4 transition-colors ${
                isFavorite ? 'fill-red-500 text-red-500' : 'text-white'
              }`}
            />
          </button>
        )}

        {/* Signature Curved Wave Transition */}
        <svg
          aria-hidden="true"
          viewBox="0 0 400 32"
          preserveAspectRatio="none"
          className="pointer-events-none absolute -bottom-px inset-x-0 w-full h-6"
        >
          <path
            d="M0,18 Q105,3 215,15 T400,10 L400,32 L0,32 Z"
            className="fill-white dark:fill-[#0B2016]"
          />
        </svg>
      </div>

      {/* Body Content: Collapsed shows ONLY Title, Price per kg/unit, Chevron Toggle & Buttons */}
      <div className="px-4 pt-1.5 pb-4 space-y-2.5">
        <div className="flex items-start justify-between gap-2.5">
          <h3 className="font-extrabold text-base sm:text-[17px] text-[#11382B] dark:text-white group-hover:text-[#075C3B] dark:group-hover:text-[#10B981] transition-colors line-clamp-1">
            {product.name}
          </h3>

          <div className="text-right shrink-0">
            <div className="text-base sm:text-lg font-extrabold text-[#075C3B] dark:text-[#10B981] leading-none whitespace-nowrap">
              ETB {product.pricePerUnit.toLocaleString()}
              <span className="text-[11px] font-semibold text-[#638275] dark:text-[#86A798] ml-0.5">
                /{product.unit || 'kg'}
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons Row */}
        <div className="grid grid-cols-2 gap-2.5 pt-0.5">
          <button
            type="button"
            onClick={(e) => onAddToCart(product, e)}
            className="w-full py-2.5 px-3 rounded-full border border-[#075C3B] dark:border-[#10B981]/80 text-[#075C3B] dark:text-white hover:bg-[#E8F5E9] dark:hover:bg-[#133526] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
            <span>Add to Cart</span>
          </button>

          <button
            type="button"
            onClick={(e) => onBuyNow(product, e)}
            className="w-full py-2.5 px-3 rounded-full bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>Buy Now</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {/* Down Chevron Toggle for Secondary Details (Location range, Rating, Stock, Grower, Specs) */}
        <div className="pt-0.5 border-t border-[#ECF2EE] dark:border-[#143023]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowMoreInfo((prev) => !prev);
            }}
            aria-expanded={showMoreInfo}
            aria-label={showMoreInfo ? `Hide details for ${product.name}` : `Show details for ${product.name}`}
            className="w-full flex items-center justify-between pt-2 pb-0.5 px-1 rounded-lg text-[11px] font-bold text-[#075C3B] dark:text-[#34D399] hover:text-[#05482E] dark:hover:text-emerald-300 transition-colors cursor-pointer"
          >
            <span>{showMoreInfo ? 'Hide details' : 'Details'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                showMoreInfo ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showMoreInfo && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-2 rounded-xl p-3 bg-[#F4F8F5] dark:bg-[#0F2A1E] border border-[#DCE8E0] dark:border-[#1E4433] text-[11px] text-[#4A675B] dark:text-[#A4C3B4] space-y-2"
            >
              {/* Location Range (between bounds, never exact), Rating & Stock */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] text-[#537264] dark:text-[#96B7A7]">
                <span className="inline-flex items-center gap-1 font-medium">
                  <MapPin className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981] shrink-0" />
                  <span>{locationRangeLabel}</span>
                </span>

                <span className="inline-flex items-center gap-1 font-semibold">
                  <Star
                    className={`w-3.5 h-3.5 shrink-0 ${
                      product.reviewsCount > 0
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-zinc-300 dark:text-zinc-600'
                    }`}
                  />
                  {product.reviewsCount > 0 ? (
                    <>
                      <span className="text-[#11382B] dark:text-white font-bold">
                        {product.rating.toFixed(1)}
                      </span>
                      <span className="text-[#638275] dark:text-[#86A798] font-normal">
                        ({product.reviewsCount})
                      </span>
                    </>
                  ) : (
                    <span>No ratings yet</span>
                  )}
                </span>

                <span className="inline-flex items-center gap-1">
                  <Box className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981] shrink-0" />
                  <span>
                    Stock:{' '}
                    <strong className="text-[#11382B] dark:text-white font-bold">
                      {product.stockQuantity} {product.unit}
                    </strong>
                  </span>
                </span>
              </div>

              {/* Category + Verified Pill */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-[#0B2016] border border-[#DCE7E0] dark:border-[#1E4433] text-[#075C3B] dark:text-[#34D399] font-semibold">
                  <Leaf className="w-3 h-3" />
                  <span>{product.categoryName || 'Fresh Produce'}</span>
                </span>
                {isVerifiedSeller && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E8F5E9] dark:bg-[#103826] text-[#075C3B] dark:text-[#34D399] font-semibold">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Verified Farmer</span>
                  </span>
                )}
              </div>

              {/* Producer Link */}
              {product.farmerId ? (
                <Link
                  href={`/farmers/${product.farmerId}`}
                  className="flex items-center gap-1.5 font-bold text-[#075C3B] dark:text-[#34D399] hover:underline"
                >
                  <Tractor className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {product.farmName}
                    {product.farmerName && product.farmerName !== product.farmName
                      ? ` (${product.farmerName})`
                      : ''}
                  </span>
                </Link>
              ) : (
                <div className="flex items-center gap-1.5 font-bold text-[#11382B] dark:text-white">
                  <Tractor className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#34D399] shrink-0" />
                  <span className="truncate">{product.farmName || product.farmerName}</span>
                </div>
              )}

              {/* Specs */}
              <div className="flex flex-wrap gap-1.5">
                {product.qualityGrade && (
                  <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#0B2016] border border-[#DCE7E0] dark:border-[#1E4433] font-semibold text-[#11382B] dark:text-[#D9EFE2]">
                    Grade {product.qualityGrade}
                  </span>
                )}
                {formattedHarvest && (
                  <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#0B2016] border border-[#DCE7E0] dark:border-[#1E4433] font-medium">
                    Harvested {formattedHarvest}
                  </span>
                )}
                {typeof product.minOrderQty === 'number' && product.minOrderQty > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#0B2016] border border-[#DCE7E0] dark:border-[#1E4433] font-medium">
                    Min order: {product.minOrderQty} {product.unit}
                  </span>
                )}
                {product.intercityEligible && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8F5E9] dark:bg-[#103826] text-[#075C3B] dark:text-[#34D399] font-semibold">
                    <Truck className="w-3 h-3" />
                    Intercity Eligible
                  </span>
                )}
              </div>

              {product.description && product.description.trim().length > 0 && (
                <p className="leading-relaxed line-clamp-3 text-[#4A675B] dark:text-[#8FB09F]">
                  {product.description.trim()}
                </p>
              )}

              <div className="pt-0.5">
                <Link
                  href={`/products/${product.id}`}
                  className="inline-flex items-center gap-1 font-bold text-[#075C3B] dark:text-[#10B981] hover:underline"
                >
                  <span>View full product page</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
