"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Route,
  Receipt,
  ShieldCheck,
  CreditCard,
  ArrowRight,
  Truck,
  X,
  Sparkles,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { logisticsApi } from "@/lib/logisticsApi";
import { useT } from "@/context/LanguageContext";

const intercityRouteMap = "/images/intercity_route_map_hd.png";

interface ConnectAcrossCitiesProps {
  onLearnMore?: () => void;
  onBrowseBulk?: () => void;
  onJoinTransport?: () => void;
}

export const ConnectAcrossCities: React.FC<ConnectAcrossCitiesProps> = ({
  onLearnMore,
  onBrowseBulk,
  onJoinTransport,
}) => {
  const t = useT();
  const [isCorridorModalOpen, setIsCorridorModalOpen] = useState(false);
  const [corridors, setCorridors] = useState<any[]>([]);
  const [rateCards, setRateCards] = useState<any[]>([]);
  const [loadingCorridors, setLoadingCorridors] = useState(false);
  const [corridorError, setCorridorError] = useState<string | null>(null);

  const loadCorridors = useCallback(async () => {
    setLoadingCorridors(true);
    setCorridorError(null);
    try {
      const res = await logisticsApi.getPublicCorridors();
      setCorridors(Array.isArray(res?.corridors) ? res.corridors : []);
      setRateCards(Array.isArray(res?.rateCards) ? res.rateCards : []);
    } catch (err: any) {
      setCorridors([]);
      setRateCards([]);
      setCorridorError(err?.message || t("landing.intercity.loadError"));
    } finally {
      setLoadingCorridors(false);
    }
  }, [t]);

  useEffect(() => {
    if (isCorridorModalOpen) {
      loadCorridors();
    }
  }, [isCorridorModalOpen, loadCorridors]);

  const features = [
    {
      titleKey: "landing.intercity.f1Title" as const,
      descKey: "landing.intercity.f1Desc" as const,
      icon: Route,
    },
    {
      titleKey: "landing.intercity.f2Title" as const,
      descKey: "landing.intercity.f2Desc" as const,
      icon: Receipt,
    },
    {
      titleKey: "landing.intercity.f3Title" as const,
      descKey: "landing.intercity.f3Desc" as const,
      icon: ShieldCheck,
    },
    {
      titleKey: "landing.intercity.f4Title" as const,
      descKey: "landing.intercity.f4Desc" as const,
      icon: CreditCard,
    },
  ];

  return (
    <section
      id="intercity-trade"
      className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-[#EDF3EF] dark:border-[#1A3329] scroll-mt-20 relative"
    >
      <div
        id="markets"
        className="absolute -top-24 left-0 pointer-events-none"
      />

      {/* Header */}
      <div className="mb-8 sm:mb-12 text-left">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F5E9] dark:bg-[#163327] text-[#2E7D32] dark:text-[#34D399] text-xs font-semibold tracking-wide mb-3 border border-emerald-200/50 dark:border-emerald-800/40">
          <Truck className="w-3.5 h-3.5 text-[#2E7D32] dark:text-[#34D399]" />
          <span>{t("landing.intercity.badge")}</span>
        </div>
        <h2 className="text-xl xs:text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#11382B] dark:text-[#E8F7EE] tracking-tight">
          {t("landing.intercity.title")}
        </h2>
        <p className="mt-2 text-xs sm:text-base text-[#4A675B] dark:text-[#88A89A] max-w-3xl">
          {t("landing.intercity.subtitle")}
        </p>
      </div>

      {/* Grid: Left Features & Action Buttons + Right Graphic */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-12 items-center">
        {/* Left Column */}
        <div className="lg:col-span-6 space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {features.map((feat, idx) => {
              const IconComp = feat.icon;
              return (
                <div
                  key={idx}
                  className="p-3.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] shadow-2xs hover:border-[#2E7D32]/50 dark:hover:border-[#34D399]/50 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#2E7D32] dark:text-[#34D399] mb-2 sm:mb-3">
                      <IconComp className="w-4 h-4" />
                    </div>
                    <h4 className="text-xs sm:text-sm font-bold text-[#11382B] dark:text-[#EDF7F1] leading-snug">
                      {t(feat.titleKey)}
                    </h4>
                    <p className="text-[10px] sm:text-[11px] text-[#638275] dark:text-[#7A9C8D] leading-snug mt-1">
                      {t(feat.descKey)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              onClick={() => setIsCorridorModalOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#143D2D] hover:bg-[#1C523C] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-xs sm:text-sm font-bold transition-all shadow-sm hover:shadow cursor-pointer"
            >
              <Route className="w-4 h-4" />
              <span>{t("landing.intercity.exploreRates")}</span>
            </button>

            {onBrowseBulk ? (
              <button
                onClick={onBrowseBulk}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white dark:bg-[#11221C] border border-[#C8E6C9] dark:border-[#204737] text-[#143D2D] dark:text-[#E8F7EE] hover:bg-emerald-50 dark:hover:bg-[#18352A] text-xs sm:text-sm font-semibold transition-all cursor-pointer"
              >
                <span>{t("landing.intercity.browseBulk")}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <Link
                href="/products"
                prefetch={false}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white dark:bg-[#11221C] border border-[#C8E6C9] dark:border-[#204737] text-[#143D2D] dark:text-[#E8F7EE] hover:bg-emerald-50 dark:hover:bg-[#18352A] text-xs sm:text-sm font-semibold transition-all cursor-pointer"
              >
                <span>{t("landing.intercity.browseBulk")}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}

            <Link
              href="/dashboard/worker"
              prefetch={false}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 hover:bg-indigo-100 transition-colors"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>{t("landing.intercity.portal")}</span>
            </Link>

            {onLearnMore ? (
              <button
                type="button"
                onClick={onLearnMore}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#075C3B] dark:text-[#34D399] hover:underline px-2 py-2 cursor-pointer"
              >
                <span>{t("landing.intercity.learnMoreEscrow")}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Right Column: Intercity Route Graphic */}
        <div className="lg:col-span-6 flex justify-center lg:justify-end mt-2 lg:mt-0">
          <img
            src={intercityRouteMap}
            alt={t("landing.intercity.imgAlt")}
            className="w-full max-w-md sm:max-w-[540px] h-auto object-contain select-none pointer-events-none"
            loading="lazy"
          />
        </div>
      </div>

      {/* ─── DRAWER: TRADE CORRIDORS & TRANSPARENT TARIFF MATRIX ───── */}
      {isCorridorModalOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setIsCorridorModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-[#0D2118] border-l border-gray-100 dark:border-white/10 max-w-3xl w-full h-full p-6 sm:p-8 space-y-6 shadow-2xl overflow-y-auto animate-in slide-in-from-right duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 flex items-center justify-center">
                  <Route className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base sm:text-lg text-[#11382B] dark:text-[#E8F7EE]">
                    {t("landing.intercity.modalTitle")}
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {t("landing.intercity.modalDesc")}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsCorridorModalOpen(false)}
                className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            {loadingCorridors ? (
              <div className="py-12 text-center text-xs text-gray-500">
                {t("landing.intercity.loading")}
              </div>
            ) : corridorError ? (
              <div className="p-5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-center space-y-2">
                <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {corridorError}
                </p>
                <button
                  onClick={loadCorridors}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t("landing.intercity.retry")}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-3">
                  {corridors.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-gray-50/70 dark:bg-[#11241B] border border-gray-100 dark:border-white/5 text-center text-xs text-gray-500">
                      {t("landing.intercity.empty")}
                    </div>
                  ) : (
                    corridors.map((c) => (
                      <div
                        key={c.id}
                        className="p-4 rounded-2xl bg-gray-50/70 dark:bg-[#11241B] border border-gray-100 dark:border-white/5 space-y-2"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <span className="font-bold text-sm text-gray-900 dark:text-white">
                            {c.origin} ➔ {c.destination}
                          </span>
                          <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            {t("landing.intercity.eta", {
                              km: c.distanceKm,
                              days: c.estimatedTransitDays,
                            })}
                          </div>
                        </div>
                        <div className="text-xs text-gray-600 dark:text-gray-300">
                          <strong>{t("landing.intercity.routeNotes")}</strong>{" "}
                          {c.produceTypes}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {rateCards.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                      {t("landing.intercity.tariffs")}
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {rateCards.map((rc) => (
                        <div
                          key={rc.id}
                          className="p-3 rounded-xl bg-gray-50 dark:bg-[#11241B] border border-gray-100 dark:border-white/5 text-xs space-y-1"
                        >
                          <div className="font-bold text-gray-900 dark:text-white">
                            {rc.name}
                          </div>
                          <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                            {t("landing.intercity.tariffLine", {
                              base: rc.baseFee,
                              perKm: rc.ratePerKm,
                              stop: rc.multiStopSurcharge,
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="bg-emerald-50/60 dark:bg-emerald-950/20 p-4 rounded-2xl border border-emerald-200/60 dark:border-emerald-800/40 text-xs text-emerald-950 dark:text-emerald-200 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                <span>{t("landing.intercity.guaranteeTitle")}</span>
              </div>
              <p className="text-[11px] text-emerald-900/80 dark:text-emerald-300 leading-relaxed">
                {t("landing.intercity.guaranteeDesc")}
              </p>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-white/10">
              <Link
                href="/dashboard/worker"
                prefetch={false}
                className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
              >
                <span>{t("landing.intercity.registerWorker")}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
              <button
                onClick={() => setIsCorridorModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-gray-100 dark:bg-white/10 hover:bg-gray-200 text-xs font-bold transition-colors cursor-pointer"
              >
                {t("landing.intercity.close")}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
