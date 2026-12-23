'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  PlayCircle,
  Sparkles,
  Sprout,
  TrendingUp,
} from 'lucide-react';
import { MarketLocation, PublicTrendingProduct } from '@/types';

interface HeroProps {
  currentLocation?: MarketLocation | null;
  featuredMarketPrice?: PublicTrendingProduct | null;
  trendingProducts?: PublicTrendingProduct[];
  overviewLoading?: boolean;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onSelectSuggestion: (categoryOrTag: string) => void;
  onExploreClick: () => void;
  onStartSellingClick: () => void;
}

function formatTrendPrice(trend: PublicTrendingProduct): string {
  return trend.minPrice === trend.maxPrice
    ? `ETB ${trend.minPrice.toLocaleString()}`
    : `ETB ${trend.minPrice.toLocaleString()}–${trend.maxPrice.toLocaleString()}`;
}

interface HeroTrendCardProps {
  trends: PublicTrendingProduct[];
  activeIndex: number;
  outgoingIndex: number | null;
  slideDirection: 'next' | 'prev';
  fallbackCity: string;
  overviewLoading: boolean;
  onSelectIndex: (idx: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onHoverChange: (hovered: boolean) => void;
  onExploreTrend: (trend: PublicTrendingProduct | null) => void;
}

const TrendSlideBody: React.FC<{ trend: PublicTrendingProduct }> = ({ trend }) => (
  <div className="flex items-center justify-between gap-3 w-full">
    <div className="flex items-center gap-3 min-w-0 flex-1">
      {trend.imageUrl ? (
        <img
          src={trend.imageUrl}
          alt={trend.productName}
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover border border-emerald-500/25 shadow-xs shrink-0"
        />
      ) : (
        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-br from-[#075C3B] to-emerald-600 flex items-center justify-center text-white shadow-sm shrink-0">
          <Sprout className="w-5 h-5" />
        </div>
      )}

      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#111827] dark:text-white truncate">
          <span className="truncate">{trend.productName}</span>
          {trend.categoryName ? (
            <span className="text-[10px] font-medium text-[#4A675B] dark:text-[#88A89A] truncate">
              · {trend.categoryName}
            </span>
          ) : null}
        </div>
        <div className="text-sm sm:text-base font-extrabold text-[#075C3B] dark:text-[#10B981] whitespace-nowrap mt-0.5">
          {formatTrendPrice(trend)}
          <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            /{trend.unit}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold text-[#0F7638] dark:text-[#34D399] mt-0.5">
          <TrendingUp className="w-3 h-3 shrink-0" />
          <span>{trend.listingsCount} live</span>
          {typeof trend.orderCount === 'number' && trend.orderCount > 0 ? (
            <span className="text-gray-500 dark:text-gray-400">
              · {trend.orderCount} {trend.orderCount === 1 ? 'order' : 'orders'}
            </span>
          ) : trend.trendSignal ? (
            <span className="text-gray-500 dark:text-gray-400 truncate">· {trend.trendSignal}</span>
          ) : null}
        </div>
      </div>
    </div>

    {/* Visual Sparkline Accent */}
    <svg
      viewBox="0 0 72 32"
      className="w-16 h-8 shrink-0 hidden xs:block overflow-visible"
      aria-hidden="true"
    >
      <path
        d="M2 25 C 12 22, 16 14, 26 16 C 34 18, 40 9, 49 11 C 57 12, 62 5, 68 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="text-[#10B981]"
      />
      <circle cx="68" cy="4" r="3" className="fill-[#10B981]" />
    </svg>
  </div>
);

const PeekTrendCard: React.FC<{
  trend: PublicTrendingProduct;
  side: 'left' | 'right';
  onClick: () => void;
}> = ({ trend, side, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={`View ${trend.productName}`}
    className={`hidden sm:flex flex-col gap-1.5 w-32 p-2.5 rounded-2xl backdrop-blur-md bg-white/70 dark:bg-[#0D2118]/75 border border-white/80 dark:border-emerald-500/20 shadow-lg text-left transition-all duration-300 hover:opacity-100 hover:scale-95 cursor-pointer opacity-80 scale-90 shrink-0 absolute top-1/2 -translate-y-1/2 z-0 ${
      side === 'left' ? '-left-8 lg:-left-11' : '-right-8 lg:-right-11'
    }`}
  >
    <div className="flex items-center gap-1.5 min-w-0">
      {trend.imageUrl ? (
        <img
          src={trend.imageUrl}
          alt={trend.productName}
          className="w-7 h-7 rounded-lg object-cover shrink-0"
        />
      ) : (
        <div className="w-7 h-7 rounded-lg bg-[#075C3B]/15 flex items-center justify-center shrink-0">
          <Sprout className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981]" />
        </div>
      )}
      <span className="text-[11px] font-bold text-[#111827] dark:text-white truncate">
        {trend.productName}
      </span>
    </div>
    <div className="text-[11px] font-extrabold text-[#075C3B] dark:text-[#10B981] truncate">
      {formatTrendPrice(trend)}
      <span className="text-[9px] font-medium text-gray-500 dark:text-gray-400">/{trend.unit}</span>
    </div>
  </button>
);

const HeroTrendCard: React.FC<HeroTrendCardProps> = ({
  trends,
  activeIndex,
  outgoingIndex,
  slideDirection,
  fallbackCity,
  overviewLoading,
  onSelectIndex,
  onPrev,
  onNext,
  onHoverChange,
  onExploreTrend,
}) => {
  const safeIndex = trends.length > 0 ? activeIndex % trends.length : 0;
  const active = trends.length > 0 ? trends[safeIndex] : null;
  const outgoing =
    outgoingIndex !== null && trends[outgoingIndex] && outgoingIndex !== safeIndex
      ? trends[outgoingIndex]
      : null;

  const prevPeek =
    trends.length >= 2 ? trends[(safeIndex - 1 + trends.length) % trends.length] : null;
  const nextPeek =
    trends.length >= 3 ? trends[(safeIndex + 1) % trends.length] : null;

  const hasDemand = trends.some((t) => (t.orderCount ?? 0) > 0);
  const displayCity = active?.cityName || fallbackCity;

  return (
    <div
      className="relative w-full max-w-[360px] sm:max-w-[390px] xl:max-w-[410px] mx-auto"
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onHoverChange(true)}
      onBlur={() => onHoverChange(false)}
      role="region"
      aria-label="Live agricultural market price trends"
    >
      {/* Peeking Left & Right Adjacent Cards */}
      {prevPeek && (
        <PeekTrendCard
          trend={prevPeek}
          side="left"
          onClick={onPrev}
        />
      )}
      {nextPeek && (
        <PeekTrendCard
          trend={nextPeek}
          side="right"
          onClick={onNext}
        />
      )}

      {/* Center Frosted Glass Showcase Card */}
      <div className="market-price-card relative z-10 p-4 sm:p-5">
        {/* Card Header */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-[#E6F4EA] dark:bg-emerald-950/80 flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981]" />
            </div>
            <span className="text-xs sm:text-[13px] font-extrabold text-[#111827] dark:text-white truncate">
              {trends.length > 1
                ? hasDemand
                  ? 'Live Market Trends'
                  : 'Fresh Market Watch'
                : active
                ? 'Market Price (Live)'
                : 'Direct Harvest Catalog'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#075C3B] dark:bg-[#10B981] text-white dark:text-[#042419] text-[10px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 dark:bg-[#042419] animate-pulse" />
              <span>Live</span>
            </span>
            {trends.length > 1 && (
              <>
                <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 tabular-nums ml-0.5">
                  {safeIndex + 1}/{trends.length}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPrev();
                  }}
                  className="w-6 h-6 rounded-full border border-gray-200 dark:border-white/10 hover:bg-emerald-50 dark:hover:bg-white/10 flex items-center justify-center text-gray-600 dark:text-gray-300 transition-colors cursor-pointer"
                  aria-label="Previous trending product"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNext();
                  }}
                  className="w-6 h-6 rounded-full border border-gray-200 dark:border-white/10 hover:bg-emerald-50 dark:hover:bg-white/10 flex items-center justify-center text-gray-600 dark:text-gray-300 transition-colors cursor-pointer"
                  aria-label="Next trending product"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Inner Sliding Crop Showcase */}
        <button
          type="button"
          onClick={() => onExploreTrend(active)}
          className="w-full text-left rounded-xl bg-white/85 dark:bg-[#0A1A13]/85 border border-[#E5EDE4] dark:border-emerald-900/40 p-3 hover:border-[#075C3B]/40 dark:hover:border-[#10B981]/40 transition-colors cursor-pointer overflow-hidden relative block"
        >
          {overviewLoading && !active ? (
            <div className="flex items-center gap-3 py-1">
              <div className="w-12 h-12 rounded-xl bg-gray-200 dark:bg-gray-700 animate-pulse shrink-0" />
              <div className="space-y-1.5 flex-1 animate-pulse">
                <div className="h-3 w-24 bg-gray-200 dark:bg-gray-700 rounded" />
                <div className="h-4 w-32 bg-gray-200 dark:bg-gray-700 rounded" />
              </div>
            </div>
          ) : active ? (
            <div className="relative overflow-hidden min-h-[58px]">
              {outgoing && (
                <div
                  aria-hidden="true"
                  className={`absolute inset-0 ${
                    slideDirection === 'next' ? 'trend-slide-out-left' : 'trend-slide-out-right'
                  }`}
                >
                  <TrendSlideBody trend={outgoing} />
                </div>
              )}
              <div
                key={`${active.listingId}-${safeIndex}`}
                className={
                  outgoing
                    ? slideDirection === 'next'
                      ? 'trend-slide-in-right'
                      : 'trend-slide-in-left'
                    : undefined
                }
              >
                <TrendSlideBody trend={active} />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 py-1">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#075C3B] to-emerald-600 flex items-center justify-center text-white shadow-sm shrink-0">
                <Sprout className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                  Direct Farm Marketplace
                </div>
                <div className="text-sm font-extrabold text-[#111827] dark:text-white">
                  Verified Harvest Catalog
                </div>
              </div>
            </div>
          )}
        </button>

        {/* Pagination Dots */}
        {trends.length > 1 && (
          <div className="mt-2.5 flex items-center justify-center gap-1.5">
            {trends.slice(0, 6).map((item, idx) => {
              const isSelected = idx === safeIndex;
              return (
                <button
                  key={`${item.listingId}-dot-${idx}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectIndex(idx);
                  }}
                  aria-label={`View trend ${idx + 1}: ${item.productName}`}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    isSelected
                      ? 'w-5 bg-[#075C3B] dark:bg-[#10B981]'
                      : 'w-1.5 bg-gray-300 dark:bg-gray-600 hover:bg-emerald-400'
                  }`}
                />
              );
            })}
          </div>
        )}

        {/* Footer: Location + Explore CTA */}
        <div className="mt-2.5 pt-2 border-t border-[#E5EDE4]/80 dark:border-emerald-900/40 flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 gap-2">
          <span className="inline-flex items-center gap-1 truncate font-medium">
            <MapPin className="w-3 h-3 text-[#075C3B] dark:text-[#10B981] shrink-0" />
            <span className="truncate">{displayCity}</span>
          </span>
          <button
            type="button"
            onClick={() => onExploreTrend(active)}
            className="text-[#075C3B] dark:text-[#10B981] font-bold hover:underline cursor-pointer shrink-0"
          >
            Explore →
          </button>
        </div>
      </div>
    </div>
  );
};

export const Hero: React.FC<HeroProps> = ({
  currentLocation,
  featuredMarketPrice,
  trendingProducts,
  overviewLoading = false,
  onSelectSuggestion,
  onExploreClick,
}) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [outgoingIndex, setOutgoingIndex] = useState<number | null>(null);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev'>('next');
  const [paused, setPaused] = useState(false);
  const transitionTimerRef = useRef<number | null>(null);

  const trends = useMemo<PublicTrendingProduct[]>(() => {
    if (Array.isArray(trendingProducts) && trendingProducts.length > 0) {
      return trendingProducts;
    }
    return featuredMarketPrice ? [featuredMarketPrice] : [];
  }, [trendingProducts, featuredMarketPrice]);

  const goToIndex = useCallback(
    (nextIdx: number, direction: 'next' | 'prev') => {
      if (trends.length <= 1) return;
      const safeCurrent = activeIndex % trends.length;
      const normalizedNext = ((nextIdx % trends.length) + trends.length) % trends.length;
      if (normalizedNext === safeCurrent) return;

      if (transitionTimerRef.current) {
        window.clearTimeout(transitionTimerRef.current);
      }
      setOutgoingIndex(safeCurrent);
      setSlideDirection(direction);
      setActiveIndex(normalizedNext);
      transitionTimerRef.current = window.setTimeout(() => {
        setOutgoingIndex(null);
      }, 360);
    },
    [activeIndex, trends.length]
  );

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (trends.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      goToIndex(activeIndex + 1, 'next');
    }, 4200);
    return () => window.clearInterval(timer);
  }, [trends.length, paused, activeIndex, goToIndex]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const fallbackCity = currentLocation?.name || 'Ethiopia Marketplace';

