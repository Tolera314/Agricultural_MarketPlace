import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { notificationApi } from '../services/notificationApi';
import {
  formatMobileRelativeTime,
  resolveMobileNotificationRoute,
} from '../utils/notificationLinks';
import { EmptyState, ErrorView, LoadingView, ScreenHeader } from './ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { Notification } from '../types';

export interface MobileNotificationsScreenProps {
  roleOverride?: 'BUYER' | 'FARMER' | 'DELIVERY_WORKER';
  title?: string;
  emptySubtitle?: string;
  bottomPadding?: number;
}

function getNotifIcon(type?: string): keyof typeof Ionicons.glyphMap {
  const upper = String(type || '').toUpperCase();
  if (upper.includes('MESSAGE') || upper.includes('CHAT')) return 'chatbubble-ellipses-outline';
  if (upper.includes('WITHDRAWAL') || upper.includes('PAYOUT') || upper.includes('COD')) {
    return 'cash-outline';
  }
  if (upper.includes('DELIVERY') || upper.includes('SHIPMENT') || upper.includes('OFFER')) {
    return 'bicycle-outline';
  }
  if (upper.includes('VERIFICATION') || upper.includes('KYC') || upper.includes('SECURITY')) {
    return 'shield-checkmark-outline';
  }
  if (upper.includes('ORDER')) return 'bag-check-outline';
  return 'notifications-outline';
}

