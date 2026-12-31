import { authFetch } from './auth';
import { safeParseApiResponse } from './errorHandler';

export interface AppNotification {
  id: string;
  userId?: string;
  title: string;
  message: string;
  type: string;
  channel?: string;
  status?: string;
  isRead?: boolean;
  readAt?: string | null;
  sentAt?: string | null;
  createdAt: string;
  actionPath?: string | null;
  metadata?: Record<string, any> | null;
}

export interface NotificationListResponse {
  data: AppNotification[];
  unreadCount: number;
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    unreadCount: number;
  };
}

async function apiFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await authFetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...((init.headers as Record<string, string>) || {}),
    },
  });
  const parsed = await safeParseApiResponse(res);
  if (!parsed.ok) {
    throw new Error(parsed.error?.message || 'Notification request failed');
  }
  return parsed.data as T;
}

export const notificationApi = {
  async list(params?: {
    page?: number;
    limit?: number;
    unreadOnly?: boolean;
    type?: string;
  }): Promise<NotificationListResponse> {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.unreadOnly) query.set('unreadOnly', 'true');
    if (params?.type) query.set('type', params.type);
    const qs = query.toString();
    const res = await apiFetch<any>(`/api/notifications${qs ? `?${qs}` : ''}`);
    const items = Array.isArray(res?.data) ? res.data : [];
    const unreadCount =
      typeof res?.unreadCount === 'number'
        ? res.unreadCount
        : items.filter((n: AppNotification) => !n.isRead && !n.readAt).length;
    return {
      data: items,
      unreadCount,
      meta: res?.meta || {
        page: params?.page || 1,
        limit: params?.limit || 20,
        total: items.length,
        totalPages: 1,
        unreadCount,
      },
    };
  },

  async markRead(id: string): Promise<{ data?: AppNotification; unreadCount?: number }> {
    return apiFetch<any>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    });
  },

  async markAllRead(): Promise<{ updatedCount: number; unreadCount: number }> {
    const res = await apiFetch<any>('/api/notifications/read-all', {
      method: 'PATCH',
    });
    return {
      updatedCount: Number(res?.updatedCount ?? res?.data?.updatedCount ?? 0),
      unreadCount: Number(res?.unreadCount ?? 0),
    };
  },
};

export function getWebNotificationsPageHref(role?: string | null): string {
  const upperRole = String(role || '').toUpperCase();
  if (upperRole === 'ADMIN') return '/dashboard/admin/notifications';
  if (upperRole === 'SUPERADMIN') return '/dashboard/superadmin/notifications';
  if (upperRole === 'FARMER') return '/dashboard/farmer/notifications';
  if (upperRole === 'DELIVERY_WORKER') return '/dashboard/worker/notifications';
  if (upperRole === 'BUYER') return '/dashboard/buyer/notifications';
  return '/dashboard/notifications';
}

