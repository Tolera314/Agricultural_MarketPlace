'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  DollarSign,
  Menu,
  Users,
  ClipboardList,
  ShieldCheck,
  Compass,
  Clock,
  ShoppingBag,
  MessageSquare,
  type LucideIcon,
} from 'lucide-react';

export interface BottomNavItem {
  id: string;
  label?: string;
  labelKey?: TranslationKey;
  icon: LucideIcon;
  href?: string;
  badge?: number | string;
  action?: () => void;
}

interface MobileBottomNavProps {
  items: BottomNavItem[];
  activeId?: string;
  onOpenMenu?: () => void;
  className?: string;
}

/**
 * MobileBottomNav: Native app-style sticky bottom tab navigation bar for smartphones & small screens.
 * Features safe area insets (iOS home bar / Android gestures), active state indicators,
 * micro-animations, and a dedicated "More / Menu" drawer trigger.
 */
export function MobileBottomNav({
  items,
  activeId,
  onOpenMenu,
  className = '',
}: MobileBottomNavProps) {
  const pathname = usePathname();
  const { t } = useLanguage();

  return (
    <nav
      aria-label={t('nav.mobileNavAria')}
      className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#071912]/95 backdrop-blur-xl border-t border-gray-200/90 dark:border-[#143B2B] shadow-[0_-4px_24px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_24px_rgba(0,0,0,0.4)] transition-colors duration-200 ${className}`}
      style={{
        paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 8px)',
      }}
    >
      <div className="flex items-center justify-around px-1 pt-1.5 pb-1 max-w-lg mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeId === item.id ||
            (item.href &&
              (pathname === item.href ||
                (item.href !== '/dashboard/farmer' &&
                  item.href !== '/dashboard/admin' &&
                  item.href !== '/dashboard/superadmin' &&
                  pathname?.startsWith(item.href))));

          const content = (
            <div className="flex flex-col items-center justify-center relative w-full py-1">
              {/* Active pill background highlight */}
              <div
                className={`relative px-3 py-1 rounded-2xl transition-all duration-200 ${
                  isActive
                    ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 scale-105'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                }`}
              >
                <Icon
                  className={`w-5 h-5 transition-transform duration-150 ${
                    isActive ? 'stroke-[2.4]' : 'stroke-[1.8]'
                  }`}
                />

                {/* Badge indicator */}
                {Boolean(item.badge) && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-black flex items-center justify-center shadow-xs">
                    {item.badge}
                  </span>
                )}
              </div>

              {/* Label */}
              <span
                className={`text-[10px] mt-0.5 tracking-tight transition-colors duration-150 ${
                  isActive
                    ? 'font-black text-emerald-900 dark:text-emerald-200'
                    : 'font-semibold text-gray-500 dark:text-gray-400'
                }`}
              >
                {item.labelKey ? t(item.labelKey) : item.label ?? ''}
              </span>

              {/* Active Dot Indicator */}
              {isActive && (
                <span className="w-1 h-1 rounded-full bg-emerald-600 dark:bg-emerald-400 mt-0.5 animate-in fade-in zoom-in duration-150" />
              )}
            </div>
          );

          if (item.href) {
            const isProtected = item.href.startsWith('/dashboard') || item.href.startsWith('/onboarding');
            return (
              <Link
                key={item.id}
                href={item.href}
                prefetch={isProtected ? false : undefined}
                className="flex-1 flex flex-col items-center justify-center select-none active:scale-95 transition-transform duration-100 cursor-pointer min-w-0"
              >
                {content}
              </Link>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={item.action}
              className="flex-1 flex flex-col items-center justify-center select-none active:scale-95 transition-transform duration-100 cursor-pointer min-w-0"
            >
              {content}
            </button>
          );
        })}

        {/* Dedicated 5th Menu Tab if onOpenMenu is supplied and not already in items */}
        {onOpenMenu && !items.some((i) => i.id === 'menu') && (
          <button
            type="button"
            onClick={onOpenMenu}
            className="flex-1 flex flex-col items-center justify-center select-none active:scale-95 transition-transform duration-100 cursor-pointer min-w-0"
            aria-label={t('nav.openFullMenu')}
          >
            <div className="flex flex-col items-center justify-center relative w-full py-1">
              <div className="px-3 py-1 rounded-2xl text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors">
                <Menu className="w-5 h-5 stroke-[1.8]" />
              </div>
              <span className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 mt-0.5 tracking-tight">
                {t('nav.menu')}
              </span>
            </div>
          </button>
        )}
      </div>
    </nav>
  );
}

// =========================================================================
// Specialized Pre-Configured Tab Bars for each Dashboard Role
// =========================================================================

/**
 * Farmer Mobile Bottom Navigation:
 * Overview -> Products -> Orders -> Earnings -> Menu
 */
