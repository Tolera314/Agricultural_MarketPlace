import React from 'react';
import Link from 'next/link';

interface AgriMarketMarkProps {
  className?: string;
  withBadge?: boolean;
  badgeClassName?: string;
}

/**
 * Official AgriMarket 3-leaf emerald seedling brand mark.
 * Shared across browser favicons, sidebars, headers, and auth pages.
 */
export function AgriMarketMark({
  className = 'w-5 h-5',
  withBadge = false,
  badgeClassName = 'w-8 h-8 rounded-xl bg-[#10B981]/20 flex items-center justify-center shrink-0',
}: AgriMarketMarkProps) {
  const svg = (
    <svg
      className={className}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M18 4C18 4 23 11 23 18C23 21 21 24 18 25C15 24 13 21 13 18C13 11 18 4 18 4Z"
        fill="#10B981"
      />
      <path
        d="M16 26C16 26 9 24 7 18C5 12 11 9 11 9C11 9 13 16 17 21C17.5 21.6 18 22.2 18 22.2"
        fill="#059669"
      />
      <path
        d="M20 26C20 26 27 24 29 18C31 12 25 9 25 9C25 9 23 16 19 21C18.5 21.6 18 22.2 18 22.2"
        fill="#34D399"
      />
      <path
        d="M18 25V30"
        stroke="#059669"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );

  if (!withBadge) return svg;

  return <div className={badgeClassName}>{svg}</div>;
}

interface AgriMarketLogoProps {
  href?: string;
  subtitle?: string;
  variant?: 'sidebar' | 'header' | 'footer' | 'auth';
  className?: string;
}

export function AgriMarketLogo({
  href = '/',
  subtitle,
  variant = 'sidebar',
  className = '',
}: AgriMarketLogoProps) {
  if (variant === 'header') {
    return (
      <span className={`flex items-center gap-2 sm:gap-2.5 ${className}`}>
        <AgriMarketMark withBadge badgeClassName="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#0A3323] dark:bg-[#10B981]/20 flex items-center justify-center shrink-0 shadow-xs" className="w-5 h-5 sm:w-6 sm:h-6" />
        <span className="flex flex-col">
          <span className="font-extrabold text-lg sm:text-xl text-[#075C3B] dark:text-[#34D399] tracking-tight leading-none">
            AgriMarket
          </span>
          <span className="text-[9px] sm:text-[10px] text-[#4B6B58] dark:text-[#8BB39F] font-medium tracking-wider uppercase mt-0.5 sm:mt-1">
            {subtitle || 'Fresh Farm Network'}
          </span>
        </span>
      </span>
    );
  }

  if (variant === 'footer') {
    return (
      <div className={`flex items-center gap-2.5 ${className}`}>
        <AgriMarketMark
          withBadge
          badgeClassName="w-9 h-9 rounded-xl bg-[#0A3323] dark:bg-[#18352A] flex items-center justify-center shrink-0 shadow-xs"
          className="w-6 h-6"
        />
        <span className="text-xl font-extrabold tracking-tight text-[#11382B] dark:text-[#E6F4ED]">
          AgriMarket
        </span>
      </div>
    );
  }

  if (variant === 'auth') {
    return (
      <Link href={href} className={`inline-flex items-center gap-2.5 group ${className}`}>
        <AgriMarketMark
          withBadge
          badgeClassName="w-9 h-9 rounded-xl bg-[#0A3323] dark:bg-[#10B981]/20 flex items-center justify-center shrink-0 shadow-xs"
          className="w-6 h-6"
        />
        <div className="flex flex-col">
          <span className="font-extrabold text-lg sm:text-xl text-[#075C3B] dark:text-[#34D399] tracking-tight leading-none">
            AgriMarket
          </span>
          <span className="text-[9px] sm:text-[10px] text-[#476C57] dark:text-[#88B8A0] font-semibold tracking-wider uppercase mt-0.5">
            {subtitle || 'Farmers · Buyers · Better Tomorrow'}
          </span>
        </div>
      </Link>
    );
  }

  return (
    <Link href={href} className={`flex items-center gap-2.5 ${className}`}>
      <AgriMarketMark
        withBadge
        badgeClassName="w-8 h-8 rounded-xl bg-[#10B981]/20 flex items-center justify-center shrink-0"
        className="w-5 h-5"
      />
      <div>
        <span className="font-black text-white text-base tracking-tight leading-none">
          AgriMarket
        </span>
        {subtitle && (
          <p className="text-[9px] text-[#71A88F] font-semibold tracking-wider uppercase mt-0.5">
            {subtitle}
          </p>
        )}
      </div>
    </Link>
  );
}
