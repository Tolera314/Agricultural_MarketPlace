'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { adminApi } from '@/lib/adminApi';
import { useT } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';
import {
  LayoutDashboard,
  Package,
  Users,
  ShoppingBag,
  Truck,
  ClipboardList,
  ArrowLeftRight,
  MapPin,
  CreditCard,
  FileText,
  Settings,
  ShieldCheck,
  ShieldAlert,
  Headphones,
  ChevronRight,
  ChevronDown,
  Tags,
  X,
  ArrowUpRight,
  Banknote,
} from 'lucide-react';

interface NavSubItem {
  nameKey: TranslationKey;
  href: string;
  icon: React.ElementType;
}

interface NavItem {
  nameKey: TranslationKey;
  href: string;
  icon: React.ElementType;
  children?: NavSubItem[];
}

const NAV_ITEMS: NavItem[] = [
  { nameKey: 'admin.nav.dashboard', href: '/dashboard/admin', icon: LayoutDashboard },
  { nameKey: 'admin.nav.productManagement', href: '/dashboard/admin/products', icon: Package },
  { nameKey: 'admin.nav.categories', href: '/dashboard/admin/categories', icon: Tags },
  { nameKey: 'nav.farmers', href: '/dashboard/admin/farmers', icon: Users },
  { nameKey: 'admin.nav.buyers', href: '/dashboard/admin/buyers', icon: ShoppingBag },
  { nameKey: 'admin.nav.deliveryWorkers', href: '/dashboard/admin/workers', icon: Truck },
  { nameKey: 'admin.nav.orders', href: '/dashboard/admin/orders', icon: ClipboardList },
  { nameKey: 'admin.nav.intercity', href: '/dashboard/admin/intercity', icon: ArrowLeftRight },
  { nameKey: 'admin.nav.marketsRegions', href: '/dashboard/admin/markets', icon: MapPin },
  {
    nameKey: 'admin.nav.transactions',
    href: '/dashboard/admin/transactions',
    icon: CreditCard,
    children: [
      {
        nameKey: 'admin.nav.transactionsWithdrawals',
        href: '/dashboard/admin/transactions/withdrawals',
        icon: ArrowUpRight,
      },
      {
        nameKey: 'admin.nav.transactionsPayments',
        href: '/dashboard/admin/transactions/payments',
        icon: CreditCard,
      },
      {
        nameKey: 'admin.nav.transactionsReconciliations',
        href: '/dashboard/admin/transactions/reconciliations',
        icon: Banknote,
      },
    ],
  },
  { nameKey: 'admin.nav.reports', href: '/dashboard/admin/reports', icon: FileText },
  { nameKey: 'admin.nav.moderation', href: '/dashboard/admin/moderation', icon: ShieldAlert },
  { nameKey: 'nav.settings', href: '/dashboard/admin/settings', icon: Settings },
];

interface AdminSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function AdminSidebar({ isOpen = false, onClose }: AdminSidebarProps) {
  const pathname = usePathname();
  const t = useT();
  const [pendingReportsCount, setPendingReportsCount] = useState<number>(0);
  const [transactionsExpanded, setTransactionsExpanded] = useState<boolean>(true);

  useEffect(() => {
    if (pathname?.startsWith('/dashboard/admin/transactions')) {
      setTransactionsExpanded(true);
    }
  }, [pathname]);

