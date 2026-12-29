"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Users,
  ShoppingBag,
  Building2,
  CheckCircle2,
  ArrowRight,
  Sprout,
  ShieldCheck,
  TrendingUp,
  Truck,
  X,
  MapPin,
} from "lucide-react";

import { PublicMarketplaceOverview } from "@/types";
import { useT } from "@/context/LanguageContext";

const statsFarmBg = "/images/stats_farm_bg_clean.jpg";

interface CommunityImpactProps {
  stats?: PublicMarketplaceOverview["stats"] | null;
  cities?: PublicMarketplaceOverview["cities"];
  loading?: boolean;
  onLearnMore?: () => void;
}

export const CommunityImpact: React.FC<CommunityImpactProps> = ({
  stats,
  cities = [],
  loading = false,
  onLearnMore,
}) => {
  const t = useT();
  const [impactModalOpen, setImpactModalOpen] = useState(false);

  const pillars = [
    {
      titleKey: "landing.impact.p1Title" as const,
      descKey: "landing.impact.p1Desc" as const,
      icon: TrendingUp,
    },
    {
      titleKey: "landing.impact.p2Title" as const,
      descKey: "landing.impact.p2Desc" as const,
      icon: ShieldCheck,
    },
    {
      titleKey: "landing.impact.p3Title" as const,
      descKey: "landing.impact.p3Desc" as const,
      icon: Truck,
    },
  ];

  return (
    <section
      id="about"
      className="py-10 sm:py-14 px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20"
    >
      {/* Executive About Header */}
      <div className="mb-6 sm:mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F5E9] dark:bg-[#163327] text-[#075C3B] dark:text-[#34D399] text-xs font-semibold tracking-wide mb-3 border border-emerald-200/60 dark:border-emerald-800/40">
            <Sprout className="w-3.5 h-3.5" />
            <span>{t("landing.impact.badge")}</span>
          </div>
          <h2 className="text-xl xs:text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#11382B] dark:text-[#E8F7EE] tracking-tight">
            {t("landing.impact.headerTitle")}
          </h2>
          <p className="mt-2 text-xs sm:text-base text-[#4A675B] dark:text-[#88A89A] leading-relaxed">
            {t("landing.impact.headerSubtitle")}
          </p>
        </div>

        <Link
          href="/about"
          prefetch={false}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#075C3B] dark:text-[#10B981] hover:underline shrink-0"
        >
          <span>{t("landing.impact.readMore")}</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Main Impact Showcase Card */}
      <div className="rounded-2xl sm:rounded-3xl overflow-hidden border border-[#D5E3DB] dark:border-[#1E3A2F] shadow-sm grid grid-cols-1 lg:grid-cols-12 min-h-[260px] transition-colors">
        {/* Left Side: Farm Field Background with single floating Stats Box */}
        <div
          className="lg:col-span-8 relative flex items-center justify-center p-3 xs:p-4 sm:p-8 lg:p-10 bg-cover bg-center overflow-hidden min-h-[280px] sm:min-h-[300px]"
          style={{ backgroundImage: `url(${statsFarmBg})` }}
        >
          {/* Subtle overlay for contrast in light and dark mode */}
          <div className="absolute inset-0 bg-black/25 dark:bg-black/50 backdrop-blur-[1px]" />

          {/* Clean Floating Card: ONLY card rendered (No overlapping/intercepted div) */}
          <div className="relative z-10 w-full max-w-2xl bg-white/95 dark:bg-[#11221C]/95 backdrop-blur-md rounded-xl sm:rounded-2xl p-4 sm:p-7 shadow-xl border border-white/80 dark:border-[#1E3A2F] transition-colors">
            <h3 className="text-sm xs:text-base sm:text-lg lg:text-xl font-bold text-[#11382B] dark:text-[#EDF7F1]">
              {t("landing.impact.title")}
            </h3>
            <p className="text-[11px] sm:text-sm text-[#4A675B] dark:text-[#88A89A] mt-1 mb-4 sm:mb-6">
              {t("landing.impact.subtitle")}
            </p>

            {/* 4 Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 xs:gap-3 sm:gap-5 pt-3 border-t border-[#EDF3EF] dark:border-[#1E3A2F]">
              {/* Stat 1 */}
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#34D399] shrink-0">
                  <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs xs:text-sm sm:text-base font-extrabold text-[#11382B] dark:text-[#EDF7F1] leading-none truncate">
                    {stats
                      ? stats.verifiedFarmersCount.toLocaleString()
                      : loading
                        ? "..."
                        : "0"}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-[#638275] dark:text-[#7A9C8D] font-medium mt-0.5 sm:mt-1 truncate">
                    {t("landing.impact.verifiedFarmers")}
                  </div>
                </div>
              </div>

              {/* Stat 2 */}
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#34D399] shrink-0">
                  <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs xs:text-sm sm:text-base font-extrabold text-[#11382B] dark:text-[#EDF7F1] leading-none truncate">
                    {stats
                      ? stats.activeBuyersCount.toLocaleString()
                      : loading
                        ? "..."
                        : "0"}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-[#638275] dark:text-[#7A9C8D] font-medium mt-0.5 sm:mt-1 truncate">
                    {t("landing.impact.buyers")}
                  </div>
                </div>
              </div>

              {/* Stat 3 */}
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#34D399] shrink-0">
                  <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs xs:text-sm sm:text-base font-extrabold text-[#11382B] dark:text-[#EDF7F1] leading-none truncate">
                    {stats
                      ? stats.activeCitiesCount.toLocaleString()
                      : loading
                        ? "..."
                        : "0"}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-[#638275] dark:text-[#7A9C8D] font-medium mt-0.5 sm:mt-1 truncate">
                    {t("landing.impact.cities")}
                  </div>
                </div>
              </div>

              {/* Stat 4 */}
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#34D399] shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs xs:text-sm sm:text-base font-extrabold text-[#11382B] dark:text-[#EDF7F1] leading-none truncate">
                    {stats
                      ? stats.deliverySuccessRatePct !== null
                        ? `${stats.deliverySuccessRatePct}%`
                        : stats.totalProductsCount.toLocaleString()
                      : loading
                        ? "..."
                        : "—"}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-[#638275] dark:text-[#7A9C8D] font-medium mt-0.5 sm:mt-1 truncate">
                    {stats?.deliverySuccessRatePct !== null &&
                    stats?.deliverySuccessRatePct !== undefined
                      ? t("landing.impact.deliveryRate")
                      : t("landing.impact.activeListings")}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: Deep Forest Green Impact Panel */}
        <div className="lg:col-span-4 bg-[#0A3828] dark:bg-[#081E16] text-white p-5 sm:p-8 lg:p-10 flex flex-col justify-center border-t lg:border-t-0 lg:border-l border-[#144F3A] dark:border-[#1E3A2F]">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 flex items-center justify-center mb-3 sm:mb-4 text-[#34D399]">
            <Sprout className="w-5 h-5" />
          </div>

          <h3 className="text-lg sm:text-2xl font-bold tracking-tight text-white">
            {t("landing.impact.moreTitle")}
          </h3>
          <p className="mt-2 text-xs sm:text-sm text-[#A5D6A7] dark:text-[#8ECFB0] leading-relaxed">
            {t("landing.impact.moreDesc")}
          </p>

          <div className="mt-5 sm:mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setImpactModalOpen(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
            >
              <span>{t("landing.impact.button")}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {onLearnMore ? (
              <button
                type="button"
                onClick={onLearnMore}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full border border-white/35 hover:border-white text-xs sm:text-sm font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <span>{t("landing.impact.aboutUs")}</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* About Pillars Strip */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        {pillars.map((pillar) => {
          const IconComp = pillar.icon;
          return (
            <div
              key={pillar.titleKey}
              className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] shadow-2xs transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#34D399] mb-3">
                <IconComp className="w-4 h-4" />
              </div>
              <h4 className="text-sm sm:text-base font-bold text-[#11382B] dark:text-[#EDF7F1]">
                {t(pillar.titleKey)}
              </h4>
              <p className="mt-1.5 text-xs text-[#527063] dark:text-[#88A89A] leading-relaxed">
                {t(pillar.descKey)}
              </p>
            </div>
          );
        })}
      </div>

      {/* Interactive Impact & Regional Coverage Slide-Over Drawer */}
      {impactModalOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="agrimarket-impact-modal-title"
          onClick={() => setImpactModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-[#0D2118] border-l border-gray-100 dark:border-white/10 max-w-2xl w-full h-full p-6 sm:p-8 space-y-5 shadow-2xl overflow-y-auto animate-in slide-in-from-right duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-gray-100 dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#075C3B] dark:bg-emerald-950 dark:text-[#10B981] flex items-center justify-center shrink-0">
                  <Sprout className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="agrimarket-impact-modal-title"
                    className="font-extrabold text-base sm:text-lg text-[#11382B] dark:text-[#E8F7EE]"
                  >
                    {t("landing.impact.modalTitle")}
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {t("landing.impact.modalSubtitle")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImpactModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 cursor-pointer"
                aria-label={t("landing.impact.modalCloseAria")}
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-[#F4F8F4] dark:bg-[#11241B] border border-[#E2EAE5] dark:border-[#1E3A2F]">
                <div className="text-lg font-extrabold text-[#075C3B] dark:text-[#10B981]">
                  {stats ? stats.verifiedFarmersCount.toLocaleString() : "—"}
                </div>
                <div className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mt-0.5">
                  {t("landing.impact.verifiedFarmers")}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#F4F8F4] dark:bg-[#11241B] border border-[#E2EAE5] dark:border-[#1E3A2F]">
                <div className="text-lg font-extrabold text-[#075C3B] dark:text-[#10B981]">
                  {stats ? stats.activeBuyersCount.toLocaleString() : "—"}
                </div>
                <div className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mt-0.5">
                  {t("landing.impact.buyers")}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#F4F8F4] dark:bg-[#11241B] border border-[#E2EAE5] dark:border-[#1E3A2F]">
                <div className="text-lg font-extrabold text-[#075C3B] dark:text-[#10B981]">
                  {stats ? stats.totalProductsCount.toLocaleString() : "—"}
                </div>
                <div className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mt-0.5">
                  {t("landing.impact.activeListings")}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#F4F8F4] dark:bg-[#11241B] border border-[#E2EAE5] dark:border-[#1E3A2F]">
                <div className="text-lg font-extrabold text-[#075C3B] dark:text-[#10B981]">
                  {stats?.deliverySuccessRatePct !== null &&
                  stats?.deliverySuccessRatePct !== undefined
                    ? `${stats.deliverySuccessRatePct}%`
                    : stats
                      ? stats.activeCitiesCount.toLocaleString()
                      : "—"}
                </div>
                <div className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mt-0.5">
                  {stats?.deliverySuccessRatePct !== null &&
                  stats?.deliverySuccessRatePct !== undefined
                    ? t("landing.impact.deliveryRate")
                    : t("landing.impact.cities")}
                </div>
              </div>
            </div>

            {cities.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  {t("landing.impact.hubsTitle", { count: cities.length })}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
                  {cities.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-gray-50 dark:bg-[#11241B] border border-gray-100 dark:border-white/5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <MapPin className="w-4 h-4 text-[#075C3B] dark:text-[#10B981] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-gray-900 dark:text-white truncate">
                            {c.name}
                          </div>
                          <div className="text-[10px] text-gray-500 dark:text-gray-400 truncate">
                            {c.region}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-[#075C3B] dark:text-[#34D399] shrink-0">
                        {c.activeFarmersCount}{" "}
                        {c.activeFarmersCount === 1
                          ? t("landing.impact.farmerSingular")
                          : t("landing.impact.farmerPlural")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setImpactModalOpen(false)}
                className="px-4 py-2 rounded-full border border-gray-200 dark:border-white/15 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer"
              >
                {t("landing.impact.modalClose")}
              </button>
              <Link
                href="/about#impact"
                prefetch={false}
                onClick={() => setImpactModalOpen(false)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-xs font-bold transition-colors"
              >
                <span>{t("landing.impact.openReport")}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