  const handleMarketCardClick = (trend: PublicTrendingProduct | null) => {
    if (trend) {
      showToast(
        `${trend.productName} · ${formatTrendPrice(trend)}/${trend.unit} in ${trend.cityName || fallbackCity}`
      );
      onSelectSuggestion(trend.productName);
    } else {
      showToast(`Live marketplace · ${fallbackCity}`);
    }
    onExploreClick();
  };

  return (
    <>
      <style>{`
        /* ── Slide In / Out Animations for Multi-Product Trends ── */
        @keyframes trendSlideInRight {
          from {
            opacity: 0;
            transform: translateX(26px);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }
        @keyframes trendSlideOutLeft {
          from {
            opacity: 1;
            transform: translateX(0);
          }
          to {
            opacity: 0;
            transform: translateX(-26px);
          }
        }
        @keyframes trendSlideInLeft {
          from {
            opacity: 0;
            transform: translateX(-26px);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }
        @keyframes trendSlideOutRight {
          from {
            opacity: 1;
            transform: translateX(0);
          }
          to {
            opacity: 0;
            transform: translateX(26px);
          }
        }
        .trend-slide-in-right {
          animation: trendSlideInRight 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .trend-slide-out-left {
          animation: trendSlideOutLeft 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .trend-slide-in-left {
          animation: trendSlideInLeft 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .trend-slide-out-right {
          animation: trendSlideOutRight 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        /* ── Floating Frosted Glass Market Trends Container ── */
        .market-price-card {
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          background: rgba(255, 255, 255, 0.86);
          border: 1px solid rgba(255, 255, 255, 0.92);
          box-shadow: 0 20px 45px -12px rgba(7, 92, 59, 0.18), 0 8px 20px -6px rgba(0, 0, 0, 0.08);
          border-radius: 20px;
          pointer-events: auto;
          transition: transform 0.25s ease, box-shadow 0.25s ease;
        }
        .dark .market-price-card {
          background: rgba(13, 33, 24, 0.88);
          border: 1px solid rgba(16, 185, 129, 0.25);
          box-shadow: 0 20px 45px -12px rgba(0, 0, 0, 0.5);
        }
        .market-price-card:hover {
          transform: translateY(-2px);
        }
      `}</style>

      {/* Floating interactive toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-24 left-1/2 -translate-x-1/2 z-50 bg-[#075C3B] text-white text-xs sm:text-sm font-semibold px-4 py-2.5 rounded-full shadow-xl flex items-center gap-2 border border-emerald-400/30 transition-all duration-300"
        >
          <Sparkles className="w-4 h-4 text-emerald-300 animate-spin" />
          <span>{toastMessage}</span>
        </div>
      )}

      <section
        id="hero"
        aria-label="AgriMarket Hero Section"
        className="relative w-full overflow-hidden bg-[#FAF8F5] dark:bg-[#0B1512] pt-4 sm:pt-8 lg:pt-10 pb-10 sm:pb-12 lg:pb-14 transition-colors"
      >
        {/* Soft Atmospheric Sunlit Hillside Backdrop + Left Readability Wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_78%_35%,rgba(16,185,129,0.18),rgba(232,245,233,0.42)_48%,transparent_78%)] dark:bg-[radial-gradient(ellipse_at_78%_35%,rgba(16,185,129,0.16),rgba(7,92,59,0.22)_46%,transparent_76%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-full lg:w-[68%] z-0 opacity-20 dark:opacity-15 bg-[url('/images/farm_bg.jpg')] bg-cover bg-center"
          style={{
            maskImage: 'linear-gradient(to left, rgba(0,0,0,0.9) 25%, transparent 92%)',
            WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,0.9) 25%, transparent 92%)',
          }}
        />

        {/* Delicate Floating Leaf Accents */}
        <svg
          aria-hidden="true"
          viewBox="0 0 60 60"
          className="pointer-events-none hidden md:block absolute top-14 left-[44%] w-7 h-7 text-[#10B981]/50 -rotate-12 z-10"
          fill="currentColor"
        >
          <path d="M48 12C26 12 14 24 12 46C34 44 46 32 48 12ZM22 36C27 29 34 22 41 19C35 25 28 31 22 36Z" />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 60 60"
          className="pointer-events-none hidden md:block absolute top-32 left-[52%] w-8 h-8 text-[#075C3B]/45 dark:text-[#10B981]/45 rotate-24 z-10"
          fill="currentColor"
        >
          <path d="M48 12C26 12 14 24 12 46C34 44 46 32 48 12ZM22 36C27 29 34 22 41 19C35 25 28 31 22 36Z" />
        </svg>

        {/* Bottom Curved Organic Emerald Wave */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 90"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 inset-x-0 w-full h-7 sm:h-10 z-20"
        >
          <path
            d="M0,48 C280,82 540,68 780,44 C1040,18 1260,36 1440,16 L1440,90 L0,90 Z"
            fill="#10B981"
            fillOpacity="0.22"
          />
          <path
            d="M0,62 C320,86 640,58 960,44 C1180,34 1320,46 1440,28 L1440,90 L0,90 Z"
            fill="#075C3B"
            fillOpacity="0.88"
          />
        </svg>

        {/* Main Responsive Content Container */}
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-4 items-center">
            {/* Left Column: Editorial Headline, Subtitle, and CTAs */}
            <div className="lg:col-span-6 xl:col-span-6 max-w-2xl text-left py-4 sm:py-6 lg:py-10">
              {/* Pill Tag */}
              <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1 sm:py-1.5 rounded-full bg-[#E6F4EA] dark:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/60 text-[#075C3B] dark:text-[#10B981] text-[11px] sm:text-xs font-bold tracking-wide mb-4">
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                <span>Ethiopian Agriculture Marketplace</span>
              </div>

              {/* Headline with signature green curved underline */}
              <h1 className="text-3xl sm:text-4xl md:text-5xl xl:text-[54px] font-extrabold text-[#111827] dark:text-[#F3FAF6] tracking-tight leading-[1.12] mb-4">
                Better Prices.
                <br />
                Stronger Farmers.
                <br />
                <span className="text-[#0F7638] dark:text-[#10B981] relative inline-block">
                  A Healthier Future.
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 260 14"
                    className="w-full max-w-[240px] h-3 mt-0.5 text-[#10B981]/80"
                    fill="none"
                  >
                    <path
                      d="M3 10C72 3 176 2 257 9"
                      stroke="currentColor"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </h1>

              {/* Subtitle */}
              <p className="text-xs sm:text-base lg:text-[17px] text-[#374151] dark:text-[#A7BFB2] font-medium leading-relaxed max-w-lg mb-6 sm:mb-7">
                Buy and sell agricultural products, get real-time market prices, receive weather alerts, and access expert tips — all in one trusted platform.
              </p>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                <Link
                  href="/signup"
                  prefetch={false}
                  className="inline-flex items-center justify-center gap-2 bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042419] font-bold text-sm sm:text-base px-7 py-3.5 rounded-full shadow-lg shadow-emerald-900/20 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
                  aria-label="Get started on AgriMarket"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <button
                  type="button"
                  onClick={onExploreClick}
                  className="inline-flex items-center justify-center gap-2 border-2 border-[#075C3B]/80 dark:border-[#10B981] text-[#075C3B] dark:text-[#10B981] hover:bg-emerald-50/90 dark:hover:bg-[#18352A] bg-white/85 dark:bg-[#0E1E19]/85 backdrop-blur-sm font-bold text-sm sm:text-base px-6 py-3.5 rounded-full transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                  aria-label="Browse fresh agricultural products"
                >
                  <PlayCircle className="w-4 h-4 shrink-0" />
                  <span>Explore Marketplace</span>
                </button>
              </div>
            </div>

            {/* Right Column: Responsive Transparent Farmer Cutout & Peeking Market Trends Carousel */}
            <div className="lg:col-span-6 xl:col-span-6 relative flex flex-col items-center justify-end min-h-[340px] sm:min-h-[420px] lg:min-h-[480px] xl:min-h-[520px]">
              {/* Responsive Transparent Cutout Farmer + Harvest Basket */}
              <div className="relative w-full flex justify-center lg:justify-end items-end">
                <img
                  src="/images/hero_farm_bg.jpg"
                  alt="Ethiopian farmer smiling with fresh agricultural produce"
                  className="w-[82%] max-w-[330px] sm:max-w-[400px] lg:max-w-[470px] xl:max-w-[520px] h-auto object-contain object-bottom select-none pointer-events-none drop-shadow-xl"
                  style={{
                    maskImage: 'linear-gradient(to bottom, black 84%, transparent 100%)',
                    WebkitMaskImage: 'linear-gradient(to bottom, black 84%, transparent 100%)',
                  }}
                />
              </div>

              {/* Floating Frosted Glass Market Trends Carousel */}
              <div className="relative lg:absolute lg:bottom-6 lg:right-6 xl:right-10 -mt-12 sm:-mt-16 lg:mt-0 w-full flex justify-center lg:justify-end px-2 sm:px-6 lg:px-0 z-20">
                <HeroTrendCard
                  trends={trends}
                  activeIndex={activeIndex}
                  outgoingIndex={outgoingIndex}
                  slideDirection={slideDirection}
                  fallbackCity={fallbackCity}
                  overviewLoading={overviewLoading}
                  onSelectIndex={(idx) => goToIndex(idx, idx > activeIndex ? 'next' : 'prev')}
                  onPrev={() => goToIndex(activeIndex - 1, 'prev')}
                  onNext={() => goToIndex(activeIndex + 1, 'next')}
                  onHoverChange={setPaused}
                  onExploreTrend={handleMarketCardClick}
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
