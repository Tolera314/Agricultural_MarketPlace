import React, { useCallback } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { buyerApi } from '../../services/buyerApi';
import { farmerApi } from '../../services/farmerApi';
import { workerApi } from '../../services/workerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList } from '../../utils/format';
import { EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { Notification } from '../../types';

export default function NotificationsScreen() {
  const { user } = useAuth();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const role = user?.role;

  const fetchNotifications = useCallback(async (): Promise<Notification[]> => {
    const res =
      role === 'FARMER'
        ? await farmerApi.notifications()
        : role === 'DELIVERY_WORKER'
        ? await workerApi.notifications()
        : await buyerApi.notifications();
    return extractList<Notification>(res, 'notifications', 'items');
  }, [role]);

  const { data, setData, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchNotifications,
    'Failed to load notifications.'
  );
  const items = data ?? [];

  const markRead = async (n: Notification) => {
    if (n.isRead || n.readAt) return;
    setData((prev) =>
      prev ? prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)) : prev
    );
    try {
      if (role === 'FARMER') await farmerApi.markNotificationRead(n.id);
      else if (role === 'DELIVERY_WORKER') await workerApi.markNotificationRead(n.id);
      else await buyerApi.markNotificationRead(n.id);
    } catch {
      reload();
    }
  };

  if (loading && !data) return <LoadingView label="Loading notifications…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  const unread = items.filter((n) => !n.isRead && !n.readAt).length;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Notifications" subtitle={unread ? `${unread} unread` : "You're all caught up"} />
      </View>
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, paddingBottom: Math.max(insets.bottom + 24, 32) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
        ListEmptyComponent={<EmptyState icon="notifications-off-outline" title="No notifications" subtitle="Order updates, offers and messages will appear here." />}
        renderItem={({ item }) => {
          const read = Boolean(item.isRead || item.readAt);
          return (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => markRead(item)}
              style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }, read && styles.rowRead]}
            >
              <View style={[styles.iconWrap, { backgroundColor: read ? theme.surfaceAlt : theme.primaryTint }]}>
                <Ionicons name={read ? 'notifications-outline' : 'notifications'} size={18} color={read ? theme.textMuted : theme.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: Spacing.md }}>
                <Text style={[styles.title, { color: theme.text }, read && styles.titleRead]}>{item.title || item.type || 'Notification'}</Text>
                <Text style={[styles.body, { color: theme.textSecondary }]} numberOfLines={3}>{item.message || item.body || ''}</Text>
                {item.createdAt ? <Text style={[styles.time, { color: theme.textMuted }]}>{new Date(item.createdAt).toLocaleString()}</Text> : null}
              </View>
              {!read ? <View style={[styles.dot, { backgroundColor: theme.primary }]} /> : null}
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  row: {
    flexDirection: 'row', alignItems: 'flex-start',
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.md, marginBottom: Spacing.sm,
  },
  rowRead: { opacity: 0.65 },
  iconWrap: {
    width: 38, height: 38, borderRadius: Radius.md, backgroundColor: Colors.primaryLight,
    alignItems: 'center', justifyContent: 'center',
  },
  title: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.text },
  titleRead: { fontWeight: '600' },
  body: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2, lineHeight: 16 },
  time: { fontSize: 10, color: Colors.textMuted, marginTop: 4 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: Colors.primary, marginTop: 6, marginLeft: Spacing.sm },
});
