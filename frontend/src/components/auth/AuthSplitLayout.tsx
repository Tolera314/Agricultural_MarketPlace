'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, ShieldCheck, Truck, Users } from 'lucide-react';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { LanguageSelector } from '@/components/layout/LanguageSelector';
import { useT } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';

export interface AuthSplitLayoutProps {
  /** Which side the hero landscape image panel appears on desktop (`lg:`). */
  imageSide: 'left' | 'right';
  headlineTop: string;
  headlineBottomPrefix?: string;
  headlineHighlight: string;
  tagline: string;
  children: React.ReactNode;
}

function AgriMarketBrandMark({ lightText = false }: { lightText?: boolean }) {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 group">
      <svg
        className="w-8 h-8 shrink-0"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path d="M18 4C18 4 23 11 23 18C23 21 21 24 18 25C15 24 13 21 13 18C13 11 18 4 18 4Z" fill="#10B981" />
        <path d="M16 26C16 26 9 24 7 18C5 12 11 9 11 9C11 9 13 16 17 21C17.5 21.6 18 22.2 18 22.2" fill="#059669" />
        <path d="M20 26C20 26 27 24 29 18C31 12 25 9 25 9C25 9 23 16 19 21C18.5 21.6 18 22.2 18 22.2" fill="#34D399" />
        <path d="M18 25V30" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <span
        className={`font-extrabold text-xl tracking-tight leading-none ${
          lightText ? 'text-white' : 'text-[#0A4D31] dark:text-[#34D399]'
        }`}
      >
        AgriMarket
      </span>
    </Link>
  );
}

const PILLARS: { icon: React.ElementType; labelKey: TranslationKey }[] = [
  { icon: Users, labelKey: 'auth.pillar.farmers' },
  { icon: ShieldCheck, labelKey: 'auth.pillar.pricing' },
  { icon: Truck, labelKey: 'auth.pillar.delivery' },
];

export function AuthSplitLayout({
  imageSide,
  headlineTop,
  headlineBottomPrefix = '',
  headlineHighlight,
  tagline,
  children,
}: AuthSplitLayoutProps) {
  const t = useT();
  const imageOrderClass = imageSide === 'left' ? 'lg:order-1' : 'lg:order-2';
  const formOrderClass = imageSide === 'left' ? 'lg:order-2' : 'lg:order-1';

  return (
    <div className="min-h-screen bg-white dark:bg-[#08150F] text-[#113123] dark:text-[#E6F4ED] grid grid-cols-1 lg:grid-cols-2 font-sans transition-colors duration-200">
      {/* DESKTOP HERO IMAGE PANEL: Sticky viewport-height framing with clear transparent photography */}
      <aside
        className={`hidden lg:flex ${imageOrderClass} relative overflow-hidden flex-col justify-between bg-[#EEF6F1] dark:bg-[#062E1D] lg:sticky lg:top-0 lg:h-screen`}
      >
        <Image
          src="/images/signup_landscape_hero.jpg"
          alt={t('auth.imageAlt')}
          fill
          priority
          sizes="50vw"
          className="object-cover object-[22%_32%] opacity-95"
        />

        {/* Light top feather strictly behind brand logo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-white/55 via-white/20 to-transparent"
        />

        {/* Compact lower translucent gradient strictly behind white copy (keeps farmer & hills crisp) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[42%] bg-gradient-to-t from-[#032D1B]/90 via-[#054026]/55 to-transparent"
        />

        {/* Top-left Brand */}
        <div className="relative z-10 px-10 xl:px-12 pt-8">
          <div className="inline-flex items-center px-3.5 py-2 rounded-full bg-white/80 dark:bg-[#0A2218]/85 backdrop-blur-md shadow-xs border border-white/60 dark:border-emerald-900/40">
            <AgriMarketBrandMark />
          </div>
        </div>

        {/* Bottom Editorial Messaging + Value Triad */}
        <div className="relative z-10 px-10 xl:px-12 pb-14 pt-8 max-w-xl">
          <h2 className="text-[34px] xl:text-[42px] font-extrabold text-white tracking-tight leading-[1.12] drop-shadow-sm">
            {headlineTop}
            <br />
            {headlineBottomPrefix}
            <span className="text-[#F5C531]">{headlineHighlight}</span>
          </h2>

          <p className="mt-2.5 text-sm xl:text-[15px] text-white/95 font-medium leading-relaxed drop-shadow-xs">
            {tagline}
          </p>

          <div className="w-12 h-1 rounded-full bg-[#F5C531] my-4" />

          <div className="grid grid-cols-3 divide-x divide-white/25 pt-1">
            {PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.labelKey}
                  className="flex flex-col items-center text-center px-3 first:pl-0 last:pr-0 gap-1.5"
                >
                  <Icon className="w-5 h-5 text-[#C5E8A6]" strokeWidth={1.85} />
                  <span className="text-xs font-semibold text-white/95 tracking-wide">
                    {t(pillar.labelKey)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Decorative Emerald & Gold Wave */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 inset-x-0 w-full h-10 xl:h-11 z-10"
        >
          <path
            d="M0,78 C360,122 960,16 1440,56 L1440,120 L0,120 Z"
            fill="#FACC15"
            fillOpacity="0.92"
          />
          <path
            d="M0,90 C380,126 980,28 1440,72 L1440,120 L0,120 Z"
            fill="#044729"
          />
        </svg>
      </aside>

      {/* FORM PANEL */}
      <div className={`${formOrderClass} flex flex-col min-h-screen bg-white dark:bg-[#08150F]`}>
        {/* Mobile Header */}
        <header className="lg:hidden sticky top-0 z-40 w-full bg-white/95 dark:bg-[#08150F]/95 backdrop-blur-md border-b border-[#E8EFEA] dark:border-[#1A3326] px-4 h-14 flex items-center justify-between">
          <Link
            href="/"
            className="p-2 -ml-2 rounded-lg text-[#0B5D38] dark:text-[#34D399] hover:bg-[#EAF5EE] dark:hover:bg-[#132A20] transition-colors"
            aria-label={t('auth.backHome')}
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <AgriMarketBrandMark />
          <div className="flex items-center gap-2">
            <LanguageSelector />
            <ThemeToggle />
          </div>
        </header>

        {/* Mobile/Tablet Proportional Transparent Scenic Banner */}
        <div className="lg:hidden relative w-full h-44 sm:h-56 overflow-hidden shrink-0 pointer-events-none">
          <Image
            src="/images/signup_landscape_hero.jpg"
            alt={t('auth.imageAltShort')}
            fill
            priority
            sizes="100vw"
            className="object-cover object-[22%_28%] opacity-90"
          />
          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white via-white/45 to-transparent dark:from-[#08150F] dark:via-[#08150F]/55 dark:to-transparent" />
        </div>

        {/* Desktop Top-Right Language & Theme Controls */}
        <div className="hidden lg:flex items-center justify-end gap-2 px-8 pt-6">
          <LanguageSelector />
          <ThemeToggle />
        </div>

        {/* Centered Form Content */}
        <main className="flex-1 flex items-center justify-center px-6 sm:px-10 lg:px-14 xl:px-20 pb-10 pt-2 lg:py-8">
          <div className="w-full max-w-[420px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
