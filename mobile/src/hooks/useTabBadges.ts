import { useCallback, useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { buyerApi } from '../services/buyerApi';
import { farmerApi } from '../services/farmerApi';
import { messageApi } from '../services/messageApi';
import { subscribeChatEvents } from '../services/socketClient';
import { workerApi } from '../services/workerApi';
import { Conversation, DeliveryJob, Order } from '../types';
import { extractList } from '../utils/format';

export type TabBadgeRole = 'BUYER' | 'FARMER' | 'DELIVERY_WORKER';

export interface RoleTabBadges {
  unreadMessages: number;
  activeOrders: number;
  activeDeliveries: number;
}

const TERMINAL_ORDER_STATUSES = new Set([
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
  'REJECTED',
  'REFUNDED',
]);

const TERMINAL_DELIVERY_STATUSES = new Set([
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
]);

export function useTabBadges(role: TabBadgeRole): RoleTabBadges {
  const { isAuthenticated, user } = useAuth();
  const [badges, setBadges] = useState<RoleTabBadges>({
    unreadMessages: 0,
    activeOrders: 0,
    activeDeliveries: 0,
  });

  const refreshBadges = useCallback(async () => {
    if (!isAuthenticated || !user) {
      setBadges({ unreadMessages: 0, activeOrders: 0, activeDeliveries: 0 });
      return;
    }

    try {
      if (role === 'BUYER') {
        const ordersRes = await buyerApi.orders().catch(() => null);
        const orders = extractList<Order>(ordersRes, 'orders');
        const activeOrders = orders.filter(
          (o) => !TERMINAL_ORDER_STATUSES.has(String(o.status || '').toUpperCase())
        ).length;
        setBadges({ unreadMessages: 0, activeOrders, activeDeliveries: 0 });
        return;
      }

      if (role === 'FARMER') {
        const [convRes, ordersRes] = await Promise.all([
          messageApi.conversations().catch(() => null),
          farmerApi.orders().catch(() => null),
        ]);
        const convs = extractList<Conversation>(convRes, 'conversations');
        const unreadMessages = convs.reduce(
          (sum, c) => sum + Math.max(0, Number(c.unreadCount || 0)),
          0
        );
        const orders = extractList<Order>(ordersRes, 'orders', 'items');
        const activeOrders = orders.filter(
          (o) => !TERMINAL_ORDER_STATUSES.has(String(o.status || '').toUpperCase())
        ).length;
        setBadges({ unreadMessages, activeOrders, activeDeliveries: 0 });
        return;
      }

      if (role === 'DELIVERY_WORKER') {
        const delivRes = await workerApi.deliveries().catch(() => null);
        const jobs = extractList<DeliveryJob>(delivRes, 'deliveries', 'jobs');
        const activeDeliveries = jobs.filter(
          (j) => !TERMINAL_DELIVERY_STATUSES.has(String(j.status || '').toUpperCase())
        ).length;
        setBadges({ unreadMessages: 0, activeOrders: 0, activeDeliveries });
      }
    } catch {
      // Non-blocking badge refresh
    }
  }, [isAuthenticated, role, user]);

  useEffect(() => {
    void refreshBadges();

    if (!isAuthenticated || !user) return;

    let isAppActive = true;
    const interval = setInterval(() => {
      if (isAppActive) void refreshBadges();
    }, 60_000);

    const appSub =
      typeof AppState?.addEventListener === 'function'
        ? AppState.addEventListener('change', (next: AppStateStatus) => {
            isAppActive = next === 'active';
            if (isAppActive) void refreshBadges();
          })
        : undefined;

    const unsubChat =
      role === 'FARMER'
        ? subscribeChatEvents({
            onMessage: () => void refreshBadges(),
            onStatus: () => void refreshBadges(),
            onConversationUpdated: () => void refreshBadges(),
            onReconnect: () => void refreshBadges(),
          })
        : undefined;

    return () => {
      clearInterval(interval);
      appSub?.remove();
      unsubChat?.();
    };
  }, [isAuthenticated, refreshBadges, role, user]);

  return badges;
}
