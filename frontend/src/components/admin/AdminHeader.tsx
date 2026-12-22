'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Search, Bell, LogOut, Shield, Menu } from 'lucide-react';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { LanguageSelector } from '@/components/layout/LanguageSelector';
import { getCachedUserProfile, logout } from '@/lib/auth';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';
import { UserAvatar } from '@/components/ui/UserAvatar';

interface AdminHeaderProps {
  onSearch?: (query: string) => void;
  onOpenMobileMenu?: () => void;
}

export function AdminHeader({ onSearch, onOpenMobileMenu }: AdminHeaderProps) {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLanguage();
  const cached = getCachedUserProfile();
  const [adminName, setAdminName] = useState(() => user?.fullName || cached?.fullName || 'Administrator');
  const [adminRoleKey, setAdminRoleKey] = useState<TranslationKey>(() => {
    const r = user?.role || cached?.role;
    return r === 'SUPERADMIN' ? 'admin.roleSuperAdministrator' : 'admin.roleAdministrator';
  });
  const [avatarUrl, setAvatarUrl] = useState('/images/avatar_selamawit_hd.jpg');
  const [searchVal, setSearchVal] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  useEffect(() => {
    const current = user || getCachedUserProfile();
    if (current) {
      if (current.fullName) setAdminName(current.fullName);
      if (current.role === 'SUPERADMIN') setAdminRoleKey('admin.roleSuperAdministrator');
      else if (current.role === 'ADMIN') setAdminRoleKey('admin.roleAdministrator');
    }
  }, [user]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchVal(e.target.value);
    if (onSearch) onSearch(e.target.value);
  };

  const handleSearchJump = (path: string) => {
    const q = searchVal.trim();
    setSearchFocused(false);
    router.push(q ? `${path}?search=${encodeURIComponent(q)}` : path);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchVal.trim()) {
      e.preventDefault();
      handleSearchJump('/dashboard/admin/orders');
    }
  };

  const handleLogout = async () => {
    await logout();
  };

  return (
    <header className="h-18 px-4 sm:px-8 bg-white/80 dark:bg-[#071912]/80 backdrop-blur-md border-b border-[#E5EAE7] dark:border-[#143226] flex items-center justify-between sticky top-0 z-10 transition-colors">
      {/* Mobile Menu & Search Input */}
      <div className="flex items-center gap-3 w-full max-w-md">
        {onOpenMobileMenu && (
          <button
            onClick={onOpenMobileMenu}
            className="lg:hidden p-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#0E261D] rounded-xl cursor-pointer"
            aria-label={t('common.openSidebarMenu')}
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div className="w-full relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
          <input
            type="text"
            placeholder={t('admin.searchPlaceholder')}
            value={searchVal}
            onChange={handleSearchChange}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
            onKeyDown={handleSearchKeyDown}
            className="w-full pl-10 pr-4 py-2 text-sm bg-[#F4F7F5] dark:bg-[#0E261D] text-[#1E3028] dark:text-[#E2EBE6] rounded-xl border border-transparent focus:border-[#10B981] focus:bg-white dark:focus:bg-[#071912] focus:outline-none transition-all placeholder:text-gray-400"
          />
          {searchFocused && searchVal.trim().length > 0 && !onSearch && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-[#0A2218] border border-[#E5EAE7] dark:border-[#173D2F] rounded-xl shadow-xl py-1.5 z-40 text-xs">
              {[
                { label: t('admin.searchFor', { scope: t('admin.nav.orders'), query: searchVal.trim() }), path: '/dashboard/admin/orders' },
                { label: t('admin.searchFor', { scope: t('nav.farmers'), query: searchVal.trim() }), path: '/dashboard/admin/farmers' },
                { label: t('admin.searchFor', { scope: t('admin.nav.buyers'), query: searchVal.trim() }), path: '/dashboard/admin/buyers' },
                { label: t('admin.searchFor', { scope: t('common.products'), query: searchVal.trim() }), path: '/dashboard/admin/products' },
                { label: t('admin.searchFor', { scope: t('admin.nav.workers'), query: searchVal.trim() }), path: '/dashboard/admin/workers' },
              ].map((opt) => (
                <button
                  key={opt.path}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSearchJump(opt.path);
                  }}
                  className="w-full text-left px-3.5 py-2 hover:bg-[#F4F7F5] dark:hover:bg-[#0E261D] text-[#142E24] dark:text-[#E2EBE5] font-medium cursor-pointer"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Controls: Notification, Theme, Profile */}
      <div className="flex items-center gap-5">
        {/* Operational Reports / Alerts Link */}
        <button
          title={t('admin.notificationsTitle')}
          onClick={() => router.push('/dashboard/admin/reports')}
          className="relative p-2 text-gray-500 dark:text-gray-400 hover:text-[#064E3B] dark:hover:text-[#34D399] transition-colors rounded-xl hover:bg-gray-100 dark:hover:bg-[#0E261D] cursor-pointer"
        >
          <Bell className="w-5 h-5" />
        </button>

        {/* Language Switcher & Theme Toggle */}
        <LanguageSelector />
        <ThemeToggle />

        {/* User Profile Badge */}
        <div className="relative">
          <div
            onClick={() => setShowDropdown(!showDropdown)}
            className="flex items-center gap-3 cursor-pointer group p-1 rounded-xl hover:bg-gray-50 dark:hover:bg-[#0E261D] transition-colors"
          >
            <UserAvatar
              name={adminName}
              src={(user as any)?.avatarUrl}
              size="md"
            />
            <div className="text-left hidden sm:block">
              <div className="text-sm font-semibold text-[#1B362C] dark:text-[#E2EBE6] leading-tight group-hover:text-[#059669] transition-colors">
                {adminName}
              </div>
              <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400 leading-none mt-0.5">
                {t(adminRoleKey)}
              </div>
            </div>
          </div>

          {/* Profile Dropdown */}
          {showDropdown && (
            <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-[#0A2218] border border-[#E5EAE7] dark:border-[#173D2F] rounded-2xl shadow-xl py-2 z-30 animate-in fade-in zoom-in-95 duration-150">
              <div className="px-4 py-2 border-b border-gray-100 dark:border-[#173D2F]">
                <p className="text-xs font-semibold text-gray-800 dark:text-gray-200">{adminName}</p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">{t(adminRoleKey)}</p>
              </div>
              <button
                onClick={() => router.push('/dashboard/admin/settings')}
                className="w-full text-left px-4 py-2 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#0E261D] flex items-center gap-2"
              >
                <Shield className="w-3.5 h-3.5 text-emerald-600" />
                {t('common.settingsSecurity')}
              </button>
              <button
                onClick={handleLogout}
                className="w-full text-left px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 flex items-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t('nav.signOut')}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
