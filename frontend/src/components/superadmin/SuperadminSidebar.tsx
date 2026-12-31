'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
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
  Info,
  X,
  ChevronDown,
  Sprout,
  ShoppingBag,
  Truck,
  Bell,
} from 'lucide-react';

interface NavSubItem {
  nameKey: TranslationKey;
  href: string;
  roleQuery: string;
  icon: React.ElementType;
}

interface NavItem {
  groupId?: 'users';
  nameKey: TranslationKey;
  href: string;
  icon: React.ElementType;
  children?: NavSubItem[];
}

export const SUPERADMIN_NAV_ITEMS: NavItem[] = [
  { nameKey: 'superadmin.nav.dashboard', href: '/dashboard/superadmin', icon: LayoutDashboard },
  { nameKey: 'superadmin.nav.usersRoles', href: '/dashboard/superadmin/users', icon: ShieldCheck },
  {
    groupId: 'users',
    nameKey: 'nav.users',
    href: '/dashboard/superadmin/users',
    icon: Users,
    children: [
      {
        nameKey: 'nav.farmers',
        href: '/dashboard/superadmin/users?role=FARMER',
        roleQuery: 'FARMER',
        icon: Sprout,
      },
      {
        nameKey: 'admin.nav.buyers',
        href: '/dashboard/superadmin/users?role=BUYER',
        roleQuery: 'BUYER',
        icon: ShoppingBag,
      },
      {
        nameKey: 'admin.nav.deliveryWorkers',
        href: '/dashboard/superadmin/users?role=DELIVERY_WORKER',
        roleQuery: 'DELIVERY_WORKER',
        icon: Truck,
      },
    ],
  },
  { nameKey: 'superadmin.nav.systemSettings', href: '/dashboard/superadmin/settings', icon: Settings },
  { nameKey: 'superadmin.nav.regionsMarkets', href: '/dashboard/superadmin/markets', icon: Globe },
  { nameKey: 'admin.nav.categories', href: '/dashboard/superadmin/categories', icon: Tags },
  { nameKey: 'superadmin.nav.intercityRoutes', href: '/dashboard/superadmin/routes', icon: ArrowLeftRight },
  { nameKey: 'superadmin.nav.commissionsFees', href: '/dashboard/superadmin/commissions', icon: Percent },
  { nameKey: 'superadmin.nav.transactionLimits', href: '/dashboard/superadmin/transaction-limits', icon: SlidersHorizontal },
  { nameKey: 'superadmin.nav.reportsAnalytics', href: '/dashboard/superadmin/reports', icon: BarChart3 },
  { nameKey: 'superadmin.nav.auditLogs', href: '/dashboard/superadmin/audit-logs', icon: FileText },
  { nameKey: 'superadmin.nav.security', href: '/dashboard/superadmin/security', icon: ShieldCheck },
  { nameKey: 'superadmin.nav.backupDatabase', href: '/dashboard/superadmin/backup', icon: Database },
  { nameKey: 'nav.notifications', href: '/dashboard/superadmin/notifications', icon: Bell },
  { nameKey: 'superadmin.nav.aboutPage', href: '/dashboard/superadmin/about', icon: Info },
];

function SearchRoleSync({ onChange }: { onChange: (role: string) => void }) {
  const searchParams = useSearchParams();
  const roleParam = (searchParams?.get('role') || '').toUpperCase();

  useEffect(() => {
    onChange(roleParam);
  }, [roleParam, onChange]);

  return null;
}

interface SuperadminSidebarContentProps {
  pathname: string | null;
  urlRole: string;
  usersExpanded: boolean;
  onToggleUsers: () => void;
  onClose?: () => void;
  t: ReturnType<typeof useT>;
}

