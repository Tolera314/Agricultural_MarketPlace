import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { messageApi } from '../../services/messageApi';
import { EmptyState, ErrorView, LoadingView, ScreenHeader , Avatar } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { Conversation } from '../../types';


export default function FarmerMessagesScreen() {
  const router = useRouter();
  const [items, setItems] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: any = await messageApi.conversations();
      const d = res?.data ?? res;
      setItems(Array.isArray(d) ? d : d?.conversations || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load conversations.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading messages…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={load} />;

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Messages" subtitle="Chat with buyers interested in your produce" />
      </View>
      <FlatList
        data={items}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
        ListEmptyComponent={<EmptyState icon="chatbubbles-outline" title="No conversations" subtitle="Messages from buyers will appear here." />}
        renderItem={({ item }) => {
          const name = item.participantName || item.otherUserName || item.name || 'Buyer';
          return (
            <TouchableOpacity style={styles.row} onPress={() => router.push(`/shared/messages/${item.id}` as any)}>
              <Avatar name={name} size={44} />
              <View style={{ flex: 1, marginLeft: Spacing.md }}>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.preview} numberOfLines={1}>{item.lastMessage || 'No messages yet'}</Text>
              </View>
              {item.unreadCount ? (
                <View style={styles.badge}><Text style={styles.badgeText}>{item.unreadCount}</Text></View>
              ) : (
                <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
              )}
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
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.md, marginBottom: Spacing.sm,
  },
  name: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  preview: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  badge: { backgroundColor: Colors.primary, borderRadius: Radius.full, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
});
