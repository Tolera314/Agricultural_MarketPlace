import React, { useCallback } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { workerApi } from '../../services/workerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList } from '../../utils/format';
import { EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { Notification } from '../../types';

export default function DriverNotificationsScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();

  const fetchNotifications = useCallback(async (): Promise<Notification[]> => {
    const res = await workerApi.notifications();
    return extractList<Notification>(res, 'notifications', 'items');
  }, []);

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
      await workerApi.markNotificationRead(n.id);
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
        <ScreenHeader
          title="Notifications"
          subtitle={unread ? `${unread} unread` : 'All caught up — no new updates'}
        />
      </View>
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, paddingBottom: insets.bottom + 80 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.primary}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="notifications-off-outline"
            title="No notifications yet"
            subtitle="Delivery assignments, trip updates, and messages will appear here."
          />
        }
        renderItem={({ item }) => {
          const read = Boolean(item.isRead || item.readAt);
          return (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => void markRead(item)}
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
                  name={read ? 'notifications-outline' : 'notifications'}
                  size={18}
                  color={read ? theme.textMuted : theme.primary}
                />
              </View>
              <View style={{ flex: 1, marginLeft: Spacing.md }}>
                <Text style={[styles.title, { color: theme.text }, read && styles.titleRead]}>
                  {item.title ?? item.type ?? 'Notification'}
                </Text>
                <Text style={[styles.body, { color: theme.textSecondary }]} numberOfLines={3}>
                  {item.message ?? item.body ?? ''}
                </Text>
                {item.createdAt ? (
                  <Text style={[styles.time, { color: theme.textMuted }]}>
                    {new Date(item.createdAt).toLocaleString()}
                  </Text>
                ) : null}
              </View>
              {!read ? (
                <View style={[styles.dot, { backgroundColor: theme.primary }]} />
              ) : null}
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  rowRead: { opacity: 0.65 },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: FontSize.sm, fontWeight: '800' },
  titleRead: { fontWeight: '600' },
  body: { fontSize: FontSize.xs, marginTop: 2, lineHeight: 16 },
  time: { fontSize: 10, marginTop: 4 },
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 6, marginLeft: Spacing.sm },
});
