'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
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
    : `ETB ${trend.minPrice.toLocaleString()} – ${trend.maxPrice.toLocaleString()}`;
}

interface HeroTrendCardProps {
  trends: PublicTrendingProduct[];
  activeIndex: number;
  fallbackCity: string;
  overviewLoading: boolean;
  compact?: boolean;
  onSelectIndex: (idx: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onHoverChange: (hovered: boolean) => void;
  onExploreTrend: (trend: PublicTrendingProduct | null) => void;
}

const HeroTrendCard: React.FC<HeroTrendCardProps> = ({
  trends,
  activeIndex,
  fallbackCity,
  overviewLoading,
  compact = false,
  onSelectIndex,
  onPrev,
  onNext,
  onHoverChange,
  onExploreTrend,
}) => {
  const safeIndex = trends.length > 0 ? activeIndex % trends.length : 0;
  const active = trends.length > 0 ? trends[safeIndex] : null;
  const displayCity = active?.cityName || fallbackCity;

  return (
    <div
      className={`market-price-card ${compact ? 'p-4 mx-auto max-w-sm' : 'p-4 sm:p-5 w-80 xl:w-[340px]'}`}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onHoverChange(true)}
      onBlur={() => onHoverChange(false)}
      role="region"
      aria-label="Live agricultural market price trends"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-end gap-0.5 h-3.5 shrink-0" aria-hidden="true">
            <span className="signal-bar h-1.5" />
            <span className="signal-bar h-2.5" />
            <span className="signal-bar h-3.5" />
          </div>
          <span className="text-[11px] sm:text-xs font-semibold text-gray-600 dark:text-gray-300 truncate">
            {trends.length > 1
              ? 'Live Market Trends'
              : active
              ? 'Market Price (Live)'
              : 'Direct Harvest Catalog'}
          </span>
        </div>

        {trends.length > 1 ? (
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 mr-0.5 tabular-nums">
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
          </div>
        ) : null}
      </div>

      {/* Active Spotlight */}
      <button
        type="button"
        onClick={() => onExploreTrend(active)}
        className="w-full text-left flex items-center justify-between gap-3 rounded-xl p-1 -m-1 hover:bg-emerald-50/50 dark:hover:bg-white/5 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          {active?.imageUrl ? (
            <img
              src={active.imageUrl}
              alt={active.productName}
              className={`${compact ? 'w-10 h-10' : 'w-11 h-11'} rounded-full object-cover border-2 border-emerald-500/30 shadow-xs shrink-0`}
            />
          ) : (
            <div
              className={`${compact ? 'w-10 h-10' : 'w-11 h-11'} rounded-full bg-gradient-to-br from-emerald-500 to-green-700 flex items-center justify-center text-white shadow-sm shrink-0`}
            >
              <Sprout className="w-5 h-5" />
            </div>
          )}

          <div className="min-w-0">
            {overviewLoading && !active ? (
              <div className="space-y-1.5 animate-pulse">
                <div className="h-3 w-24 bg-gray-200 dark:bg-gray-700 rounded" />
                <div className="h-4 w-32 bg-gray-200 dark:bg-gray-700 rounded" />
              </div>
            ) : active ? (
              <>
                <div className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400 font-semibold truncate">
                  <span className="truncate text-[#075C3B] dark:text-[#34D399] font-bold">
                    {active.productName}
                  </span>
                  {active.categoryName ? (
                    <span className="text-gray-400 dark:text-gray-500 truncate">· {active.categoryName}</span>
                  ) : null}
                </div>
                <div className={`${compact ? 'text-sm sm:text-base' : 'text-base'} font-extrabold text-[#111827] dark:text-white whitespace-nowrap`}>
                  {formatTrendPrice(active)}{' '}
                  <span className="text-[11px] font-normal text-gray-500 dark:text-gray-400">
                    /{active.unit}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="text-xs text-gray-500 dark:text-gray-400 font-medium">Direct Marketplace</div>
                <div className="text-sm font-extrabold text-[#111827] dark:text-white">
                  Explore Farm Listings
                </div>
              </>
            )}
          </div>
        </div>

        {active && (
          <div className="flex flex-col items-end gap-0.5 shrink-0">
            <div className="flex items-center gap-0.5 text-[11px] font-bold text-[#075C3B] dark:text-[#34D399] bg-emerald-50 dark:bg-emerald-950/70 px-2 py-1 rounded-md border border-emerald-200/60 dark:border-emerald-800/40">
              <TrendingUp className="w-3 h-3 mr-0.5" />
              <span>{active.listingsCount} live</span>
            </div>
            {typeof active.orderCount === 'number' && active.orderCount > 0 ? (
              <span className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                {active.orderCount} {active.orderCount === 1 ? 'order' : 'orders'}
              </span>
            ) : null}
          </div>
        )}
      </button>

      {/* Multi-Product Strip when 2+ trending products exist */}
      {trends.length > 1 && (
        <div className="mt-3 pt-2.5 border-t border-gray-100 dark:border-gray-800 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {trends.slice(0, 5).map((item, idx) => {
            const isSelected = idx === safeIndex;
            return (
              <button
                key={`${item.listingId}-${idx}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectIndex(idx);
                }}
                className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap transition-all cursor-pointer border ${
                  isSelected
                    ? 'bg-[#075C3B] text-white border-[#075C3B] dark:bg-[#10B981] dark:text-[#042419] dark:border-[#10B981]'
                    : 'bg-gray-50 dark:bg-[#0D1E17] text-gray-700 dark:text-gray-300 border-gray-200/80 dark:border-white/10 hover:border-emerald-400'
                }`}
              >
                {item.productName} · {item.minPrice.toLocaleString()}
              </button>
            );
          })}
        </div>
      )}

      {/* Footer Info & Deep Link */}
      <div className="mt-2.5 pt-2 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 gap-2">
        <span className="truncate">{displayCity}</span>
        <div className="flex items-center gap-2.5 shrink-0">
          {active ? (
            <Link
              href={`/products/${active.listingId}`}
              prefetch={false}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 font-semibold text-gray-600 dark:text-gray-300 hover:text-[#075C3B] dark:hover:text-[#34D399]"
            >
              <span>Listing</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => onExploreTrend(active)}
            className="text-[#075C3B] dark:text-[#34D399] font-bold hover:underline cursor-pointer"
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
  const [paused, setPaused] = useState(false);

  const trends = useMemo<PublicTrendingProduct[]>(() => {
    if (Array.isArray(trendingProducts) && trendingProducts.length > 0) {
      return trendingProducts;
    }
    return featuredMarketPrice ? [featuredMarketPrice] : [];
  }, [trendingProducts, featuredMarketPrice]);

  useEffect(() => {
    if (trends.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % trends.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [trends.length, paused]);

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
        /* ── Hero Container ── */
        .agri-hero {
          position: relative;
          width: 100%;
          min-height: 520px;
          overflow: hidden;
        }

        /* ── Desktop & Mobile Photo Background (Single Responsive Image) ── */
        .agri-hero-bg {
          position: absolute;
          inset: 0;
          background-image: url('/images/hero_farm_bg.jpg');
          background-size: cover;
          background-position: right 20% center;
          background-repeat: no-repeat;
          z-index: 0;
        }

        @media (min-width: 1536px) {
          .agri-hero-bg {
            background-position: right center;
          }
        }

        @media (max-width: 768px) {
          .agri-hero {
            min-height: 560px;
          }
          .agri-hero-bg {
            background-position: center bottom;
            background-size: cover;
          }
        }

        /* ── Light Mode Gradient Overlay ── */
        .agri-hero-overlay {
          position: absolute;
          inset: 0;
          z-index: 1;
          pointer-events: none;
          background: linear-gradient(
            90deg,
            rgba(250, 248, 245, 0.98) 0%,
            rgba(250, 248, 245, 0.94) 35%,
            rgba(250, 248, 245, 0.75) 50%,
            rgba(250, 248, 245, 0.20) 70%,
            rgba(250, 248, 245, 0) 85%
          );
        }

        /* ── Dark Mode Gradient Overlay ── */
        .dark .agri-hero-overlay {
          background: linear-gradient(
            90deg,
            rgba(11, 21, 18, 0.98) 0%,
            rgba(11, 21, 18, 0.94) 38%,
            rgba(11, 21, 18, 0.78) 55%,
            rgba(11, 21, 18, 0.35) 75%,
            rgba(11, 21, 18, 0.15) 100%
          );
        }

        @media (max-width: 1024px) {
          .agri-hero-overlay {
            background: linear-gradient(
              180deg,
              rgba(250, 248, 245, 0.98) 0%,
              rgba(250, 248, 245, 0.95) 45%,
              rgba(250, 248, 245, 0.85) 70%,
              rgba(250, 248, 245, 1) 100%
            );
          }
          .dark .agri-hero-overlay {
            background: linear-gradient(
              180deg,
              rgba(11, 21, 18, 0.98) 0%,
              rgba(11, 21, 18, 0.95) 45%,
              rgba(11, 21, 18, 0.85) 70%,
              rgba(11, 21, 18, 1) 100%
            );
          }
        }

        /* ── Pulse animation for signal bars ── */
        @keyframes pulse-bar {
          0%, 100% { opacity: 0.5; }
          50% { opacity: 1; }
        }
        .signal-bar {
          display: inline-block;
          width: 3px;
          border-radius: 2px;
          background-color: #10B981;
          animation: pulse-bar 2s ease-in-out infinite;
        }
        .signal-bar:nth-child(2) { animation-delay: 0.2s; }
        .signal-bar:nth-child(3) { animation-delay: 0.4s; }

        /* ── Floating Market Card Styling ── */
        .market-price-card {
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          background: rgba(255, 255, 255, 0.92);
          border: 1px solid rgba(229, 237, 228, 0.9);
          box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.04);
          border-radius: 18px;
          cursor: pointer;
          pointer-events: auto;
          transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
        }
        .dark .market-price-card {
          background: rgba(17, 34, 28, 0.92);
          border: 1px solid rgba(31, 58, 48, 0.9);
          box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.35);
        }
        .market-price-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 16px 32px -6px rgba(0, 0, 0, 0.12);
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
        className="agri-hero flex items-center relative transition-colors"
      >
        {/* Farm Background Photo */}
        <div className="agri-hero-bg" aria-hidden="true" />

        {/* Readability Gradient Overlay */}
        <div className="agri-hero-overlay" aria-hidden="true" />

        {/* Main Content Layout */}
        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-14 lg:py-20 flex flex-col lg:flex-row items-center justify-between">
          
          {/* Left Column: Headline, Subtitle, and CTAs */}
          <div className="w-full lg:w-[54%] max-w-2xl text-left">
            {/* Pill Tag */}
            <div className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 text-[#0F7638] dark:text-[#34D399] text-[11px] sm:text-xs font-bold tracking-wide mb-3 sm:mb-5">
              <Sprout className="w-3.5 h-3.5 text-[#0F7638] dark:text-[#34D399]" />
              <span>Ethiopian Agriculture Marketplace</span>
            </div>

            {/* Main Headline */}
            <h1 className="text-2xl xs:text-3xl sm:text-4xl md:text-5xl lg:text-[52px] font-extrabold text-[#111827] dark:text-[#F3FAF6] tracking-tight leading-[1.14] mb-3 sm:mb-4">
              Better Prices.
              <br />
              Stronger Farmers.
              <br />
              <span className="text-[#0F7638] dark:text-[#34D399]">A Healthier Future.</span>
            </h1>

            {/* Subtitle */}
            <p className="text-xs sm:text-base lg:text-lg text-[#374151] dark:text-[#A7BFB2] font-medium leading-relaxed max-w-lg mb-5 sm:mb-8">
              Buy and sell agricultural products, get real-time market prices, receive weather alerts, and access expert tips — all in one trusted platform.
            </p>

            {/* CTA Buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
              <Link
                href="/signup"
                prefetch={false}
                className="inline-flex items-center justify-center gap-2 bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white font-bold text-xs sm:text-base px-6 sm:px-7 py-3 sm:py-3.5 rounded-full shadow-lg shadow-emerald-900/20 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
                aria-label="Get started on AgriMarket"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <button
                type="button"
                onClick={onExploreClick}
                className="inline-flex items-center justify-center border-2 border-[#15803D] dark:border-[#10B981] text-[#15803D] dark:text-[#34D399] hover:bg-emerald-50/80 dark:hover:bg-[#18352A] bg-white/80 dark:bg-[#0E1E19]/80 backdrop-blur-sm font-bold text-xs sm:text-base px-6 sm:px-7 py-3 sm:py-3.5 rounded-full transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                aria-label="Browse fresh agricultural products"
              >
                Explore Marketplace
              </button>
            </div>

            {/* Mobile Floating Market Trend Card */}
            <div className="block lg:hidden w-full mt-5 mb-2">
              <HeroTrendCard
                trends={trends}
                activeIndex={activeIndex}
                fallbackCity={fallbackCity}
                overviewLoading={overviewLoading}
                compact
                onSelectIndex={setActiveIndex}
                onPrev={() => setActiveIndex((prev) => (prev === 0 ? Math.max(0, trends.length - 1) : prev - 1))}
                onNext={() => setActiveIndex((prev) => (trends.length > 0 ? (prev + 1) % trends.length : 0))}
                onHoverChange={setPaused}
                onExploreTrend={handleMarketCardClick}
              />
            </div>
          </div>

          {/* Right Column (Desktop): Floating Multi-Product Market Trend Card */}
          <div className="hidden lg:flex w-[44%] relative items-center justify-start pointer-events-none pl-4 xl:pl-10">
            <HeroTrendCard
              trends={trends}
              activeIndex={activeIndex}
              fallbackCity={fallbackCity}
              overviewLoading={overviewLoading}
              onSelectIndex={setActiveIndex}
              onPrev={() => setActiveIndex((prev) => (prev === 0 ? Math.max(0, trends.length - 1) : prev - 1))}
              onNext={() => setActiveIndex((prev) => (trends.length > 0 ? (prev + 1) % trends.length : 0))}
              onHoverChange={setPaused}
              onExploreTrend={handleMarketCardClick}
            />
          </div>

        </div>
      </section>
    </>
  );
};
