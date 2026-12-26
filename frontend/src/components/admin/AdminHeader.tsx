'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Bell, LogOut, Shield, Menu, Megaphone, CheckCheck, X } from 'lucide-react';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { LanguageSelector } from '@/components/layout/LanguageSelector';
import { getCachedUserProfile, logout } from '@/lib/auth';
import { adminApi } from '@/lib/adminApi';
import { useAuth } from '@/context/AuthContext';
import { useT } from '@/context/LanguageContext';
import { useNotificationSocket } from '@/hooks/useNotificationSocket';
import type { TranslationKey } from '@/lib/i18n';
import { UserAvatar } from '@/components/ui/UserAvatar';

interface AdminHeaderProps {
  onSearch?: (query: string) => void;
  onOpenMobileMenu?: () => void;
}

export function AdminHeader({ onSearch, onOpenMobileMenu }: AdminHeaderProps) {
  const router = useRouter();
  const { user } = useAuth();
  const t = useT();
  const cached = getCachedUserProfile();
  const [adminName, setAdminName] = useState(() => user?.fullName || cached?.fullName || 'Administrator');
  const [adminRoleKey, setAdminRoleKey] = useState<TranslationKey>(() => {
    const r = user?.role || cached?.role;
    return r === 'SUPERADMIN' ? 'admin.roleSuperAdministrator' : 'admin.roleAdministrator';
  });
  const [searchVal, setSearchVal] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifLoading, setNotifLoading] = useState(false);
  const [showAnnounceModal, setShowAnnounceModal] = useState(false);
  const [announceTitle, setAnnounceTitle] = useState('');
  const [announceTargetRole, setAnnounceTargetRole] = useState('ALL_USERS');
  const [announceMessage, setAnnounceMessage] = useState('');
  const [announceBusy, setAnnounceBusy] = useState(false);
  const [announceFeedback, setAnnounceFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadNotifications = useCallback(async () => {
    try {
      setNotifLoading(true);
      const data = await adminApi.getNotifications({ limit: 8 });
      setNotifications(Array.isArray(data?.items) ? data.items : []);
      setUnreadCount(typeof data?.unreadCount === 'number' ? data.unreadCount : 0);
    } catch {
      // ignore background poll failures gracefully
    } finally {
      setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useNotificationSocket(() => {
    void loadNotifications();
  });

  const handleMarkRead = async (id: string) => {
    try {
      await adminApi.markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: n.readAt || new Date().toISOString() } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await adminApi.markAllNotificationsRead();
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || now })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnnounceFeedback(null);
    setAnnounceBusy(true);
    try {
      const res = await adminApi.sendAnnouncement({
        title: announceTitle,
        message: announceMessage,
        targetRole: announceTargetRole,
      });
      setAnnounceFeedback({
        type: 'ok',
        text: `Announcement delivered to ${res.recipientCount} active user(s).`,
      });
      setAnnounceTitle('');
      setAnnounceMessage('');
    } catch (err: any) {
      setAnnounceFeedback({ type: 'err', text: err?.message || 'Failed to send announcement.' });
    } finally {
      setAnnounceBusy(false);
    }
  };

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
      <div className="flex items-center gap-4">
        {/* Notifications & Announcements Drawer Trigger */}
        <div className="relative">
          <button
            title={t('admin.notificationsTitle')}
            onClick={() => {
              const next = !showNotifications;
              setShowNotifications(next);
              if (next) void loadNotifications();
            }}
            className="relative p-2 text-gray-500 dark:text-gray-400 hover:text-[#064E3B] dark:hover:text-[#34D399] transition-colors rounded-xl hover:bg-gray-100 dark:hover:bg-[#0E261D] cursor-pointer"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-[#0A2218] border border-[#E5EAE7] dark:border-[#173D2F] rounded-2xl shadow-2xl z-40 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E5EAE7] dark:border-[#173D2F] flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-[#162C22] dark:text-[#E2EBE6]">
                    {t('admin.notificationsTitle')}
                  </p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    {unreadCount} unread
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline px-2 py-1 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Read all
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNotifications(false);
                      setAnnounceFeedback(null);
                      setShowAnnounceModal(true);
                    }}
                    className="text-[11px] font-bold bg-[#059669] hover:bg-[#047857] text-white px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Megaphone className="w-3 h-3" />
                    Announce
                  </button>
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-[#EEF3F0] dark:divide-[#133226]">
                {notifLoading && notifications.length === 0 ? (
                  <p className="p-4 text-xs text-gray-500 text-center">Loading notifications...</p>
                ) : notifications.length === 0 ? (
                  <p className="p-5 text-xs text-gray-500 dark:text-gray-400 text-center">
                    No administrative notifications yet.
                  </p>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        if (!n.readAt) void handleMarkRead(n.id);
                        if (n.metadata?.actionPath) {
                          setShowNotifications(false);
                          router.push(String(n.metadata.actionPath));
                        }
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-[#F5F8F6] dark:hover:bg-[#0F2A1F] transition-colors cursor-pointer ${
                        !n.readAt ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-[#142E24] dark:text-[#E2EBE6] line-clamp-1">
                          {n.title}
                        </p>
                        {!n.readAt && <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0 mt-1" />}
                      </div>
                      <p className="text-[11px] text-gray-600 dark:text-gray-300 mt-0.5 line-clamp-2">
                        {n.message}
                      </p>
                      <p className="text-[10px] text-gray-400 mt-1">
                        {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                      </p>
                    </button>
                  ))
                )}
              </div>

              <div className="px-4 py-2.5 border-t border-[#E5EAE7] dark:border-[#173D2F] bg-[#F8FAF9] dark:bg-[#071912] flex items-center justify-between text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifications(false);
                    router.push('/dashboard/admin/moderation');
                  }}
                  className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Moderation Queue
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifications(false);
                    router.push('/dashboard/admin/support');
                  }}
                  className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Support & Disputes
                </button>
              </div>
            </div>
          )}
        </div>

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

      {showAnnounceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0A2218] border border-[#E5EAE7] dark:border-[#173D2F] rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5EAE7] dark:border-[#173D2F] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#059669]" />
                <h3 className="text-sm font-bold text-[#142E24] dark:text-[#E2EBE6]">
                  {t('admin.notifications.announce')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAnnounceModal(false)}
                className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSendAnnouncement} className="p-5 space-y-4">
              {announceFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium ${
                    announceFeedback.type === 'ok'
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                  }`}
                >
                  {announceFeedback.text}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                  Target Audience
                </label>
                <select
                  value={announceTargetRole}
                  onChange={(e) => setAnnounceTargetRole(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D] border border-[#D4DFD9] dark:border-[#173D2F] text-[#142E24] dark:text-[#E2EBE6]"
                >
                  <option value="ALL_USERS">All Active Users (Farmers, Buyers, Drivers)</option>
                  <option value="FARMER">Farmers Only</option>
                  <option value="BUYER">Buyers Only</option>
                  <option value="DELIVERY_WORKER">Delivery Drivers Only</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={150}
                  value={announceTitle}
                  onChange={(e) => setAnnounceTitle(e.target.value)}
                  placeholder="e.g., Scheduled Maintenance Window"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D] border border-[#D4DFD9] dark:border-[#173D2F] text-[#142E24] dark:text-[#E2EBE6]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                  Message
                </label>
                <textarea
                  required
                  minLength={5}
                  maxLength={1000}
                  rows={4}
                  value={announceMessage}
                  onChange={(e) => setAnnounceMessage(e.target.value)}
                  placeholder="Write clear operational details for users..."
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D] border border-[#D4DFD9] dark:border-[#173D2F] text-[#142E24] dark:text-[#E2EBE6]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAnnounceModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#0E261D] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={announceBusy}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white cursor-pointer"
                >
                  {announceBusy ? 'Sending...' : 'Broadcast Notification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
}
