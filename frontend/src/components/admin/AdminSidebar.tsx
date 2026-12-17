'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AgriMarketLogo } from '@/components/brand/AgriMarketLogo';
import { useLanguage } from '@/context/LanguageContext';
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
  Headphones,
  ChevronRight,
  X,
} from 'lucide-react';

interface NavItem {
  name: string;
  i18nKey: string;
  href: string;
  icon: React.ElementType;
}

const NAV_ITEMS: NavItem[] = [
  { name: 'Dashboard', i18nKey: 'admin.nav.dashboard', href: '/dashboard/admin', icon: LayoutDashboard },
  { name: 'Product Management', i18nKey: 'admin.nav.products', href: '/dashboard/admin/products', icon: Package },
  { name: 'Farmers', i18nKey: 'admin.nav.farmers', href: '/dashboard/admin/farmers', icon: Users },
  { name: 'Buyers', i18nKey: 'admin.nav.buyers', href: '/dashboard/admin/buyers', icon: ShoppingBag },
  { name: 'Delivery Workers', i18nKey: 'admin.nav.workers', href: '/dashboard/admin/workers', icon: Truck },
  { name: 'Orders', i18nKey: 'admin.nav.orders', href: '/dashboard/admin/orders', icon: ClipboardList },
  { name: 'Intercity Trade', i18nKey: 'admin.nav.intercity', href: '/dashboard/admin/intercity', icon: ArrowLeftRight },
  { name: 'Markets & Regions', i18nKey: 'admin.nav.markets', href: '/dashboard/admin/markets', icon: MapPin },
  { name: 'Transactions', i18nKey: 'admin.nav.transactions', href: '/dashboard/admin/transactions', icon: CreditCard },
  { name: 'Reports', i18nKey: 'admin.nav.reports', href: '/dashboard/admin/reports', icon: FileText },
  { name: 'Settings', i18nKey: 'admin.nav.settings', href: '/dashboard/admin/settings', icon: Settings },
];

interface AdminSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function AdminSidebar({ isOpen = false, onClose }: AdminSidebarProps) {
  const pathname = usePathname();
  const { t } = useLanguage();

  const SidebarBody = () => (
    <div className="flex flex-col h-full bg-[#003D31] text-white">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-[#064E3F] flex items-center justify-between">
        <AgriMarketLogo href="/" subtitle={t('admin.portal', 'Admin Operations')} />
        {onClose && (
          <button
            onClick={onClose}
            className="lg:hidden text-white/70 hover:text-white cursor-pointer"
            aria-label="Close menu"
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
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.name}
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
              <div className="flex items-center gap-3">
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isActive ? 'text-white' : 'text-[#8AA899]'
                  }`}
                />
                <span className="truncate">{t(item.i18nKey, item.name)}</span>
              </div>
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
              <span>{t('admin.nav.gpsAudit', 'GPS Privacy Audit')}</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 opacity-70" />
          </Link>
          <div className="pt-2 border-t border-[#0D6B53]">
            <p className="text-[11px] font-bold text-white mb-2">{t('admin.nav.operationsHelp', 'Operations Help')}</p>
            <Link
              href="/dashboard/admin/reports"
              onClick={() => {
                if (onClose) onClose();
              }}
              className="w-full py-2 px-3 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs text-center"
            >
              <Headphones className="w-3.5 h-3.5 text-emerald-300" />
              <span>{t('admin.nav.incidentLogs', 'Incident & Ticket Logs')}</span>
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
