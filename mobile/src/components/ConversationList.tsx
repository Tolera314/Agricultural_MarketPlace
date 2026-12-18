import React, { useCallback } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { messageApi } from '../services/messageApi';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { extractList } from '../utils/format';
import { Avatar, EmptyState, ErrorView, LoadingView, ScreenHeader } from './ui';
import { Colors, FontSize, Radius, Spacing } from '../constants/theme';
import { Conversation } from '../types';

export function ConversationListView({
  subtitle,
  emptySubtitle,
  fallbackName = 'User',
}: {
  subtitle: string;
  emptySubtitle: string;
  fallbackName?: string;
}) {
  const router = useRouter();
  const fetchConversations = useCallback(async (): Promise<Conversation[]> => {
    const res = await messageApi.conversations();
    return extractList<Conversation>(res, 'conversations');
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchConversations,
    'Failed to load conversations.'
  );
  const items = data ?? [];

  if (loading && !data) return <LoadingView label="Loading messages…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Messages" subtitle={subtitle} />
      </View>
      <FlatList
        data={items}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />
        }
        ListEmptyComponent={
          <EmptyState icon="chatbubbles-outline" title="No conversations" subtitle={emptySubtitle} />
        }
        renderItem={({ item }) => {
          const name =
            item.partnerFarmName ||
            item.partnerName ||
            item.participantName ||
            item.otherUserName ||
            item.name ||
            fallbackName;
          const preview = item.lastMessageText || item.lastMessage || 'No messages yet';
          return (
            <TouchableOpacity
              style={styles.row}
              onPress={() =>
                router.push({ pathname: '/shared/messages/[id]', params: { id: item.id } })
              }
            >
              <Avatar uri={item.partnerAvatarUrl} name={name} size={44} />
              <View style={{ flex: 1, marginLeft: Spacing.md }}>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.preview} numberOfLines={1}>
                  {preview}
                </Text>
              </View>
              {item.unreadCount ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{item.unreadCount}</Text>
                </View>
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
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  name: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  preview: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  badge: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
});