function SuperadminSidebarContent({
  pathname,
  urlRole,
  usersExpanded,
  onToggleUsers,
  onClose,
  t,
}: SuperadminSidebarContentProps) {
  const isUserRoleRoute =
    Boolean(pathname?.startsWith('/dashboard/superadmin/users')) &&
    ['FARMER', 'BUYER', 'DELIVERY_WORKER'].includes(urlRole);

  return (
    <div className="flex flex-col h-full bg-[#003D31] text-white select-none">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-[#064E3F] flex items-center justify-between shrink-0">
        <Link href="/" onClick={() => onClose?.()} className="flex items-center gap-2.5">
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
            type="button"
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-[#054E3F] transition-colors cursor-pointer"
            aria-label={t('common.closeMenu')}
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Navigation List */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto scroll-smooth overscroll-contain">
        {SUPERADMIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isGroup = Boolean(item.children && item.children.length > 0 && item.groupId);

          if (isGroup && item.children) {
            return (
              <div key={item.nameKey} className="space-y-1">
                <button
                  type="button"
                  onClick={onToggleUsers}
                  aria-expanded={usersExpanded}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors duration-150 cursor-pointer ${
                    isUserRoleRoute
                      ? 'bg-[#04644B] text-white shadow-2xs'
                      : 'text-[#A2C2B5] hover:bg-[#054E3F] hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        isUserRoleRoute ? 'text-white' : 'text-[#8AA899]'
                      }`}
                    />
                    <span className="truncate">{t(item.nameKey)}</span>
                  </div>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 opacity-80 transition-transform duration-200 ${
                      usersExpanded ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                </button>

                <div
                  aria-hidden={!usersExpanded}
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    usersExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="ml-4 pl-2.5 border-l border-[#0D6B53] space-y-1 py-0.5">
                      {item.children.map((child) => {
                        const ChildIcon = child.icon;
                        const childActive =
                          Boolean(pathname?.startsWith('/dashboard/superadmin/users')) &&
                          urlRole === child.roleQuery;

                        return (
                          <Link
                            key={child.href}
                            href={child.href}
                            tabIndex={usersExpanded ? undefined : -1}
                            onClick={() => {
                              onClose?.();
                            }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[11px] font-bold transition-colors duration-150 cursor-pointer ${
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
                  </div>
                </div>
              </div>
            );
          }

          const isUsersGovernance = item.href === '/dashboard/superadmin/users';
          const isActive =
            item.href === '/dashboard/superadmin'
              ? pathname === '/dashboard/superadmin'
              : isUsersGovernance
              ? Boolean(pathname?.startsWith(item.href)) && !isUserRoleRoute
              : Boolean(pathname?.startsWith(item.href));

          return (
            <Link
              key={item.nameKey}
              href={item.href}
              onClick={() => {
                onClose?.();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors duration-150 cursor-pointer ${
                isActive
                  ? 'bg-[#027A5B] text-white shadow-sm ring-1 ring-emerald-400/30'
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
            </Link>
          );
        })}
      </nav>

      {/* Bottom Assistance Card */}
      <div className="p-3.5 border-t border-[#064E3F] shrink-0">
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
}

interface SuperadminSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function SuperadminSidebar({ isOpen = false, onClose }: SuperadminSidebarProps) {
  const pathname = usePathname();
  const t = useT();
  const [urlRole, setUrlRole] = useState('');
  const [usersExpanded, setUsersExpanded] = useState(true);

  useEffect(() => {
    if (
      pathname?.startsWith('/dashboard/superadmin/users') &&
      ['FARMER', 'BUYER', 'DELIVERY_WORKER'].includes(urlRole)
    ) {
      setUsersExpanded(true);
    }
  }, [pathname, urlRole]);

  return (
    <>
      <Suspense fallback={null}>
        <SearchRoleSync onChange={setUrlRole} />
      </Suspense>

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:left-0 lg:top-0 lg:bottom-0 lg:w-60 lg:z-30 shadow-[4px_0_24px_rgba(0,0,0,0.06)]">
        <SuperadminSidebarContent
          pathname={pathname}
          urlRole={urlRole}
          usersExpanded={usersExpanded}
          onToggleUsers={() => setUsersExpanded((prev) => !prev)}
          t={t}
        />
      </aside>

      {/* Mobile Drawer */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={onClose} />
          <div
            className="relative w-64 max-w-full h-full z-10 animate-in slide-in-from-left duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <SuperadminSidebarContent
              pathname={pathname}
              urlRole={urlRole}
              usersExpanded={usersExpanded}
              onToggleUsers={() => setUsersExpanded((prev) => !prev)}
              onClose={onClose}
              t={t}
            />
          </div>
        </div>
      )}
    </>
  );
}
