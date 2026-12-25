'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useT } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';
import {
  LayoutDashboard,
  Users,
  Settings,
  Globe,
  ArrowLeftRight,
  Percent,
  SlidersHorizontal,
  BarChart3,
  FileText,
  ShieldCheck,
  Database,
  Headphones,
  Tags,
  Landmark,
  X,
} from 'lucide-react';

interface NavItem {
  nameKey?: TranslationKey;
  label?: string;
  href: string;
  icon: React.ElementType;
}

export const SUPERADMIN_NAV_ITEMS: NavItem[] = [
  { nameKey: 'superadmin.nav.dashboard', href: '/dashboard/superadmin', icon: LayoutDashboard },
  { nameKey: 'superadmin.nav.usersRoles', href: '/dashboard/superadmin/users', icon: Users },
  { nameKey: 'superadmin.nav.systemSettings', href: '/dashboard/superadmin/settings', icon: Settings },
  { nameKey: 'superadmin.nav.regionsMarkets', href: '/dashboard/superadmin/markets', icon: Globe },
  { nameKey: 'admin.nav.categories', href: '/dashboard/superadmin/categories', icon: Tags },
  { nameKey: 'superadmin.nav.intercityRoutes', href: '/dashboard/superadmin/routes', icon: ArrowLeftRight },
  { nameKey: 'superadmin.nav.commissionsFees', href: '/dashboard/superadmin/commissions', icon: Percent },
  { label: 'Financial Oversight', href: '/dashboard/superadmin/financials', icon: Landmark },
  { nameKey: 'superadmin.nav.transactionLimits', href: '/dashboard/superadmin/transaction-limits', icon: SlidersHorizontal },
  { nameKey: 'superadmin.nav.reportsAnalytics', href: '/dashboard/superadmin/reports', icon: BarChart3 },
  { nameKey: 'superadmin.nav.auditLogs', href: '/dashboard/superadmin/audit-logs', icon: FileText },
  { nameKey: 'superadmin.nav.security', href: '/dashboard/superadmin/security', icon: ShieldCheck },
  { nameKey: 'superadmin.nav.backupDatabase', href: '/dashboard/superadmin/backup', icon: Database },
];

interface SuperadminSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function SuperadminSidebar({ isOpen = false, onClose }: SuperadminSidebarProps) {
  const pathname = usePathname();
  const t = useT();

  const SidebarBody = () => (
    <div className="flex flex-col h-full bg-[#003D31] text-white select-none">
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
              {t('superadmin.brand')}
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

      {/* Navigation List */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {SUPERADMIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === '/dashboard/superadmin'
              ? pathname === '/dashboard/superadmin'
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => {
                if (onClose) onClose();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#027A5B] text-white shadow-sm ring-1 ring-emerald-400/30'
                  : 'text-[#A2C2B5] hover:bg-[#054E3F] hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isActive ? 'text-white' : 'text-[#8AA899]'
                  }`}
                />
                <span className="truncate">{item.nameKey ? t(item.nameKey) : item.label}</span>
              </div>
            </Link>
          );
        })}
      </nav>

      {/* Bottom Assistance Card matching screenshot */}
      <div className="p-3.5 border-t border-[#064E3F]">
        <div className="bg-[#085441] rounded-2xl p-3.5 border border-[#0D6B53] space-y-2">
          <p className="text-[11px] font-bold text-white">{t('common.needHelp')}</p>
          <a
            href="mailto:support@agrimarket.et"
            className="w-full py-2 px-3 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs text-center"
          >
            <Headphones className="w-3.5 h-3.5 text-emerald-300" />
            <span>{t('common.contactSupport')}</span>
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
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

