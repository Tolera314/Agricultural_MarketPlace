"use client";

import React, { useMemo, useState } from "react";
import {
  Star,
  ChevronLeft,
  ChevronRight,
  MessageSquareQuote,
  Quote,
  ShieldCheck,
  MapPin,
  Sprout,
  Truck,
} from "lucide-react";
import { PublicTestimonial, PublicTestimonialSummary } from "@/types";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useT } from "@/context/LanguageContext";

interface TestimonialsProps {
  testimonials?: PublicTestimonial[];
  summary?: PublicTestimonialSummary | null;
  loading?: boolean;
}

type RoleFilter = "ALL" | "BUYER" | "FARMER" | "DELIVERY_WORKER";

function formatTestimonialDate(raw?: string | null): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

export const Testimonials: React.FC<TestimonialsProps> = ({
  testimonials = [],
  summary = null,
  loading = false,
}) => {
  const t = useT();
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [desktopPage, setDesktopPage] = useState(0);
  const [mobileIndex, setMobileIndex] = useState(0);

  const availableRoles = useMemo(() => {
    const roles = new Set<string>();
    for (const item of testimonials) {
      roles.add(item.reviewerRole || "BUYER");
    }
    return roles;
  }, [testimonials]);

  const filteredTestimonials = useMemo(() => {
    if (roleFilter === "ALL") return testimonials;
    return testimonials.filter((item) => (item.reviewerRole || "BUYER") === roleFilter);
  }, [testimonials, roleFilter]);

  const desktopPageSize = 3;
  const totalDesktopPages = Math.max(1, Math.ceil(filteredTestimonials.length / desktopPageSize));
  const safeDesktopPage = desktopPage % totalDesktopPages;
  const visibleDesktopCards = filteredTestimonials.slice(
    safeDesktopPage * desktopPageSize,
    safeDesktopPage * desktopPageSize + desktopPageSize
  );

  const safeMobileIndex =
    filteredTestimonials.length > 0 ? mobileIndex % filteredTestimonials.length : 0;

  const computedSummary = useMemo(() => {
    if (summary && summary.totalReviews > 0) return summary;
    if (testimonials.length === 0) return null;
    const avg =
      testimonials.reduce((acc, item) => acc + (Number(item.rating) || 5), 0) /
      testimonials.length;
    return {
      averageRating: Number(avg.toFixed(1)),
      totalReviews: testimonials.length,
      verifiedCount: testimonials.filter((item) => item.isVerified !== false).length,
    };
  }, [summary, testimonials]);

  const handleRoleChange = (nextRole: RoleFilter) => {
    setRoleFilter(nextRole);
    setDesktopPage(0);
    setMobileIndex(0);
  };

  const renderCard = (testimonial: PublicTestimonial, isMobileCard = false) => {
    const dateLabel = formatTestimonialDate(testimonial.createdAt);
    const stars = Math.min(5, Math.max(1, Math.round(testimonial.rating || 5)));

    return (
      <article
        key={testimonial.id}
        className={`group relative overflow-hidden rounded-3xl bg-white dark:bg-[#0F211A] border border-[#DCE8E0] dark:border-[#1B3A2E] p-6 sm:p-7 shadow-xs hover:shadow-xl hover:-translate-y-0.5 hover:border-[#075C3B]/35 dark:hover:border-[#10B981]/45 transition-all duration-300 flex flex-col justify-between ${
          isMobileCard ? "min-h-[250px]" : "h-full"
        }`}
      >
        {/* Subtle Decorative Watermark Quote */}
        <Quote
          className="w-14 h-14 text-[#075C3B]/[0.06] dark:text-[#34D399]/[0.07] absolute top-4 right-5 pointer-events-none select-none transition-transform duration-300 group-hover:scale-110"
          aria-hidden="true"
        />

        <div className="relative z-10 flex-1 flex flex-col">
          {/* Stars & Verified Pill */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-0.5" aria-label={`${stars} out of 5 stars`}>
              {[...Array(5)].map((_, i) => (
                <Star
                  key={i}
                  className={`w-4 h-4 ${
                    i < stars
                      ? "fill-amber-400 text-amber-400"
                      : "text-gray-200 dark:text-gray-700"
                  }`}
                />
              ))}
            </div>

            {testimonial.isVerified !== false && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E8F5EE] dark:bg-[#133829] text-[#075C3B] dark:text-[#34D399] text-[10px] font-extrabold uppercase tracking-wider border border-[#CDE6D8] dark:border-[#1E4F3B]">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span>{t("landing.testimonials.verifiedOrder")}</span>
              </span>
            )}
          </div>

          {/* Quote */}
          <blockquote className="text-sm sm:text-[15px] text-[#284438] dark:text-[#CFE3D9] leading-relaxed font-medium flex-1">
            &ldquo;{testimonial.quote}&rdquo;
          </blockquote>

          {/* Context Chip (Produce / Delivery Partner) */}
          {testimonial.contextLabel && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F5F9F6] dark:bg-[#0A1813] border border-[#E2ECE6] dark:border-[#1A352A] text-[11px] font-semibold text-[#3C6151] dark:text-[#90BAA6]">
                {testimonial.reviewerRole === "DELIVERY_WORKER" ||
                testimonial.contextLabel === "Delivery Service" ? (
                  <Truck className="w-3 h-3 text-[#075C3B] dark:text-[#34D399]" />
                ) : (
                  <Sprout className="w-3 h-3 text-[#075C3B] dark:text-[#34D399]" />
                )}
                <span>{testimonial.contextLabel}</span>
              </span>
            </div>
          )}

          {/* Optional Farmer / Partner Reply */}
          {testimonial.farmerReply && (
            <div className="mt-3 p-2.5 rounded-xl bg-[#F4FAF6] dark:bg-[#0A1A14] border-l-2 border-[#075C3B] dark:border-[#10B981] text-[11px] text-[#456859] dark:text-[#99BEAD]">
              <span className="font-bold text-[#075C3B] dark:text-[#34D399]">
                {t("landing.testimonials.replyPrefix")}{" "}
              </span>
              <span>{testimonial.farmerReply}</span>
            </div>
          )}
        </div>

        {/* Author Footer */}
        <div className="relative z-10 flex items-center justify-between gap-3 pt-4 mt-5 border-t border-[#EDF3EE] dark:border-[#183328]">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              src={testimonial.avatarUrl}
              name={testimonial.name}
              size="lg"
              className="ring-2 ring-[#CBE6D4] dark:ring-[#1E4A38] ring-offset-2 ring-offset-white dark:ring-offset-[#0F211A] shrink-0"
            />
            <div className="min-w-0">
              <h4 className="text-sm font-extrabold text-[#11382B] dark:text-[#EDF7F1] truncate">
                {testimonial.name}
              </h4>
              <p className="text-xs font-semibold text-[#075C3B] dark:text-[#34D399] truncate">
                {testimonial.role}
              </p>
              <p className="text-[11px] text-[#5B7A6C] dark:text-[#86A898] flex items-center gap-1 truncate mt-0.5">
                <MapPin className="w-3 h-3 shrink-0 opacity-75" />
                <span className="truncate">
                  {testimonial.location}
                  {dateLabel ? ` · ${dateLabel}` : ""}
                </span>
              </p>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <section
      id="testimonials"
      className="relative py-12 sm:py-16 px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-[#EDF3EF] dark:border-[#1A3329] scroll-mt-20"
    >
      {/* Editorial Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8 sm:mb-10">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F5E9] dark:bg-[#163327] text-[#075C3B] dark:text-[#34D399] text-xs font-bold tracking-wide mb-3 border border-emerald-200/60 dark:border-emerald-800/40">
            <MessageSquareQuote className="w-3.5 h-3.5" />
            <span>{t("landing.testimonials.badge")}</span>
          </div>

          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#11382B] dark:text-[#E8F7EE] tracking-tight">
            {t("landing.testimonials.title")}
          </h2>
          <p className="mt-2 text-xs sm:text-base text-[#4A675B] dark:text-[#88A89A] leading-relaxed">
            {t("landing.testimonials.subtitle")}
          </p>
        </div>

        {/* Live Aggregate Rating Pill + Filter Chips */}
        {!loading && testimonials.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
            {computedSummary && computedSummary.averageRating !== null && (
              <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white dark:bg-[#0F211A] border border-[#DCE8E0] dark:border-[#1B3A2E] shadow-2xs">
                <div className="flex items-center gap-1">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  <span className="text-base font-extrabold text-[#11382B] dark:text-[#E8F7EE]">
                    {computedSummary.averageRating.toFixed(1)}
                  </span>
                  <span className="text-xs font-semibold text-[#6B877B] dark:text-[#86A898]">
                    / 5.0
                  </span>
                </div>
                <span className="w-px h-4 bg-[#DCE8E0] dark:bg-[#1E3F32]" aria-hidden="true" />
                <span className="text-xs font-semibold text-[#4A675B] dark:text-[#9ABDB0]">
                  {t("landing.testimonials.reviewsLabel", {
                    count: computedSummary.totalReviews,
                  })}
                </span>
              </div>
            )}

            {availableRoles.size > 1 && (
              <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-[#EEF5F0] dark:bg-[#0C1C16] border border-[#DAE6DF] dark:border-[#1A352A]">
                {(
                  [
                    { key: "ALL", label: t("landing.testimonials.allRoles") },
                    ...(availableRoles.has("BUYER")
                      ? [{ key: "BUYER", label: t("landing.testimonials.buyers") }]
                      : []),
                    ...(availableRoles.has("FARMER")
                      ? [{ key: "FARMER", label: t("landing.testimonials.farmers") }]
                      : []),
                    ...(availableRoles.has("DELIVERY_WORKER")
                      ? [{ key: "DELIVERY_WORKER", label: t("landing.testimonials.couriers") }]
                      : []),
                  ] as Array<{ key: RoleFilter; label: string }>
                ).map((pill) => {
                  const active = roleFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => handleRoleChange(pill.key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? "bg-[#075C3B] text-white dark:bg-[#10B981] dark:text-[#042419] shadow-2xs"
                          : "text-[#4A675B] dark:text-[#8EB3A2] hover:text-[#11382B] dark:hover:text-white"
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-[#0F211A] rounded-3xl p-6 border border-[#DCE8E0] dark:border-[#1B3A2E] animate-pulse space-y-4"
            >
              <div className="flex justify-between">
                <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded w-24" />
                <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded-full w-20" />
              </div>
              <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded w-full" />
              <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded w-5/6" />
              <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded w-2/3" />
              <div className="pt-4 border-t border-[#EDF3EE] dark:border-[#183328] flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-gray-200 dark:bg-gray-800 shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 bg-gray-200 dark:bg-gray-800 rounded w-1/2" />
                  <div className="h-3 bg-gray-200 dark:bg-gray-800 rounded w-1/3" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : filteredTestimonials.length === 0 ? (
        <div className="bg-white dark:bg-[#0F211A] rounded-3xl p-8 border border-[#DCE8E0] dark:border-[#1B3A2E] text-center max-w-2xl mx-auto shadow-xs">
          <p className="text-sm font-bold text-[#11382B] dark:text-[#EDF7F1]">
            {t("landing.testimonials.emptyTitle")}
          </p>
          <p className="text-xs text-[#638275] dark:text-[#7A9C8D] mt-1">
            {t("landing.testimonials.emptyDesc")}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop 3-Column Interactive Grid & Carousel */}
          <div className="hidden md:block">
            <div
              className={`grid gap-5 ${
                visibleDesktopCards.length === 1
                  ? "grid-cols-1 max-w-lg mx-auto"
                  : visibleDesktopCards.length === 2
                    ? "grid-cols-2 max-w-4xl mx-auto"
                    : "grid-cols-3"
              }`}
            >
              {visibleDesktopCards.map((item) => renderCard(item, false))}
            </div>

            {totalDesktopPages > 1 && (
              <div className="mt-7 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setDesktopPage((prev) =>
                      prev === 0 ? totalDesktopPages - 1 : prev - 1
                    )
                  }
                  aria-label={t("landing.testimonials.prevAria")}
                  className="w-9 h-9 rounded-full bg-white dark:bg-[#0F211A] border border-[#D4E2DA] dark:border-[#1D4032] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center hover:bg-[#E8F5EE] dark:hover:bg-[#163327] transition-colors cursor-pointer shadow-2xs"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-2">
                  {[...Array(totalDesktopPages)].map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setDesktopPage(idx)}
                      aria-label={t("landing.testimonials.slideAria", { n: idx + 1 })}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        safeDesktopPage === idx
                          ? "w-7 bg-[#075C3B] dark:bg-[#10B981]"
                          : "w-2 bg-[#CEDED4] dark:bg-[#1D4032] hover:bg-[#9DC0AE]"
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setDesktopPage((prev) =>
                      prev === totalDesktopPages - 1 ? 0 : prev + 1
                    )
                  }
                  aria-label={t("landing.testimonials.nextAria")}
                  className="w-9 h-9 rounded-full bg-white dark:bg-[#0F211A] border border-[#D4E2DA] dark:border-[#1D4032] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center hover:bg-[#E8F5EE] dark:hover:bg-[#163327] transition-colors cursor-pointer shadow-2xs"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Mobile Interactive Carousel (< 768px) */}
          <div className="md:hidden">
            {renderCard(filteredTestimonials[safeMobileIndex], true)}

            {filteredTestimonials.length > 1 && (
              <div className="flex items-center justify-between gap-3 mt-4 px-1">
                <button
                  type="button"
                  onClick={() =>
                    setMobileIndex((prev) =>
                      prev === 0 ? filteredTestimonials.length - 1 : prev - 1
                    )
                  }
                  aria-label={t("landing.testimonials.prevAria")}
                  className="w-9 h-9 rounded-full bg-white dark:bg-[#0F211A] border border-[#D4E2DA] dark:border-[#1D4032] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center hover:bg-[#E8F5EE] cursor-pointer shadow-2xs"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="flex justify-center items-center gap-1.5">
                  {filteredTestimonials.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setMobileIndex(idx)}
                      aria-label={t("landing.testimonials.slideAria", { n: idx + 1 })}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        safeMobileIndex === idx
                          ? "w-6 bg-[#075C3B] dark:bg-[#10B981]"
                          : "w-2 bg-[#CEDED4] dark:bg-[#1D4032]"
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setMobileIndex((prev) =>
                      prev === filteredTestimonials.length - 1 ? 0 : prev + 1
                    )
                  }
                  aria-label={t("landing.testimonials.nextAria")}
                  className="w-9 h-9 rounded-full bg-white dark:bg-[#0F211A] border border-[#D4E2DA] dark:border-[#1D4032] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center hover:bg-[#E8F5EE] cursor-pointer shadow-2xs"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
