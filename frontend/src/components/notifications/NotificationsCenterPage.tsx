'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ChevronRight,
  CreditCard,
  Loader2,
  MessageSquare,
  Package,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useNotificationSocket } from '@/hooks/useNotificationSocket';
import {
  formatNotificationRelativeTime,
  notificationApi,
  resolveWebNotificationHref,
  type AppNotification,
} from '@/lib/notificationApi';
import { PaginationBar } from '@/components/ui/PaginationBar';

function getIconMeta(type?: string) {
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

export interface NotificationsCenterPageProps {
  title?: string;
  subtitle?: string;
  onNavigatePath?: (href: string, notification: AppNotification) => boolean | void;
}

export function NotificationsCenterPage({
  title = 'Notifications Center',
  subtitle = 'Real-time activity alerts, operational updates, and direct links to every task.',
  onNavigatePath,
}: NotificationsCenterPageProps) {
  const { user } = useAuth();
  const router = useRouter();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await notificationApi.list({
        page,
        limit: 15,
        unreadOnly: filter === 'unread',
      });
      setNotifications(res.data);
      setUnreadCount(res.unreadCount);
      setTotal(res.meta.total);
      setTotalPages(res.meta.totalPages);
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useNotificationSocket((incoming: AppNotification) => {
    if (!incoming?.id) return;
    setUnreadCount((prev) => prev + 1);
    setTotal((prev) => prev + 1);
    if (page === 1) {
      setNotifications((prev) => {
        if (prev.some((item) => item.id === incoming.id)) return prev;
        return [{ ...incoming, isRead: false, readAt: null }, ...prev].slice(0, 15);
      });
    }
  });

  const handleOpenNotification = async (notif: AppNotification) => {
    const isRead = Boolean(notif.isRead || notif.readAt || notif.status === 'READ');
    if (!isRead) {
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notif.id
            ? { ...item, isRead: true, readAt: item.readAt || new Date().toISOString(), status: 'READ' }
            : item
        )
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      notificationApi
        .markRead(notif.id)
        .then((res) => {
          if (typeof res?.unreadCount === 'number') setUnreadCount(res.unreadCount);
        })
        .catch(() => {});
    }

    const href = resolveWebNotificationHref(notif, user?.role);
    const handled = onNavigatePath?.(href, notif);
    if (handled !== true) {
      router.push(href);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await notificationApi.markAllRead();
      setUnreadCount(0);
      if (filter === 'unread') {
        setNotifications([]);
        setTotal(0);
        setTotalPages(1);
      } else {
        setNotifications((prev) =>
          prev.map((item) => ({
            ...item,
            isRead: true,
            readAt: item.readAt || new Date().toISOString(),
            status: 'READ',
          }))
        );
      }
    } catch {
      // non-blocking
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#122D21] dark:text-[#E8F4ED]">
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-[#4F7060] dark:text-[#96BBA7] mt-0.5">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              disabled={markingAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              {markingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCheck className="w-3.5 h-3.5" />
              )}
              <span>Mark all read ({unreadCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadNotifications()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#0D2118] border border-[#DCE8E0] dark:border-[#1E4130] text-xs font-bold text-[#075C3B] dark:text-[#34D399] hover:bg-[#F3F8F5] dark:hover:bg-[#143325] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-2">
        {(['all', 'unread'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setFilter(key);
              setPage(1);
            }}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              filter === key
                ? 'bg-[#075C3B] dark:bg-[#10B981] text-white'
                : 'bg-white dark:bg-[#0D2118] border border-[#DCE8E0] dark:border-[#1E4130] text-[#4B6B58] dark:text-[#8FB7A2] hover:bg-[#F3F8F5]'
            }`}
          >
            {key === 'all' ? `All (${total})` : `Unread (${unreadCount})`}
          </button>
        ))}
      </div>

      {/* List */}
      <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#DCE8E0] dark:border-[#1E4130] overflow-hidden shadow-xs">
        {loading && notifications.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            <Loader2 className="w-6 h-6 animate-spin text-[#10B981]" />
            <span>Loading notifications...</span>
          </div>
        ) : notifications.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <Bell className="w-10 h-10 mx-auto text-gray-300 dark:text-gray-600" />
            <h3 className="text-sm font-bold text-[#122D21] dark:text-[#E8F4ED]">
              {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            </h3>
            <p className="text-xs text-[#5B7A6A] dark:text-[#8AAFA0] max-w-sm mx-auto">
              {filter === 'unread'
                ? 'Everything in your inbox has been read.'
                : 'Live alerts for orders, messages, verifications, and payouts will show up here.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EDF4EF] dark:divide-[#173628]">
            {notifications.map((notif) => {
              const isRead = Boolean(notif.isRead || notif.readAt || notif.status === 'READ');
              const { Icon, color, bg } = getIconMeta(notif.type);
              const targetHref = resolveWebNotificationHref(notif, user?.role);

              return (
                <button
                  key={notif.id}
                  type="button"
                  onClick={() => void handleOpenNotification(notif)}
                  className={`w-full text-left px-4 sm:px-6 py-4 flex items-start gap-3.5 transition-colors cursor-pointer group ${
                    isRead
                      ? 'hover:bg-[#F7FAF8] dark:hover:bg-[#112A1F]'
                      : 'bg-emerald-50/45 dark:bg-emerald-950/25 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/40'
                  }`}
                >
                  <div className={`w-10 h-10 rounded-2xl ${bg} ${color} flex items-center justify-center shrink-0 mt-0.5`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        {!isRead && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                        <h3 className="text-xs sm:text-sm font-bold text-[#122D21] dark:text-[#E8F4ED] truncate">
                          {notif.title}
                        </h3>
                        <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400">
                          {String(notif.type || 'ALERT').replace(/_/g, ' ')}
                        </span>
                      </div>
                      <span className="text-[11px] text-gray-400 dark:text-gray-500 shrink-0">
                        {formatNotificationRelativeTime(notif.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#4C6D5C] dark:text-[#96BBA7] mt-1 leading-relaxed">
                      {notif.message}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-bold text-[#075C3B] dark:text-[#34D399]">
                      <span className="inline-flex items-center gap-1 group-hover:underline">
                        <span>Open destination</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-[10px] font-medium text-gray-400 dark:text-gray-500 truncate max-w-[220px]">
                        {targetHref}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <PaginationBar
          page={page}
          totalPages={totalPages}
          totalItems={total}
          pageSize={15}
          onPageChange={setPage}
          loading={loading}
          itemLabel="notifications"
        />
      )}
    </div>
  );
}
