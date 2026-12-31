'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  DollarSign,
  User,
  Sprout,
  Star,
  MessageSquare,
  Settings,
  Headphones,
  LogOut,
  X,
  Send,
  Loader2,
  CheckCircle2,
  Bell,
} from 'lucide-react';
import { logout } from '@/lib/auth';
import { farmerApi } from '@/lib/farmerApi';
import { useT } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';

export interface FarmerNavItem {
  id: string;
  labelKey: TranslationKey;
  href: string;
  icon: React.ElementType;
}

export const FARMER_NAV_ITEMS: FarmerNavItem[] = [
  { id: 'dashboard', labelKey: 'nav.overview', href: '/dashboard/farmer', icon: LayoutDashboard },
  { id: 'products', labelKey: 'farmer.nav.myProducts', href: '/dashboard/farmer/products', icon: Package },
  { id: 'orders', labelKey: 'admin.nav.orders', href: '/dashboard/farmer/orders', icon: ShoppingCart },
  { id: 'deliveries', labelKey: 'nav.deliveries', href: '/dashboard/farmer/deliveries', icon: Truck },
  { id: 'earnings', labelKey: 'nav.earnings', href: '/dashboard/farmer/earnings', icon: DollarSign },
  { id: 'profile', labelKey: 'farmer.nav.farmProfile', href: '/dashboard/farmer/profile', icon: User },
  { id: 'posts', labelKey: 'farmer.nav.activityPosts', href: '/dashboard/farmer/posts', icon: Sprout },
  { id: 'reviews', labelKey: 'farmer.nav.reviews', href: '/dashboard/farmer/reviews', icon: Star },
  { id: 'messages', labelKey: 'nav.messages', href: '/dashboard/farmer/messages', icon: MessageSquare },
  { id: 'notifications', labelKey: 'nav.notifications', href: '/dashboard/farmer/notifications', icon: Bell },
  { id: 'settings', labelKey: 'nav.settings', href: '/dashboard/farmer/settings', icon: Settings },
];

interface FarmerSidebarContentProps {
  activePage?: string;
  pathname: string | null;
  onNavigate?: (page: string) => void;
  onClose?: () => void;
  onOpenSupport: () => void;
  t: ReturnType<typeof useT>;
}

function FarmerSidebarContent({
  activePage,
  pathname,
  onNavigate,
  onClose,
  onOpenSupport,
  t,
}: FarmerSidebarContentProps) {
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
              {t('footer.farmerPortal')}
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

      {/* Navigation Items */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto scroll-smooth overscroll-contain">
        {FARMER_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            activePage === item.id ||
            pathname === item.href ||
            (item.id !== 'dashboard' && Boolean(pathname?.startsWith(item.href)));

          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => {
                onNavigate?.(item.id);
                onClose?.();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors duration-150 cursor-pointer ${
                isActive
                  ? 'bg-[#027A5B] text-white shadow-sm'
                  : 'text-[#A2C2B5] hover:bg-[#054E3F] hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-[#8AA899]'}`} />
                <span className="truncate">{t(item.labelKey)}</span>
              </div>
            </Link>
          );
        })}
      </nav>

      {/* Need Help Card & Logout */}
      <div className="p-3.5 border-t border-[#064E3F] space-y-2.5 shrink-0">
        <div className="bg-[#085441] rounded-2xl p-3.5 border border-[#0D6B53]">
          <p className="text-[11px] font-bold text-white mb-2">{t('common.needHelp')}</p>
          <button
            type="button"
            onClick={onOpenSupport}
            className="w-full py-2 px-3 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs text-center"
          >
            <Headphones className="w-3.5 h-3.5 text-emerald-300" />
            <span>{t('common.contactSupport')}</span>
          </button>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold text-rose-200 hover:bg-rose-950/50 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>{t('nav.signOut')}</span>
        </button>
      </div>
    </div>
  );
}

interface FarmerSidebarProps {
  activePage?: string;
  onNavigate?: (page: string) => void;
  isOpen?: boolean;
  onClose?: () => void;
}

export default function FarmerSidebar({
  activePage,
  onNavigate,
  isOpen = false,
  onClose,
}: FarmerSidebarProps) {
  const pathname = usePathname();
  const t = useT();
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSending, setSupportSending] = useState(false);
  const [supportError, setSupportError] = useState<string | null>(null);
  const [supportSuccess, setSupportSuccess] = useState(false);

  const openSupport = () => {
    onClose?.();
    setSupportError(null);
    setSupportSuccess(false);
    setSupportOpen(true);
  };

  const handleSubmitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportMessage.trim() || supportSending) return;
    setSupportSending(true);
    setSupportError(null);
    try {
      await farmerApi.submitSupportTicket({
        subject: supportSubject.trim() || t('support.defaultSubject'),
        message: supportMessage.trim(),
      });
      setSupportSuccess(true);
      setSupportMessage('');
      setTimeout(() => {
        setSupportSuccess(false);
        setSupportOpen(false);
      }, 1500);
    } catch (err: any) {
      setSupportError(err?.message || t('support.submitError'));
    } finally {
      setSupportSending(false);
    }
  };

  return (
    <>
      {/* Desktop Sticky/Fixed Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:left-0 lg:top-0 lg:bottom-0 lg:w-60 lg:z-30 shadow-[4px_0_24px_rgba(0,0,0,0.06)]">
        <FarmerSidebarContent
          activePage={activePage}
          pathname={pathname}
          onNavigate={onNavigate}
          onOpenSupport={openSupport}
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
            <FarmerSidebarContent
              activePage={activePage}
              pathname={pathname}
              onNavigate={onNavigate}
              onClose={onClose}
              onOpenSupport={openSupport}
              t={t}
            />
          </div>
        </div>
      )}

      {supportOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          onClick={() => setSupportOpen(false)}
        >
          <div
            className="bg-white dark:bg-[#0D2118] max-w-md w-full h-full overflow-y-auto shadow-2xl border-l border-[#E3EDE6] dark:border-[#1E4130] text-slate-800 dark:text-[#EEFAF3] animate-in slide-in-from-right duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#003D31] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Headphones className="w-5 h-5 text-emerald-300" />
                <h3 className="text-sm font-bold">{t('support.deskTitle')}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSupportOpen(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitSupport} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold mb-1">{t('support.subject')}</label>
                <input
                  required
                  value={supportSubject || t('support.defaultSubject')}
                  onChange={(e) => setSupportSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D7E6DD] dark:border-[#1E4130] bg-[#F4F8F6] dark:bg-[#12281E]"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{t('support.helpPrompt')}</label>
                <textarea
                  required
                  rows={4}
                  value={supportMessage}
                  onChange={(e) => setSupportMessage(e.target.value)}
                  placeholder={t('support.placeholder')}
                  className="w-full p-3 rounded-xl border border-[#D7E6DD] dark:border-[#1E4130] bg-[#F4F8F6] dark:bg-[#12281E]"
                />
              </div>
              {supportError && (
                <p className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-semibold">
                  {supportError}
                </p>
              )}
              {supportSuccess && (
                <p className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> {t('support.success')}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSupportOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#D7E6DD] dark:border-[#1E4130] font-bold cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={supportSending || !supportMessage.trim()}
                  className="px-4 py-2 rounded-xl bg-[#027A5B] hover:bg-[#038C68] disabled:opacity-60 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {supportSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{supportSending ? t('support.sending') : t('support.submit')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