  useEffect(() => {
    let active = true;
    adminApi
      .getModerationReports({ status: 'PENDING', limit: 1 })
      .then((res) => {
        if (active && typeof res?.counts?.pending === 'number') {
          setPendingReportsCount(res.counts.pending);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pathname]);

  const SidebarBody = () => (
    <div className="flex flex-col h-full bg-[#003D31] text-white">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-[#064E3F] flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#10B981]/20 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" viewBox="0 0 36 36" fill="none">
              <path d="M18 4C18 4 23 11 23 18C23 21 21 24 18 25C15 24 13 21 13 18C13 11 18 4 18 4Z" fill="#10B981" />
              <path d="M16 26C16 26 9 24 7 18C5 12 11 9 11 9C11 9 13 16 17 21C17.5 21.6 18 22.2 18 22.2" fill="#059669" />
              <path d="M20 26C20 26 27 24 29 18C31 12 25 9 25 9C25 9 23 16 19 21C18.5 21.6 18 22.2 18 22.2" fill="#34D399" />
            </svg>
          </div>
          <div>
            <span className="font-black text-white text-base tracking-tight leading-none">AgriMarket</span>
            <p className="text-[9px] text-[#71A88F] font-semibold tracking-wider uppercase mt-0.5">
              {t('admin.brand')}
            </p>
          </div>
        </Link>
        {onClose && (
          <button
            onClick={onClose}
            className="lg:hidden text-white/70 hover:text-white cursor-pointer"
            aria-label={t('common.closeMenu')}
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Navigation list */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === '/dashboard/admin'
              ? pathname === '/dashboard/admin'
              : Boolean(pathname?.startsWith(item.href));

          if (item.children && item.children.length > 0) {
            return (
              <div key={item.nameKey} className="space-y-1">
                <button
                  type="button"
                  onClick={() => setTransactionsExpanded((prev) => !prev)}
                  aria-expanded={transactionsExpanded}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#04644B] text-white shadow-2xs'
                      : 'text-[#A2C2B5] hover:bg-[#054E3F] hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        isActive ? 'text-white' : 'text-[#8AA899]'
                      }`}
                    />
                    <span className="truncate">{t(item.nameKey)}</span>
                  </div>
                  {transactionsExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  )}
                </button>

                {transactionsExpanded && (
                  <div className="ml-4 pl-2.5 border-l border-[#0D6B53] space-y-1 py-0.5">
                    {item.children.map((child) => {
                      const ChildIcon = child.icon;
                      const childActive = Boolean(pathname?.startsWith(child.href));
                      return (
                        <Link
                          key={child.href}
                          href={child.href}
                          onClick={() => {
                            if (onClose) onClose();
                          }}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                            childActive
                              ? 'bg-[#027A5B] text-white shadow-sm'
                              : 'text-[#A2C2B5] hover:bg-[#054E3F] hover:text-white'
                          }`}
                        >
                          <ChildIcon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              childActive ? 'text-white' : 'text-[#8AA899]'
                            }`}
                          />
                          <span className="truncate">{t(child.nameKey)}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          return (
            <Link
              key={item.nameKey}
              href={item.href}
              onClick={() => {
                if (onClose) onClose();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#027A5B] text-white shadow-sm'
                  : 'text-[#A2C2B5] hover:bg-[#054E3F] hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isActive ? 'text-white' : 'text-[#8AA899]'
                  }`}
                />
                <span className="truncate">{t(item.nameKey)}</span>
              </div>
              {item.href === '/dashboard/admin/moderation' && pendingReportsCount > 0 && (
                <span
                  aria-label={t('admin.pendingReportsAria', { count: pendingReportsCount })}
                  className="ml-2 shrink-0 inline-flex items-center justify-center rounded-full bg-amber-400 text-[#003D31] px-2 py-0.5 text-[10px] font-extrabold"
                >
                  {pendingReportsCount > 99 ? '99+' : pendingReportsCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Bottom Assistance & GPS Audit Card */}
      <div className="p-3.5 border-t border-[#064E3F]">
        <div className="bg-[#085441] rounded-2xl p-3.5 border border-[#0D6B53] space-y-2.5">
          <Link
            href="/dashboard/admin/locations"
            onClick={() => {
              if (onClose) onClose();
            }}
            className="w-full flex items-center justify-between text-xs font-semibold text-emerald-300 hover:text-white transition-colors"
          >
            <span className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>{t('admin.gpsAudit')}</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 opacity-70" />
          </Link>
          <div className="pt-2 border-t border-[#0D6B53]">
            <p className="text-[11px] font-bold text-white mb-2">{t('admin.operationsHelp')}</p>
            <Link
              href="/dashboard/admin/support-tickets"
              onClick={() => {
                if (onClose) onClose();
              }}
              className="w-full py-2 px-3 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs text-center"
            >
              <Headphones className="w-3.5 h-3.5 text-emerald-300" />
              <span>{t('admin.incidentTickets')}</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky/Fixed Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:left-0 lg:top-0 lg:bottom-0 lg:w-60 lg:z-30 shadow-[4px_0_24px_rgba(0,0,0,0.06)]">
        <SidebarBody />
      </aside>

      {/* Mobile Drawer */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
          <div className="relative w-64 max-w-full h-full z-10">
            <SidebarBody />
          </div>
          <button
            onClick={onClose}
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/90 dark:bg-[#003D31] text-slate-800 dark:text-white flex items-center justify-center shadow-md cursor-pointer z-20"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
    </>
  );
}
