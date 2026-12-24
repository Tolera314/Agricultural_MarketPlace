"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUp,
  FileText,
  Languages,
  ListTree,
  Mail,
  Phone,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { Header, Footer } from "@/components/layout";
import { useT } from "@/context/LanguageContext";
import {
  LEGAL_DOC_VERSION,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_LAST_UPDATED,
  PRIVACY_CONTACT_EMAIL,
  SUPPORT_CONTACT_EMAIL,
  SUPPORT_CONTACT_PHONE,
  type LegalSection,
} from "@/lib/legal/common";

interface LegalDocumentPageProps {
  /** Accent icon shown in the eyebrow pill. */
  eyebrowIcon: "privacy" | "terms";
  /** Localized title key (h1). */
  titleKey: "privacy.title" | "terms.title";
  /** Localized eyebrow pill key. */
  eyebrowKey: "privacy.eyebrow" | "terms.eyebrow";
  /** Ordered document sections with English authoritative bodies. */
  sections: LegalSection[];
  /** Path of the counterpart legal document for cross-links. */
  counterpartHref: "/privacy" | "/terms";
  /** Label key for the counterpart cross-link. */
  counterpartLabelKey: "footer.privacyPolicy" | "footer.termsOfService";
}

/**
 * Shared, print-friendly, localized shell for the /privacy and /terms routes.
 * Headings, navigation chrome, and banners come from the i18n dictionaries so the
 * language selector keeps working; the authoritative legal body text is English-only
 * and the localized translation notice discloses that honestly.
 */
export const LegalDocumentPage: React.FC<LegalDocumentPageProps> = ({
  eyebrowIcon,
  titleKey,
  eyebrowKey,
  sections,
  counterpartHref,
  counterpartLabelKey,
}) => {
  const t = useT();
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 600);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const EyebrowIcon = eyebrowIcon === "privacy" ? ShieldCheck : Scale;

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#E8F7EE] flex flex-col font-sans transition-colors">
      <div className="print:hidden">
        <Header />
      </div>
      <div className="h-16 sm:h-20 shrink-0 print:hidden" aria-hidden="true" />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 flex-1 w-full">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#075C3B] dark:text-[#34D399] hover:underline mb-6 print:hidden"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t("legal.backHome")}</span>
        </Link>

        <div className="bg-white dark:bg-[#11221C] border border-[#DEECE2] dark:border-[#1E3A2F] rounded-3xl p-6 sm:p-10 shadow-sm print:shadow-none print:border-0 print:p-0 space-y-8">
          {/* Document header */}
          <header className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#075C3B] dark:text-[#34D399] text-xs font-bold">
              <EyebrowIcon className="w-3.5 h-3.5" />
              <span>{t(eyebrowKey)}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#11382B] dark:text-[#EDF7F1]">
              {t(titleKey)}
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
              {t("legal.lastUpdated", { date: LEGAL_LAST_UPDATED })} ·{" "}
              {t("legal.effectiveDate", { date: LEGAL_EFFECTIVE_DATE })} ·{" "}
              {t("legal.version", { version: LEGAL_DOC_VERSION })}
            </p>
          </header>

          {/* Honest localization + legal review notices */}
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 p-4 space-y-2">
            <div className="flex items-start gap-2">
              <Languages className="w-4 h-4 mt-0.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                {t("legal.translationNotice")}
              </p>
            </div>
            <div className="flex items-start gap-2">
              <FileText className="w-4 h-4 mt-0.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                {t("legal.reviewNotice")}
              </p>
            </div>
          </div>

          {/* Table of contents */}
          <nav
            aria-label={t("legal.tocAria")}
            className="rounded-2xl border border-[#DEECE2] dark:border-[#1E3A2F] bg-[#F7FBF8] dark:bg-white/5 p-4 sm:p-5"
          >
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#11382B] dark:text-[#EDF7F1] mb-3">
              <ListTree className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t("legal.tocTitle")}</span>
            </p>
            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 list-decimal list-inside">
              {sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="text-xs sm:text-[13px] text-[#075C3B] dark:text-[#34D399] hover:underline"
                  >
                    {t(section.headingKey)}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          {/* Document sections */}
          {sections.map((section, index) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-heading`}
              className="space-y-3 scroll-mt-24"
            >
              <h2
                id={`${section.id}-heading`}
                className="text-base sm:text-lg font-bold text-[#11382B] dark:text-[#EDF7F1] flex items-baseline gap-2"
              >
                <span className="text-emerald-600 dark:text-emerald-400 font-extrabold tabular-nums">
                  {index + 1}.
                </span>
                <span>{t(section.headingKey)}</span>
              </h2>
              {section.paragraphs.map((paragraph, pIndex) => (
                <p
                  key={pIndex}
                  className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed"
                >
                  {paragraph}
                </p>
              ))}
            </section>
          ))}

          {/* Contact + counterpart cross-link */}
          <section className="rounded-2xl border border-[#DEECE2] dark:border-[#1E3A2F] bg-[#F7FBF8] dark:bg-white/5 p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#11382B] dark:text-[#EDF7F1] flex items-center gap-2">
              <Mail className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t("legal.contactTitle")}</span>
            </h2>
            <ul className="space-y-1.5 text-xs sm:text-sm text-gray-600 dark:text-gray-300">
              <li>
                <a
                  href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
                  className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline"
                >
                  {PRIVACY_CONTACT_EMAIL}
                </a>
                <span className="ml-1">— {t("legal.contactPrivacyRole")}</span>
              </li>
              <li>
                <a
                  href={`mailto:${SUPPORT_CONTACT_EMAIL}`}
                  className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline"
                >
                  {SUPPORT_CONTACT_EMAIL}
                </a>
                <span className="ml-1">— {t("legal.contactSupportRole")}</span>
              </li>
              <li className="flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{SUPPORT_CONTACT_PHONE}</span>
              </li>
            </ul>
            <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300">
              {t("legal.seeAlso")}{" "}
              <Link
                href={counterpartHref}
                prefetch={false}
                className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline"
              >
                {t(counterpartLabelKey)}
              </Link>
              .
            </p>
          </section>
        </div>
      </main>

      {/* Back to top */}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        aria-label={t("legal.backToTopAria")}
        className={`print:hidden fixed bottom-6 left-4 sm:left-6 z-40 inline-flex items-center gap-2 rounded-full bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white px-4 py-2.5 text-xs font-bold shadow-xl border border-emerald-400/30 transition-all cursor-pointer ${
          showBackToTop
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-4 pointer-events-none"
        }`}
      >
        <ArrowUp className="w-4 h-4" />
        <span>{t("legal.backToTop")}</span>
      </button>

      <div className="print:hidden">
        <Footer />
      </div>
    </div>
  );
};
