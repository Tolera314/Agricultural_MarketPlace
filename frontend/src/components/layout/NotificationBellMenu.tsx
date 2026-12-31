'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCheck,
  ChevronRight,
  CreditCard,
  Loader2,
  MessageSquare,
  Package,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useNotificationSocket } from '@/hooks/useNotificationSocket';
import {
  formatNotificationRelativeTime,
  getWebNotificationsPageHref,
  notificationApi,
  resolveWebNotificationHref,
  type AppNotification,
} from '@/lib/notificationApi';

export interface NotificationBellMenuProps {
  viewAllHref?: string;
  onNavigatePath?: (href: string, notification: AppNotification) => boolean | void;
  onUnreadCountChange?: (count: number) => void;
  size?: 'sm' | 'md';
  className?: string;
}

function getNotificationIcon(type?: string) {
  const upper = String(type || '').toUpperCase();
  if (upper.includes('MESSAGE') || upper.includes('CHAT')) {
    return { Icon: MessageSquare, color: 'text-sky-600 dark:text-sky-400', bg: 'bg-sky-50 dark:bg-sky-950/50' };
  }
  if (upper.includes('WITHDRAWAL') || upper.includes('PAYOUT') || upper.includes('PAYMENT') || upper.includes('COD')) {
    return { Icon: CreditCard, color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-950/50' };
  }
  if (upper.includes('DELIVERY') || upper.includes('SHIPMENT') || upper.includes('OFFER') || upper.includes('PICKUP')) {
    return { Icon: Truck, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-950/50' };
  }
  if (upper.includes('REPORT') || upper.includes('SUPPORT') || upper.includes('INCIDENT') || upper.includes('ESCALATION')) {
    return { Icon: AlertTriangle, color: 'text-rose-600 dark:text-rose-400', bg: 'bg-rose-50 dark:bg-rose-950/50' };
  }
  if (upper.includes('VERIFICATION') || upper.includes('SECURITY') || upper.includes('KYC')) {
    return { Icon: ShieldCheck, color: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-50 dark:bg-indigo-950/50' };
  }
  if (upper.includes('ORDER')) {
    return { Icon: Package, color: 'text-[#075C3B] dark:text-[#34D399]', bg: 'bg-[#E8F5E9] dark:bg-[#133A27]' };
  }
  return { Icon: Bell, color: 'text-[#075C3B] dark:text-[#34D399]', bg: 'bg-[#E8F5E9] dark:bg-[#133A27]' };
}

export function NotificationBellMenu({
  viewAllHref,
  onNavigatePath,
  onUnreadCountChange,
  size = 'md',
  className = '',
}: NotificationBellMenuProps) {
  const { user, isAuthenticated } = useAuth();
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const resolvedViewAllHref = viewAllHref || getWebNotificationsPageHref(user?.role);

  const syncUnreadCount = useCallback(
    (nextCount: number) => {
      setUnreadCount(nextCount);
      onUnreadCountChange?.(nextCount);
    },
    [onUnreadCountChange]
  );

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated || !user?.id) return;
    setLoading(true);
    try {
      const res = await notificationApi.list({ page: 1, limit: 8 });
      setNotifications(res.data);
      syncUnreadCount(res.unreadCount);
    } catch {
      // keep existing UI state quietly
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, syncUnreadCount, user?.id]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useNotificationSocket((incoming: AppNotification) => {
    if (!incoming?.id) return;
    setNotifications((prev) => {
      if (prev.some((n) => n.id === incoming.id)) return prev;
      return [
        {
          ...incoming,
          isRead: false,
          readAt: null,
        },
        ...prev,
      ].slice(0, 12);
    });
    setUnreadCount((prev) => {
      const next = prev + 1;
      onUnreadCountChange?.(next);
      return next;
    });
  });

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        void loadNotifications();
      }
      return next;
    });
  };

  const handleItemClick = async (notif: AppNotification) => {
    const isAlreadyRead = Boolean(notif.isRead || notif.readAt || notif.status === 'READ');
    if (!isAlreadyRead) {
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notif.id
            ? { ...item, isRead: true, readAt: item.readAt || new Date().toISOString(), status: 'READ' }
            : item
        )
      );
      syncUnreadCount(Math.max(0, unreadCount - 1));
      notificationApi
        .markRead(notif.id)
        .then((res) => {
          if (typeof res?.unreadCount === 'number') syncUnreadCount(res.unreadCount);
        })
        .catch(() => {});
    }

    setOpen(false);
    const targetHref = resolveWebNotificationHref(notif, user?.role);
    const handled = onNavigatePath?.(targetHref, notif);
    if (handled !== true) {
      router.push(targetHref);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await notificationApi.markAllRead();
      setNotifications((prev) =>
        prev.map((item) => ({
          ...item,
          isRead: true,
          readAt: item.readAt || new Date().toISOString(),
          status: 'READ',
        }))
      );
      syncUnreadCount(0);
    } catch {
      // ignore non-blocking failure
    } finally {
      setMarkingAll(false);
    }
  };

  const btnPadding = size === 'sm' ? 'w-9 h-9' : 'p-2';

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        aria-haspopup="menu"
        title="Notifications"
        className={`relative ${btnPadding} flex items-center justify-center rounded-xl text-[#47705B] dark:text-[#88B8A0] hover:text-[#075C3B] dark:hover:text-[#34D399] hover:bg-[#EBF4EE] dark:hover:bg-[#112A1F] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]`}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center border border-white dark:border-[#0A1812] shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-16 sm:top-full sm:mt-2 sm:w-96 rounded-2xl bg-white dark:bg-[#0B2017] border border-[#DCE8E0] dark:border-[#1A3B2D] shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-[#ECF3EE] dark:border-[#173528] flex items-center justify-between gap-2 bg-[#F8FBF9] dark:bg-[#0F291E]">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#075C3B] dark:text-[#34D399]" />
              <span className="text-xs font-extrabold text-[#122D21] dark:text-white tracking-tight">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400">
                  {unreadCount} unread
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  disabled={markingAll}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold text-[#075C3B] dark:text-[#34D399] hover:bg-[#E7F4EC] dark:hover:bg-[#173D2E] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {markingAll ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <CheckCheck className="w-3 h-3" />
                  )}
                  <span>Mark all read</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Body List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-[#F0F5F2] dark:divide-[#153125]">
            {loading && notifications.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                <Loader2 className="w-5 h-5 animate-spin text-[#10B981]" />
                <span>Loading notifications...</span>
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1.5">
                <Bell className="w-7 h-7 mx-auto text-gray-300 dark:text-gray-600" />
                <p className="text-xs font-bold text-gray-600 dark:text-gray-300">
                  You&apos;re all caught up
                </p>
                <p className="text-[11px] text-gray-400 dark:text-gray-500">
                  Order updates, approvals, and messages will appear here in real time.
                </p>
              </div>
            ) : (
              notifications.slice(0, 7).map((notif) => {
                const isRead = Boolean(notif.isRead || notif.readAt || notif.status === 'READ');
                const { Icon, color, bg } = getNotificationIcon(notif.type);
                const relTime = formatNotificationRelativeTime(notif.createdAt);

                return (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => void handleItemClick(notif)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer group ${
                      isRead
                        ? 'hover:bg-[#F6FAF7] dark:hover:bg-[#122D21]'
                        : 'bg-emerald-50/45 dark:bg-emerald-950/25 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/40'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-xl ${bg} ${color} flex items-center justify-center shrink-0 mt-0.5`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#142E24] dark:text-[#E8F4ED] truncate flex items-center gap-1.5">
                          {!isRead && (
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                          )}
                          <span className="truncate">{notif.title}</span>
                        </span>
                        {relTime && (
                          <span className="text-[10px] text-gray-400 dark:text-gray-500 shrink-0">
                            {relTime}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#4C6D5C] dark:text-[#96BBA7] mt-0.5 line-clamp-2">
                        {notif.message}
                      </p>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-gray-300 dark:text-gray-600 group-hover:text-[#075C3B] dark:group-hover:text-[#34D399] shrink-0 mt-1 transition-colors" />
                  </button>
                );
              })
            )}
          </div>

          {/* Footer: See More -> Dedicated Notifications Dashboard Page */}
          <div className="border-t border-[#ECF3EE] dark:border-[#173528] bg-[#F8FBF9] dark:bg-[#0F291E] p-2">
            <Link
              href={resolvedViewAllHref}
              onClick={() => setOpen(false)}
              className="w-full py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold text-[#075C3B] dark:text-[#34D399] hover:bg-[#E7F4EC] dark:hover:bg-[#173D2E] transition-colors"
            >
              <span>See more notifications</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