export function MobileNotificationsScreen({
  roleOverride,
  title = 'Notifications',
  emptySubtitle = 'Order updates, messages, and delivery alerts will appear here.',
  bottomPadding,
}: MobileNotificationsScreenProps) {
  const { user } = useAuth();
  const router = useRouter();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const effectiveRole = roleOverride || user?.role;

  const [items, setItems] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (targetPage: number, mode: 'initial' | 'refresh' | 'more') => {
      if (mode === 'initial') setLoading(true);
      else if (mode === 'refresh') setRefreshing(true);
      else setLoadingMore(true);

      setError(null);
      try {
        const res = await notificationApi.list({
          page: targetPage,
          limit: 20,
          unreadOnly: filter === 'unread',
        });
        setItems((prev) => (targetPage === 1 ? res.items : [...prev, ...res.items]));
        setUnreadCount(res.unreadCount);
        setPage(res.meta.page);
        setTotalPages(res.meta.totalPages);
      } catch (err: any) {
        setError(err?.message || 'Failed to load notifications.');
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [filter]
  );

  useEffect(() => {
    void loadPage(1, 'initial');
  }, [loadPage]);

  const handlePressItem = async (notif: Notification) => {
    const read = Boolean(notif.isRead || notif.readAt || notif.status === 'READ');
    if (!read) {
      setItems((prev) =>
        prev.map((item) =>
          item.id === notif.id
            ? { ...item, isRead: true, readAt: item.readAt || new Date().toISOString() }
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

    const target = resolveMobileNotificationRoute(notif, effectiveRole);
    router.push(target as any);
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await notificationApi.markAllRead();
      setUnreadCount(0);
      if (filter === 'unread') {
        setItems([]);
        setPage(1);
        setTotalPages(1);
      } else {
        setItems((prev) =>
          prev.map((item) => ({
            ...item,
            isRead: true,
            readAt: item.readAt || new Date().toISOString(),
          }))
        );
      }
    } catch {
      // non-blocking
    } finally {
      setMarkingAll(false);
    }
  };

  if (loading && items.length === 0) {
    return <LoadingView label="Loading notifications…" />;
  }
  if (error && items.length === 0) {
    return <ErrorView message={error} onRetry={() => void loadPage(1, 'initial')} />;
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.headerPad}>
        <ScreenHeader
          title={title}
          subtitle={unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up"}
          right={
            unreadCount > 0 ? (
              <TouchableOpacity
                onPress={() => void handleMarkAllRead()}
                disabled={markingAll}
                style={[
                  styles.markAllBtn,
                  { backgroundColor: theme.primaryTint, borderColor: theme.border },
                ]}
              >
                <Ionicons name="checkmark-done-outline" size={15} color={theme.primary} />
                <Text style={[styles.markAllText, { color: theme.primary }]}>
                  {markingAll ? 'Updating' : 'Mark all read'}
                </Text>
              </TouchableOpacity>
            ) : undefined
          }
        />

        <View style={styles.filterRow}>
          {(['all', 'unread'] as const).map((key) => {
            const active = filter === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => {
                  if (filter !== key) setFilter(key);
                }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? theme.primaryOnDarkText : theme.textSecondary },
                  ]}
                >
                  {key === 'all' ? 'All' : `Unread (${unreadCount})`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{
          padding: Spacing.lg,
          paddingTop: Spacing.xs,
          paddingBottom: bottomPadding ?? Math.max(insets.bottom + 28, 40),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadPage(1, 'refresh')}
            tintColor={theme.primary}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="notifications-off-outline"
            title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            subtitle={
              filter === 'unread'
                ? 'Everything in your inbox has been read.'
                : emptySubtitle
            }
          />
        }
        ListFooterComponent={
          page < totalPages ? (
            <TouchableOpacity
              onPress={() => void loadPage(page + 1, 'more')}
              disabled={loadingMore}
              style={[
                styles.loadMoreBtn,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <Text style={[styles.loadMoreText, { color: theme.primary }]}>
                  Load more notifications
                </Text>
              )}
            </TouchableOpacity>
          ) : undefined
        }
        renderItem={({ item }) => {
          const read = Boolean(item.isRead || item.readAt || item.status === 'READ');
          const relTime = formatMobileRelativeTime(item.createdAt);
          return (
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => void handlePressItem(item)}
              style={[
                styles.row,
                { backgroundColor: theme.surface, borderColor: theme.border },
                read && styles.rowRead,
              ]}
            >
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: read ? theme.surfaceAlt : theme.primaryTint },
                ]}
              >
                <Ionicons
                  name={getNotifIcon(item.type)}
                  size={18}
                  color={read ? theme.textMuted : theme.primary}
                />
              </View>
              <View style={{ flex: 1, marginLeft: Spacing.md }}>
                <View style={styles.titleRow}>
                  <Text style={[styles.title, { color: theme.text }, read && styles.titleRead]}>
                    {item.title || item.type || 'Notification'}
                  </Text>
                  {relTime ? (
                    <Text style={[styles.time, { color: theme.textMuted }]}>{relTime}</Text>
                  ) : null}
                </View>
                <Text style={[styles.body, { color: theme.textSecondary }]} numberOfLines={3}>
                  {item.message || item.body || ''}
                </Text>
                <View style={styles.openHintRow}>
                  <Text style={[styles.openHint, { color: theme.primary }]}>
                    Tap to open
                  </Text>
                  <Ionicons name="chevron-forward" size={12} color={theme.primary} />
                </View>
              </View>
              {!read ? <View style={[styles.dot, { backgroundColor: theme.danger }]} /> : null}
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerPad: { padding: Spacing.lg, paddingBottom: Spacing.sm },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  markAllText: { fontSize: FontSize.xs, fontWeight: '700' },
  filterRow: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.sm },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  filterChipText: { fontSize: FontSize.xs, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  rowRead: { opacity: 0.72 },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontSize: FontSize.md, fontWeight: '700', flex: 1 },
  titleRead: { fontWeight: '500' },
  body: { fontSize: FontSize.sm, marginTop: 3, lineHeight: 19 },
  time: { fontSize: FontSize.xs },
  openHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 6,
  },
  openHint: { fontSize: FontSize.xs, fontWeight: '700' },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6, marginLeft: 8 },
  loadMoreBtn: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingVertical: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.xs,
  },
  loadMoreText: { fontSize: FontSize.sm, fontWeight: '700' },
});
