import { Notification } from '../types';

export type MobileNotificationHref =
  | string
  | { pathname: string; params: Record<string, string> };

export function getMobileNotificationsPageRoute(role?: string | null): string {
  const upperRole = String(role || '').toUpperCase();
  if (upperRole === 'FARMER') return '/(farmer)/notifications';
  if (upperRole === 'DELIVERY_WORKER') return '/(driver)/notifications';
  return '/shared/notifications';
}

export function resolveMobileNotificationRoute(
  notification: Partial<Notification>,
  role?: string | null
): MobileNotificationHref {
  const upperRole = String(role || '').toUpperCase();
  const upperType = String(notification.type || '').toUpperCase();
  const meta =
    notification.metadata && typeof notification.metadata === 'object'
      ? notification.metadata
      : {};

  const orderId =
    typeof meta.orderId === 'string' && meta.orderId.trim() ? meta.orderId.trim() : null;
  const conversationId =
    typeof meta.conversationId === 'string' && meta.conversationId.trim()
      ? meta.conversationId.trim()
      : null;
  const deliveryJobId =
    typeof meta.deliveryJobId === 'string' && meta.deliveryJobId.trim()
      ? meta.deliveryJobId.trim()
      : typeof meta.jobId === 'string' && meta.jobId.trim()
        ? meta.jobId.trim()
        : null;
  const listingId =
    typeof meta.listingId === 'string' && meta.listingId.trim() ? meta.listingId.trim() : null;

  if (upperRole === 'FARMER') {
    if (upperType.includes('MESSAGE') || upperType.includes('CHAT') || conversationId) {
      return conversationId
        ? { pathname: '/shared/messages/[id]', params: { id: conversationId } }
        : '/(farmer)/messages';
    }
    if (upperType.includes('POST_') || meta.postId) {
      return '/(farmer)/posts';
    }
    if (
      upperType.includes('WITHDRAWAL') ||
      upperType.includes('PAYOUT') ||
      upperType.includes('EARNING')
    ) {
      return '/(farmer)/earnings';
    }
    if (upperType.includes('PICKUP') || upperType.includes('DELIVERY') || upperType.includes('SHIPMENT')) {
      return '/(farmer)/deliveries';
    }
    if (upperType.includes('REVIEW') || upperType.includes('RATING')) {
      return '/(farmer)/reviews';
    }
    if (upperType.includes('VERIFICATION') || upperType.includes('KYC')) {
      return '/(onboarding)/verification-status';
    }
    if (upperType.includes('PRODUCT') || upperType.includes('LISTING') || upperType.includes('STOCK')) {
      return listingId
        ? { pathname: '/shared/product/[id]', params: { id: listingId } }
        : '/(farmer)/products';
    }
    if (orderId) {
      return { pathname: '/shared/order/[id]', params: { id: orderId } };
    }
    return '/(farmer)/orders';
  }

  if (upperRole === 'DELIVERY_WORKER') {
    if (upperType.includes('SHIPMENT') || upperType.includes('CORRIDOR') || upperType.includes('INTERCITY')) {
      return '/(driver)/intercity';
    }
    if (
      upperType.includes('RECONCILIATION') ||
      upperType.includes('COD') ||
      upperType.includes('EARNING') ||
      upperType.includes('PAYOUT')
    ) {
      return '/(driver)/earnings';
    }
    if (upperType.includes('SUPPORT') || upperType.includes('INCIDENT')) {
      return '/(driver)/incidents';
    }
    if (upperType.includes('VERIFICATION') || upperType.includes('KYC')) {
      return '/(onboarding)/verification-status';
    }
    if (!upperType.includes('OFFER') && deliveryJobId) {
      return { pathname: '/shared/delivery/[id]', params: { id: deliveryJobId } };
    }
    return '/(driver)/deliveries';
  }

  // BUYER & default
  if (upperType.includes('MESSAGE') || upperType.includes('CHAT') || conversationId) {
    return conversationId
      ? { pathname: '/shared/messages/[id]', params: { id: conversationId } }
      : '/shared/messages';
  }
  if (upperType.includes('SUPPORT') || upperType.includes('TICKET')) {
    return '/shared/support';
  }
  if (upperType.includes('PRODUCT')) {
    return listingId
      ? { pathname: '/shared/product/[id]', params: { id: listingId } }
      : '/(buyer)/browse';
  }
  if (orderId) {
    return { pathname: '/shared/order/[id]', params: { id: orderId } };
  }
  return '/(buyer)/orders';
}

export function formatMobileRelativeTime(isoDate?: string | null): string {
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