export function FarmerBottomNav({
  onOpenMenu,
  pendingOrdersCount,
}: {
  onOpenMenu: () => void;
  pendingOrdersCount?: number;
}) {
  const items: BottomNavItem[] = [
    { id: 'dashboard', labelKey: 'nav.overview', href: '/dashboard/farmer', icon: LayoutDashboard },
    { id: 'products', labelKey: 'nav.products', href: '/dashboard/farmer/products', icon: Package },
    {
      id: 'orders',
      labelKey: 'nav.orders',
      href: '/dashboard/farmer/orders',
      icon: ShoppingCart,
      badge: pendingOrdersCount && pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
    },
    { id: 'earnings', labelKey: 'nav.earnings', href: '/dashboard/farmer/earnings', icon: DollarSign },
    { id: 'menu', labelKey: 'nav.menu', icon: Menu, action: onOpenMenu },
  ];

  return <MobileBottomNav items={items} onOpenMenu={onOpenMenu} />;
}

/**
 * Delivery Worker Mobile Bottom Navigation:
 * Radar -> Active -> Earnings -> History -> Menu
 */
export function WorkerBottomNav({
  activeSection,
  onSelectSection,
  onOpenMenu,
  activeJobsCount,
  availableOrdersCount,
}: {
  activeSection: string;
  onSelectSection: (section: any) => void;
  onOpenMenu: () => void;
  activeJobsCount?: number;
  availableOrdersCount?: number;
}) {
  const items: BottomNavItem[] = [
    {
      id: 'offers',
      labelKey: 'nav.requests',
      icon: Compass,
      badge: availableOrdersCount && availableOrdersCount > 0 ? availableOrdersCount : undefined,
      action: () => onSelectSection('offers'),
    },
    {
      id: 'active',
      labelKey: 'nav.active',
      icon: Truck,
      badge: activeJobsCount && activeJobsCount > 0 ? activeJobsCount : undefined,
      action: () => onSelectSection('active'),
    },
    { id: 'earnings', labelKey: 'nav.earnings', icon: DollarSign, action: () => onSelectSection('earnings') },
    { id: 'deliveries', labelKey: 'nav.deliveries', icon: Clock, action: () => onSelectSection('deliveries') },
    { id: 'menu', labelKey: 'nav.menu', icon: Menu, action: onOpenMenu },
  ];

  return <MobileBottomNav items={items} activeId={activeSection} onOpenMenu={onOpenMenu} />;
}

/**
 * Buyer Mobile Bottom Navigation:
 * Market -> Orders -> Cart -> Messages -> Menu
 */
export function BuyerBottomNav({
  activeTab,
  onSelectTab,
  onOpenMenu,
  cartCount,
  activeOrdersCount,
}: {
  activeTab: string;
  onSelectTab: (tab: any) => void;
  onOpenMenu: () => void;
  cartCount?: number;
  activeOrdersCount?: number;
}) {
  const items: BottomNavItem[] = [
    { id: 'overview', labelKey: 'nav.market', icon: ShoppingBag, action: () => onSelectTab('overview') },
    {
      id: 'orders',
      labelKey: 'nav.orders',
      icon: Package,
      badge: activeOrdersCount && activeOrdersCount > 0 ? activeOrdersCount : undefined,
      action: () => onSelectTab('orders'),
    },
    { id: 'cart', labelKey: 'nav.cart', icon: ShoppingCart, badge: cartCount && cartCount > 0 ? cartCount : undefined, action: () => onSelectTab('cart') },
    { id: 'messages', labelKey: 'nav.messages', icon: MessageSquare, action: () => onSelectTab('messages') },
    { id: 'menu', labelKey: 'nav.menu', icon: Menu, action: onOpenMenu },
  ];

  return <MobileBottomNav items={items} activeId={activeTab} onOpenMenu={onOpenMenu} />;
}

/**
 * Admin Mobile Bottom Navigation:
 * Dashboard -> Products -> Farmers -> Orders -> Menu
 */
export function AdminBottomNav({ onOpenMenu }: { onOpenMenu: () => void }) {
  const items: BottomNavItem[] = [
    { id: 'dashboard', labelKey: 'header.dashboard', href: '/dashboard/admin', icon: LayoutDashboard },
    { id: 'products', labelKey: 'nav.products', href: '/dashboard/admin/products', icon: Package },
    { id: 'farmers', labelKey: 'nav.farmers', href: '/dashboard/admin/farmers', icon: Users },
    { id: 'orders', labelKey: 'nav.orders', href: '/dashboard/admin/orders', icon: ClipboardList },
    { id: 'menu', labelKey: 'nav.menu', icon: Menu, action: onOpenMenu },
  ];

  return <MobileBottomNav items={items} onOpenMenu={onOpenMenu} />;
}

/**
 * Superadmin Mobile Bottom Navigation:
 * Overview -> Users -> Commissions -> Audit -> Menu
 */
export function SuperadminBottomNav({ onOpenMenu }: { onOpenMenu: () => void }) {
  const items: BottomNavItem[] = [
    { id: 'dashboard', labelKey: 'nav.overview', href: '/dashboard/superadmin', icon: LayoutDashboard },
    { id: 'users', labelKey: 'nav.users', href: '/dashboard/superadmin/users', icon: Users },
    { id: 'commissions', labelKey: 'nav.commissions', href: '/dashboard/superadmin/commissions', icon: DollarSign },
    { id: 'audit-logs', labelKey: 'nav.audit', href: '/dashboard/superadmin/audit-logs', icon: ShieldCheck },
    { id: 'menu', labelKey: 'nav.menu', icon: Menu, action: onOpenMenu },
  ];

  return <MobileBottomNav items={items} onOpenMenu={onOpenMenu} />;
}

