import React, { useCallback, useEffect } from 'react';
import { AppState, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { messageApi } from '../services/messageApi';
import { subscribeChatEvents } from '../services/socketClient';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { extractList } from '../utils/format';
import { AnimatedPressable } from './AnimatedPressable';
import { Avatar, EmptyState, ErrorView, LoadingView, ScreenHeader } from './ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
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
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const fetchConversations = useCallback(async (): Promise<Conversation[]> => {
    const res = await messageApi.conversations();
    return extractList<Conversation>(res, 'conversations');
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchConversations,
    'Failed to load conversations.'
  );

  useEffect(() => {
    const unsub = subscribeChatEvents({
      onConversationUpdated: () => refresh(),
      onReconnect: () => refresh(),
    });
    const appSub =
      typeof AppState?.addEventListener === 'function'
        ? AppState.addEventListener('change', (next) => {
            if (next === 'active') refresh();
          })
        : undefined;
    return () => {
      unsub();
      appSub?.remove();
    };
  }, [refresh]);

  const items = data ?? [];

  if (loading && !data) return <LoadingView label="Loading messages…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Messages" subtitle={subtitle} />
      </View>
      <FlatList
        data={items}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, paddingBottom: insets.bottom + 80 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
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
            <AnimatedPressable
              style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() =>
                router.push({ pathname: '/shared/messages/[id]', params: { id: item.id } })
              }
            >
              <Avatar uri={item.partnerAvatarUrl} name={name} size={44} />
              <View style={{ flex: 1, marginLeft: Spacing.md }}>
                <Text style={[styles.name, { color: theme.text }]}>{name}</Text>
                <Text style={[styles.preview, { color: theme.textSecondary }]} numberOfLines={1}>
                  {preview}
                </Text>
              </View>
              {item.unreadCount ? (
                <View style={[styles.badge, { backgroundColor: theme.primary }]}>
                  <Text style={styles.badgeText}>{item.unreadCount}</Text>
                </View>
              ) : (
                <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
              )}
            </AnimatedPressable>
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
    alignItems: 'center',
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  name: { fontSize: FontSize.md, fontWeight: '700' },
  preview: { fontSize: FontSize.xs, marginTop: 2 },
  badge: {
    borderRadius: Radius.full,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
});
