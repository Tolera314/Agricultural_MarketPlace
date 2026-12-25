"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";

import {
  ArrowRight,
  MapPin,
  PlayCircle,
  Sparkles,
  Sprout,
  TrendingUp,
} from "lucide-react";
import { MarketLocation, PublicTrendingProduct } from "@/types";
import { useT } from "@/context/LanguageContext";
import { SmartImage } from "@/components/ui/SmartImage";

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

const TrendThumbnail: React.FC<{ src?: string | null; alt: string }> = ({
  src,
  alt,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-gradient-to-br from-[#075C3B] to-emerald-600 flex items-center justify-center text-white shadow-sm shrink-0">
        <Sprout className="w-6 h-6" />
      </div>
    );
  }

  return (
    <SmartImage
      src={src}
      alt={alt}
      width={64}
      height={64}
      onError={() => setFailed(true)}
      className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-emerald-500/20 shadow-xs shrink-0"
    />
  );
};

interface SingleTrendCardProps {
  trend: PublicTrendingProduct | null;
  headerTitle: string;
  fallbackCity: string;
  overviewLoading: boolean;
  onExploreTrend: (trend: PublicTrendingProduct | null) => void;
}

const SingleTrendCard: React.FC<SingleTrendCardProps> = ({
  trend,
  headerTitle,
  fallbackCity,
  overviewLoading,
  onExploreTrend,
}) => {
  const t = useT();
  const displayCity = trend?.cityName || fallbackCity;

  return (
    <div
      onClick={() => onExploreTrend(trend)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onExploreTrend(trend);
        }
      }}
      className="market-price-card w-full p-3.5 sm:p-4 cursor-pointer text-left"
    >
      {/* Card Header (Clean Live badge, no chevrons or animated dot) */}
      <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-[#E6F4EA] dark:bg-emerald-950/80 flex items-center justify-center shrink-0">
            <TrendingUp className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981]" />
          </div>
          <span className="text-xs sm:text-[13px] font-extrabold text-[#111827] dark:text-white truncate">
            {headerTitle}
          </span>
        </div>

        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#075C3B] dark:bg-[#10B981] text-white dark:text-[#042419] text-[10px] font-bold shrink-0">
          {t("landing.hero.liveBadge")}
        </span>
      </div>

      {/* Inner Product Showcase Box */}
      <div className="w-full rounded-2xl bg-white/95 dark:bg-[#0A1A13]/90 border border-[#E5EDE4] dark:border-emerald-900/45 p-2.5 sm:p-3">
        {overviewLoading && !trend ? (
          <div className="flex items-center gap-3 py-1">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-gray-200 dark:bg-gray-700 animate-pulse shrink-0" />
            <div className="space-y-1.5 flex-1 animate-pulse">
              <div className="h-3.5 w-28 bg-gray-200 dark:bg-gray-700 rounded" />
              <div className="h-3 w-20 bg-gray-200 dark:bg-gray-700 rounded" />
              <div className="h-4 w-24 bg-gray-200 dark:bg-gray-700 rounded" />
            </div>
          </div>
        ) : trend ? (
          <div className="flex items-center gap-3 min-w-0 w-full">
            <TrendThumbnail src={trend.imageUrl} alt={trend.productName} />

            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-[14px] font-extrabold text-[#111827] dark:text-white truncate leading-tight">
                {trend.productName}
              </div>
              {trend.categoryName ? (
                <div className="text-[11px] font-medium text-[#5A6D63] dark:text-[#88A89A] truncate mt-0.5">
                  {trend.categoryName}
                </div>
              ) : null}
              <div className="text-sm sm:text-[17px] font-extrabold text-[#075C3B] dark:text-[#10B981] whitespace-nowrap leading-tight mt-1">
                {formatTrendPrice(trend)}
                <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  /{trend.unit}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold text-[#0F7638] dark:text-[#34D399] mt-0.5">
                <TrendingUp className="w-3 h-3 shrink-0" />
                <span>
                  {t("landing.hero.liveCount", { n: trend.listingsCount })}
                </span>
                {typeof trend.orderCount === "number" &&
                trend.orderCount > 0 ? (
                  <span className="text-gray-500 dark:text-gray-400">
                    · {trend.orderCount}{" "}
                    {trend.orderCount === 1
                      ? t("landing.hero.orderSingle")
                      : t("landing.hero.ordersMultiple")}
                  </span>
                ) : trend.trendSignal ? (
                  <span className="text-gray-500 dark:text-gray-400 truncate">
                    · {trend.trendSignal}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 py-1">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-gradient-to-br from-[#075C3B] to-emerald-600 flex items-center justify-center text-white shadow-sm shrink-0">
              <Sprout className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                {t("landing.hero.directFarmMarketplace")}
              </div>
              <div className="text-sm font-extrabold text-[#111827] dark:text-white">
                {t("landing.hero.verifiedCatalog")}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer: Location + Explore CTA */}
      <div className="mt-2.5 pt-2 border-t border-[#E5EDE4]/80 dark:border-emerald-900/40 flex items-center justify-between text-[11px] text-gray-600 dark:text-gray-300 gap-2">
        <span className="inline-flex items-center gap-1 truncate font-medium">
          <MapPin className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981] shrink-0" />
          <span className="truncate">{displayCity}</span>
        </span>
        <span className="text-[#075C3B] dark:text-[#10B981] font-bold hover:underline shrink-0">
          {t("landing.hero.exploreLink")} →
        </span>
      </div>
    </div>
  );
};

interface HeroTrendCardProps {
  trends: PublicTrendingProduct[];
  activeIndex: number;
  outgoingIndex: number | null;
  fallbackCity: string;
  overviewLoading: boolean;
  onHoverChange: (hovered: boolean) => void;
  onExploreTrend: (trend: PublicTrendingProduct | null) => void;
}

const HeroTrendCard: React.FC<HeroTrendCardProps> = ({
  trends,
  activeIndex,
  outgoingIndex,
  fallbackCity,
  overviewLoading,
  onHoverChange,
  onExploreTrend,
}) => {
  const tr = useT();
  const safeIndex = trends.length > 0 ? activeIndex % trends.length : 0;
  const active = trends.length > 0 ? trends[safeIndex] : null;
  const outgoing =
    outgoingIndex !== null &&
    trends[outgoingIndex] &&
    outgoingIndex !== safeIndex
      ? trends[outgoingIndex]
      : null;

  const hasDemand = trends.some((t) => (t.orderCount ?? 0) > 0);
  const headerTitle =
    trends.length > 1
      ? hasDemand
        ? tr("landing.hero.trendsTitle")
        : tr("landing.hero.watchTitle")
      : active
        ? tr("landing.hero.priceLive")
        : tr("landing.hero.catalog");

  return (
    <div
      className="relative w-full max-w-[360px] sm:max-w-[405px] mx-auto hero-trend-stage"
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onHoverChange(true)}
      onBlur={() => onHoverChange(false)}
      role="region"
      aria-label={tr("landing.hero.trendsAria")}
    >
      {/* Full-card automatic sliding stage with generous vertical padding so shadows stay unclipped */}
      <div className="relative w-full overflow-hidden px-3 py-4 -mx-3 -my-4">
        <div className="relative w-full">
          {outgoing && (
            <div
              aria-hidden="true"
              className="absolute inset-0 z-10 pointer-events-none trend-card-slide-out-left"
            >
              <SingleTrendCard
                trend={outgoing}
                headerTitle={headerTitle}
                fallbackCity={fallbackCity}
                overviewLoading={false}
                onExploreTrend={onExploreTrend}
              />
            </div>
          )}
          <div
            key={`${active?.listingId || "empty"}-${safeIndex}`}
            className={
              outgoing
                ? "relative z-20 trend-card-slide-in-right"
                : "relative z-20"
            }
          >
            <SingleTrendCard
              trend={active}
              headerTitle={headerTitle}
              fallbackCity={fallbackCity}
              overviewLoading={overviewLoading}
              onExploreTrend={onExploreTrend}
            />
          </div>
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
  const t = useT();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [outgoingIndex, setOutgoingIndex] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const transitionTimerRef = useRef<number | null>(null);

  const trends = useMemo<PublicTrendingProduct[]>(() => {
    if (Array.isArray(trendingProducts) && trendingProducts.length > 0) {
      return trendingProducts;
    }
    return featuredMarketPrice ? [featuredMarketPrice] : [];
  }, [trendingProducts, featuredMarketPrice]);

  const advanceNext = useCallback(() => {
    if (trends.length <= 1) return;
    const safeCurrent = activeIndex % trends.length;
    const nextIdx = (safeCurrent + 1) % trends.length;
    if (transitionTimerRef.current) {
      window.clearTimeout(transitionTimerRef.current);
    }
    setOutgoingIndex(safeCurrent);
    setActiveIndex(nextIdx);
    transitionTimerRef.current = window.setTimeout(() => {
      setOutgoingIndex(null);
    }, 450);
  }, [activeIndex, trends.length]);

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
      advanceNext();
    }, 4200);
    return () => window.clearInterval(timer);
  }, [trends.length, paused, advanceNext]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const fallbackCity = currentLocation?.name || t("landing.hero.fallbackCity");

  const handleMarketCardClick = (trend: PublicTrendingProduct | null) => {
    if (trend) {
      showToast(
        t("landing.hero.toastProduct", {
          product: trend.productName,
          price: formatTrendPrice(trend),
          unit: trend.unit,
          city: trend.cityName || fallbackCity,
        }),
      );
      onSelectSuggestion(trend.productName);
    } else {
      showToast(t("landing.hero.toastLive", { city: fallbackCity }));
    }
    onExploreClick();
  };

  return (
    <>
      <style>{`
        /* ── Full Card Slide & Scale Transformation Animations ── */
        @keyframes trendCardSlideInRight {
          0% {
            opacity: 0;
            transform: translateX(56px) scale(0.94);
          }
          72% {
            opacity: 1;
            transform: translateX(-4px) scale(1.01);
          }
          100% {
            opacity: 1;
            transform: translateX(0) scale(1);
          }
        }
        @keyframes trendCardSlideOutLeft {
          0% {
            opacity: 1;
            transform: translateX(0) scale(1);
          }
          100% {
            opacity: 0;
            transform: translateX(-54px) scale(0.94);
          }
        }
        @keyframes trendCardAmbientFloat {
          0%, 100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-4px);
          }
        }
        .hero-trend-stage {
          animation: trendCardAmbientFloat 5.5s ease-in-out infinite;
        }
        .hero-trend-stage:hover,
        .hero-trend-stage:focus-within {
          animation-play-state: paused;
        }
        .trend-card-slide-in-right {
          animation: trendCardSlideInRight 0.58s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .trend-card-slide-out-left {
          animation: trendCardSlideOutLeft 0.52s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        /* ── Floating Frosted Glass Market Trends Container ── */
        .market-price-card {
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          background: rgba(255, 255, 255, 0.94);
          border: 1px solid rgba(226, 234, 229, 0.95);
          box-shadow: 0 22px 46px -12px rgba(4, 38, 22, 0.24), 0 8px 20px -6px rgba(0, 0, 0, 0.10);
          border-radius: 22px;
          pointer-events: auto;
          transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.28s ease;
        }
        .dark .market-price-card {
          background: rgba(11, 31, 22, 0.92);
          border: 1px solid rgba(16, 185, 129, 0.28);
          box-shadow: 0 22px 46px -12px rgba(0, 0, 0, 0.58);
        }
        .market-price-card:hover {
          transform: translateY(-3px);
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
        aria-label={t("landing.hero.ariaSection")}
        className="relative w-full overflow-hidden bg-[#FAF8F5] dark:bg-[#0B1512] pt-4 sm:pt-8 lg:pt-10 pb-10 sm:pb-12 lg:pb-14 transition-colors"
      >
        {/* Delicate Floating Leaf Accents */}
        <svg
          aria-hidden="true"
          viewBox="0 0 60 60"
          className="pointer-events-none hidden md:block absolute top-12 left-[41%] w-7 h-7 text-[#10B981]/50 -rotate-12 z-10"
          fill="currentColor"
        >
          <path d="M48 12C26 12 14 24 12 46C34 44 46 32 48 12ZM22 36C27 29 34 22 41 19C35 25 28 31 22 36Z" />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 60 60"
          className="pointer-events-none hidden md:block absolute top-28 left-[47%] w-8 h-8 text-[#075C3B]/45 dark:text-[#10B981]/45 rotate-24 z-10"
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
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-4 items-center">
            {/* Left Column: Editorial Headline, Subtitle, and CTAs */}
            <div className="lg:col-span-6 xl:col-span-5 max-w-2xl text-left py-4 sm:py-6 lg:py-10">
              {/* Pill Tag */}
              <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1 sm:py-1.5 rounded-full bg-[#E6F4EA] dark:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/60 text-[#075C3B] dark:text-[#10B981] text-[11px] sm:text-xs font-bold tracking-wide mb-4">
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                <span>{t("landing.hero.pill")}</span>
              </div>

              {/* Headline with signature green curved underline */}
              <h1 className="text-3xl sm:text-4xl md:text-5xl xl:text-[52px] font-extrabold text-[#111827] dark:text-[#F3FAF6] tracking-tight leading-[1.12] mb-4">
                {t("landing.hero.headline1")}
                <br />
                {t("landing.hero.headline2")}
                <br />
                <span className="text-[#0F7638] dark:text-[#10B981] relative inline-block">
                  {t("landing.hero.headline3")}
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
                {t("landing.hero.subtitle")}
              </p>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                <Link
                  href="/signup"
                  prefetch={false}
                  className="inline-flex items-center justify-center gap-2 bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042419] font-bold text-sm sm:text-base px-7 py-3.5 rounded-full shadow-lg shadow-emerald-900/20 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
                  aria-label={t("landing.hero.getStartedAria")}
                >
                  <span>{t("landing.hero.getStarted")}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <button
                  type="button"
                  onClick={onExploreClick}
                  className="inline-flex items-center justify-center gap-2 border-2 border-[#075C3B]/80 dark:border-[#10B981] text-[#075C3B] dark:text-[#10B981] hover:bg-emerald-50/90 dark:hover:bg-[#18352A] bg-white/85 dark:bg-[#0E1E19]/85 backdrop-blur-sm font-bold text-sm sm:text-base px-6 py-3.5 rounded-full transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                  aria-label={t("landing.hero.exploreAria")}
                >
                  <PlayCircle className="w-4 h-4 shrink-0" />
                  <span>{t("landing.hero.explore")}</span>
                </button>
              </div>
            </div>

            {/* Right Column: Crisp Transparent Farmer Cutout & Cleanly Floating Auto-Sliding Trends Card */}
            <div className="lg:col-span-6 xl:col-span-7 flex justify-center lg:justify-end">
              <div className="relative w-full max-w-[580px] xl:max-w-[660px] flex flex-col items-center justify-end">
                {/* Crisp Transparent PNG Farmer Standing Directly on Hero Canvas (No blurry box or extra backdrop colors) */}
                <SmartImage
                  src="/images/hero_farm_bg.jpg"
                  alt={t("landing.hero.imgAlt")}
                  width={620}
                  height={620}
                  priority
                  className="w-[106%] sm:w-full max-w-[560px] xl:max-w-[620px] h-auto -mt-[16%] -mb-[5%] object-contain select-none pointer-events-none"
                />

                {/* Full-Card Auto-Sliding Market Trends Card Anchored Cleanly Below Face */}
                <div className="relative -mt-6 sm:mt-0 sm:absolute sm:bottom-3 lg:bottom-4 sm:left-1/2 sm:-translate-x-1/2 w-[92%] max-w-[360px] sm:max-w-[405px] z-20">
                  <HeroTrendCard
                    trends={trends}
                    activeIndex={activeIndex}
                    outgoingIndex={outgoingIndex}
                    fallbackCity={fallbackCity}
                    overviewLoading={overviewLoading}
                    onHoverChange={setPaused}
                    onExploreTrend={handleMarketCardClick}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
