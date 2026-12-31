import { Envelope, Notification } from '../types';
import { apiFetch } from './api';
import { extractList } from '../utils/format';

export interface MobileNotificationListResult {
  items: Notification[];
  unreadCount: number;
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    unreadCount: number;
  };
}

export const notificationApi = {
  async list(params?: {
    page?: number;
    limit?: number;
    unreadOnly?: boolean;
  }): Promise<MobileNotificationListResult> {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.unreadOnly) query.set('unreadOnly', 'true');
    const qs = query.toString();

    const res = await apiFetch<
      Envelope<Notification[] | { notifications?: Notification[]; items?: Notification[] }> & {
        unreadCount?: number;
        meta?: MobileNotificationListResult['meta'];
      }
    >(`/api/notifications${qs ? `?${qs}` : ''}`);

    const items = extractList<Notification>(res, 'notifications', 'items');
    const unreadCount =
      typeof res?.unreadCount === 'number'
        ? res.unreadCount
        : items.filter((n) => !n.isRead && !n.readAt).length;

    return {
      items,
      unreadCount,
      meta: res?.meta ?? {
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
        total: items.length,
        totalPages: 1,
        unreadCount,
      },
    };
  },

  markRead: (id: string) =>
    apiFetch<Envelope<Notification> & { unreadCount?: number }>(
      `/api/notifications/${encodeURIComponent(id)}/read`,
      { method: 'PATCH' }
    ),

  markAllRead: () =>
    apiFetch<Envelope<{ updatedCount?: number }> & { unreadCount?: number }>(
      '/api/notifications/read-all',
      { method: 'PATCH' }
    ),
};
