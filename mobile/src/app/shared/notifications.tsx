import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiFetch } from '../../services/api';
import { EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { Notification } from '../../types';

export default function NotificationsScreen() {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      // Role-agnostic: try each role endpoint until one succeeds.
      const res: any = await apiFetch('/api/notifications').catch(() => null);
      const d = res?.data ?? res;
      setItems(Array.isArray(d) ? d : d?.notifications || d?.items || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load notifications.');
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading notifications…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={load} />;

  const unread = items.filter((n) => !n.isRead && !n.readAt).length;

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Notifications" subtitle={unread ? `${unread} unread` : 'You\'re all caught up'} />
      </View>
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
        ListEmptyComponent={<EmptyState icon="notifications-off-outline" title="No notifications" subtitle="Order updates, offers and messages will appear here." />}
        renderItem={({ item }) => {
          const read = Boolean(item.isRead || item.readAt);
          return (
            <View style={[styles.row, read && styles.rowRead]}>
              <View style={[styles.iconWrap, read && { backgroundColor: Colors.surfaceAlt }]}>
                <Ionicons name={read ? 'notifications-outline' : 'notifications'} size={18} color={read ? Colors.textMuted : Colors.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: Spacing.md }}>
                <Text style={[styles.title, read && styles.titleRead]}>{item.title || item.type || 'Notification'}</Text>
                <Text style={styles.body} numberOfLines={3}>{item.message || item.body || ''}</Text>
                {item.createdAt ? <Text style={styles.time}>{new Date(item.createdAt).toLocaleString()}</Text> : null}
              </View>
              {!read ? <View style={styles.dot} /> : null}
            </View>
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