export function resolveWebNotificationHref(
  notification: Partial<AppNotification>,
  role?: string | null
): string {
  const upperRole = String(role || '').toUpperCase();
  const upperType = String(notification.type || '').toUpperCase();
  const meta =
    notification.metadata && typeof notification.metadata === 'object'
      ? notification.metadata
      : {};

  const candidate =
    (typeof notification.actionPath === 'string' && notification.actionPath) ||
    (typeof meta.actionPath === 'string' && meta.actionPath) ||
    null;

  const rolePrefix =
    upperRole === 'ADMIN'
      ? '/dashboard/admin'
      : upperRole === 'SUPERADMIN'
        ? '/dashboard/superadmin'
        : upperRole === 'FARMER'
          ? '/dashboard/farmer'
          : upperRole === 'DELIVERY_WORKER'
            ? '/dashboard/worker'
            : upperRole === 'BUYER'
              ? '/dashboard/buyer'
              : null;

  if (
    candidate &&
    rolePrefix &&
    candidate.startsWith(rolePrefix) &&
    !candidate.startsWith('/shared/')
  ) {
    return candidate;
  }

  const orderId = typeof meta.orderId === 'string' ? meta.orderId : null;
  const conversationId = typeof meta.conversationId === 'string' ? meta.conversationId : null;

  if (upperRole === 'ADMIN') {
    if (upperType.includes('WITHDRAWAL') || upperType.includes('PAYOUT')) {
      return '/dashboard/admin/transactions/withdrawals';
    }
    if (upperType.includes('RECONCILIATION') || upperType.includes('COD')) {
      return '/dashboard/admin/transactions/reconciliations';
    }
    if (upperType.includes('PAYMENT') || upperType.includes('TRANSACTION')) {
      return '/dashboard/admin/transactions/payments';
    }
    if (upperType.includes('MODERATION') || upperType.includes('REVIEW')) {
      return '/dashboard/admin/moderation';
    }
    if (upperType.includes('REPORT') || upperType.includes('ESCALATION')) {
      return '/dashboard/admin/reports';
    }
    if (upperType.includes('SUPPORT') || upperType.includes('TICKET')) {
      return '/dashboard/admin/support-tickets';
    }
    if (upperType.includes('FARMER_VERIFICATION') || upperType.includes('ONBOARDING_FARMER')) {
      return '/dashboard/admin/farmers';
    }
    if (upperType.includes('WORKER_VERIFICATION') || upperType.includes('ONBOARDING_WORKER')) {
      return '/dashboard/admin/workers';
    }
    if (upperType.includes('INTERCITY') || upperType.includes('SHIPMENT')) {
      return '/dashboard/admin/intercity';
    }
    if (upperType.includes('ORDER')) {
      return '/dashboard/admin/orders';
    }
    return '/dashboard/admin/notifications';
  }

  if (upperRole === 'SUPERADMIN') {
    if (upperType.includes('FARMER_VERIFICATION') || upperType.includes('ONBOARDING_FARMER')) {
      return '/dashboard/superadmin/users?role=FARMER';
    }
    if (upperType.includes('WORKER_VERIFICATION') || upperType.includes('ONBOARDING_WORKER')) {
      return '/dashboard/superadmin/users?role=DELIVERY_WORKER';
    }
    if (upperType.includes('SECURITY')) {
      return '/dashboard/superadmin/security';
    }
    if (
      upperType.includes('AUDIT') ||
      upperType.includes('REPORT') ||
      upperType.includes('MODERATION') ||
      upperType.includes('ESCALATION')
    ) {
      return '/dashboard/superadmin/audit-logs';
    }
    if (
      upperType.includes('COMMISSION') ||
      upperType.includes('SETTING') ||
      upperType.includes('SUPPORT') ||
      upperType.includes('TICKET')
    ) {
      return '/dashboard/superadmin/settings';
    }
    if (
      upperType.includes('WITHDRAWAL') ||
      upperType.includes('RECONCILIATION') ||
      upperType.includes('PAYMENT') ||
      upperType.includes('ORDER') ||
      upperType.includes('INTERCITY')
    ) {
      return '/dashboard/superadmin/reports';
    }
    return '/dashboard/superadmin/notifications';
  }

  if (upperRole === 'FARMER') {
    if (upperType.includes('MESSAGE') || upperType.includes('CHAT') || conversationId) {
      return conversationId
        ? `/dashboard/farmer/messages?conversationId=${encodeURIComponent(conversationId)}`
        : '/dashboard/farmer/messages';
    }
    if (upperType.includes('POST_') || meta.postId) {
      return '/dashboard/farmer/posts';
    }
    if (upperType.includes('WITHDRAWAL') || upperType.includes('PAYOUT') || upperType.includes('EARNING')) {
      return '/dashboard/farmer/earnings';
    }
    if (upperType.includes('PICKUP') || upperType.includes('DELIVERY') || upperType.includes('SHIPMENT')) {
      return '/dashboard/farmer/deliveries';
    }
    if (upperType.includes('REVIEW') || upperType.includes('RATING')) {
      return '/dashboard/farmer/reviews';
    }
    if (upperType.includes('VERIFICATION') || upperType.includes('KYC')) {
      return '/dashboard/farmer/profile';
    }
    if (upperType.includes('PRODUCT') || upperType.includes('LISTING') || upperType.includes('STOCK')) {
      return '/dashboard/farmer/products';
    }
    return orderId
      ? `/dashboard/farmer/orders?orderId=${encodeURIComponent(orderId)}`
      : '/dashboard/farmer/orders';
  }

  if (upperRole === 'DELIVERY_WORKER') {
    if (upperType.includes('OFFER')) return '/dashboard/worker?tab=offers';
    if (upperType.includes('SHIPMENT') || upperType.includes('CORRIDOR') || upperType.includes('INTERCITY')) {
      return '/dashboard/worker?tab=intercity';
    }
    if (
      upperType.includes('RECONCILIATION') ||
      upperType.includes('COD') ||
      upperType.includes('EARNING') ||
      upperType.includes('PAYOUT')
    ) {
      return '/dashboard/worker?tab=earnings';
    }
    if (upperType.includes('VERIFICATION') || upperType.includes('KYC')) {
      return '/dashboard/worker?tab=vehicle';
    }
    if (upperType.includes('SUPPORT') || upperType.includes('INCIDENT')) {
      return '/dashboard/worker?tab=incidents';
    }
    return '/dashboard/worker?tab=deliveries';
  }

  if (upperRole === 'BUYER') {
    if (upperType.includes('MESSAGE') || upperType.includes('CHAT') || conversationId) {
      return conversationId
        ? `/dashboard/buyer?tab=messages&conversationId=${encodeURIComponent(conversationId)}`
        : '/dashboard/buyer?tab=messages';
    }
    if (upperType.includes('PRODUCT')) {
      return '/dashboard/buyer?tab=products';
    }
    if (upperType.includes('SUPPORT') || upperType.includes('TICKET')) {
      return '/dashboard/buyer/settings';
    }
    return orderId
      ? `/dashboard/buyer?tab=orders&orderId=${encodeURIComponent(orderId)}`
      : '/dashboard/buyer?tab=orders';
  }

  return '/dashboard';
}

export function formatNotificationRelativeTime(isoDate?: string | null): string {
  if (!isoDate) return '';
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(isoDate).toLocaleDateString();
}
