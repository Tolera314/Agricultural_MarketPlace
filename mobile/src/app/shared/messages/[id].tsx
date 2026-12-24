import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { messageApi } from '../../../services/messageApi';
import {
  emitChatDelivered,
  emitChatRead,
  getSocketState,
  joinChatRoom,
  leaveChatRoom,
  sendChatMessageOverSocket,
  SocketConnectionState,
  subscribeChatEvents,
} from '../../../services/socketClient';
import { useAuth } from '../../../contexts/AuthContext';
import {
  computeJitteredBackoffMs,
  mergeAndDeduplicateMessages,
  resolveChatMessageStatus,
  SyncableChatMessage,
} from '../../../utils/chatSync';
import { createIdempotencyKey, getErrorMessage, unwrapResponse } from '../../../utils/format';
import { Avatar, ErrorView, LoadingView } from '../../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../../constants/theme';
import { ConversationDetailResponse } from '../../../types';

function msgText(m: SyncableChatMessage): string {
  return m.content || m.message || m.text || '';
}

export default function ChatScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();

  const [partnerName, setPartnerName] = useState('Chat');
  const [partnerAvatar, setPartnerAvatar] = useState<string | null>(null);
  const [messages, setMessages] = useState<SyncableChatMessage[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [nextBeforeCursor, setNextBeforeCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [socketState, setSocketState] = useState<SocketConnectionState>(() => getSocketState());
  const [isOffline, setIsOffline] = useState(false);
  const [appActive, setAppActive] = useState(
    () => (AppState?.currentState || 'active') === 'active'
  );

  const listRef = useRef<FlatList<SyncableChatMessage>>(null);
  const lastSyncIsoRef = useRef<string | null>(null);
  const consecutivePollErrorsRef = useRef(0);

  const loadInitialHistory = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await messageApi.messages(id, { limit: 40 });
      const payload = unwrapResponse<ConversationDetailResponse | SyncableChatMessage[]>(res);
      let fetched: SyncableChatMessage[] = [];
      let title = 'Chat';
      let avatar: string | null = null;
      let more = false;
      let beforeCursor: string | null = null;

      if (Array.isArray(payload)) {
        fetched = payload;
      } else if (payload) {
        fetched = payload.messages || [];
        const conv = payload.conversation;
        title =
          conv?.partnerFarmName ||
          conv?.partnerName ||
          conv?.participantName ||
          conv?.otherUserName ||
          conv?.name ||
          'Chat';
        avatar = conv?.partnerAvatarUrl ?? null;
        more = Boolean(payload.pagination?.hasMoreOlder);
        beforeCursor = payload.pagination?.nextBeforeCursor ?? null;
      }

      setPartnerName(title);
      setPartnerAvatar(avatar);
      setHasMoreOlder(more);
      setNextBeforeCursor(beforeCursor);
      setMessages((prev) => mergeAndDeduplicateMessages(prev, fetched));
      lastSyncIsoRef.current = new Date().toISOString();
      messageApi.markRead(id).catch(() => {});
      emitChatRead(id);
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Failed to load messages.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  const syncMissedMessages = useCallback(async () => {
    if (!id || isOffline || !appActive) return;
    try {
      const after = lastSyncIsoRef.current;
      const res = await messageApi.messages(id, after ? { after } : { limit: 40 });
      const payload = unwrapResponse<ConversationDetailResponse | SyncableChatMessage[]>(res);
      const delta = Array.isArray(payload) ? payload : payload?.messages || [];
      if (delta.length > 0) {
        setMessages((prev) => mergeAndDeduplicateMessages(prev, delta));
        const hasPartnerMsg = delta.some((m) => m.senderId && m.senderId !== user?.id);
        if (hasPartnerMsg) {
          messageApi.markRead(id).catch(() => {});
          emitChatRead(id);
        }
      }
      lastSyncIsoRef.current =
        (!Array.isArray(payload) && payload?.pagination?.syncedAt) || new Date().toISOString();
      consecutivePollErrorsRef.current = 0;
    } catch {
      consecutivePollErrorsRef.current += 1;
    }
  }, [id, isOffline, appActive, user?.id]);

  useEffect(() => {
    void loadInitialHistory();
  }, [loadInitialHistory]);

  // Track AppState + NetInfo cleanly so offline/background never wastes polling cycles
  useEffect(() => {
    const netUnsub =
      typeof NetInfo?.addEventListener === 'function'
        ? NetInfo.addEventListener((state) => {
            const offline = state.isConnected === false || state.isInternetReachable === false;
            setIsOffline(offline);
            if (!offline) {
              void syncMissedMessages();
            }
          })
        : undefined;

    const appSub =
      typeof AppState?.addEventListener === 'function'
        ? AppState.addEventListener('change', (next) => {
            const nextActive = next === 'active';
            setAppActive(nextActive);
            if (nextActive) {
              void joinChatRoom(id);
              void syncMissedMessages();
            }
          })
        : undefined;

    return () => {
      netUnsub?.();
      appSub?.remove();
    };
  }, [id, syncMissedMessages]);

  // Subscribe to Socket.IO chat room & status updates
  useEffect(() => {
    if (!id) return;
    void joinChatRoom(id);

    const unsub = subscribeChatEvents({
      onMessage: (ev) => {
        if (ev.conversationId !== id || !ev.message) return;
        setMessages((prev) => mergeAndDeduplicateMessages(prev, [ev.message]));
        if (ev.message.senderId && ev.message.senderId !== user?.id) {
          emitChatDelivered(id, ev.message.id);
          if (appActive) {
            messageApi.markRead(id).catch(() => {});
            emitChatRead(id);
          }
        }
      },
      onStatus: (ev) => {
        if (ev.conversationId !== id) return;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.senderId !== user?.id) return m;
            if (ev.messageId && m.id !== ev.messageId) return m;
            if (ev.status === 'read') {
              return { ...m, isRead: true, deliveryStatus: 'read' };
            }
            if (ev.status === 'delivered' && resolveChatMessageStatus(m) === 'sent') {
              return { ...m, deliveryStatus: 'delivered' };
            }
            return m;
          })
        );
      },
      onConnectionChange: setSocketState,
      onReconnect: () => {
        void syncMissedMessages();
      },
    });

    return () => {
      unsub();
      leaveChatRoom(id);
    };
  }, [id, user?.id, appActive, syncMissedMessages]);

  // REST fallback polling strictly while active, online, and Socket.IO disconnected
  useEffect(() => {
    if (!appActive || isOffline || socketState === 'connected') return;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const scheduleNext = () => {
      if (cancelled) return;
      const delayMs = computeJitteredBackoffMs(
        consecutivePollErrorsRef.current,
        5500,
        30_000
      );
      timeoutId = setTimeout(async () => {
        await syncMissedMessages();
        scheduleNext();
      }, delayMs);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [appActive, isOffline, socketState, syncMissedMessages]);

  const handleLoadOlder = async () => {
    if (!nextBeforeCursor || loadingOlder || !id) return;
    setLoadingOlder(true);
    try {
      const res = await messageApi.messages(id, { before: nextBeforeCursor, limit: 30 });
      const payload = unwrapResponse<ConversationDetailResponse | SyncableChatMessage[]>(res);
      const older = Array.isArray(payload) ? payload : payload?.messages || [];
      setMessages((prev) => mergeAndDeduplicateMessages(older, prev));
      if (!Array.isArray(payload)) {
        setHasMoreOlder(Boolean(payload?.pagination?.hasMoreOlder));
        setNextBeforeCursor(payload?.pagination?.nextBeforeCursor ?? null);
      } else {
        setHasMoreOlder(false);
      }
    } catch (e) {
      setSendError(getErrorMessage(e, 'Could not load older messages.'));
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || sending || !id) return;

    const clientMessageId = createIdempotencyKey('cmsg');
    const optimistic: SyncableChatMessage = {
      id: `tmp-${clientMessageId}`,
      conversationId: id,
      senderId: user?.id,
      content: text,
      createdAt: new Date().toISOString(),
      clientMessageId,
      deliveryStatus: 'sending',
    };

    setInput('');
    setSendError(null);
    setSending(true);
    setMessages((prev) => mergeAndDeduplicateMessages(prev, [optimistic]));

    try {
      let persisted: SyncableChatMessage | null = null;
      if (socketState === 'connected') {
        const sockRes = await sendChatMessageOverSocket({
          conversationId: id,
          content: text,
          clientMessageId,
        });
        if (sockRes.ok && sockRes.data) {
          persisted = sockRes.data;
        }
      }

      if (!persisted) {
        const restRes = await messageApi.sendMessage(id, text, clientMessageId);
        persisted = unwrapResponse<SyncableChatMessage>(restRes);
      }

      if (persisted) {
        const mergedItem: SyncableChatMessage = {
          ...persisted,
          clientMessageId: persisted.clientMessageId || clientMessageId,
          deliveryStatus: persisted.isRead ? 'read' : 'sent',
        };
        setMessages((prev) => mergeAndDeduplicateMessages(prev, [mergedItem]));
      } else {
        void syncMissedMessages();
      }
    } catch (e: unknown) {
      setMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId ? { ...m, deliveryStatus: 'failed' } : m
        )
      );
      setSendError(getErrorMessage(e, 'Failed to send.'));
      setInput(text);
    } finally {
      setSending(false);
    }
  };

  if (loading && messages.length === 0) return <LoadingView label="Loading chat…" />;
  if (error && messages.length === 0) {
    return <ErrorView message={error} onRetry={loadInitialHistory} />;
  }

  const transportLabel = isOffline
    ? 'Offline'
    : socketState === 'connected'
    ? 'Live Socket'
    : 'Sync Fallback';
  const transportColor = isOffline
    ? theme.danger
    : socketState === 'connected'
    ? theme.success
    : theme.warning;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
            paddingTop: Math.max(insets.top, Spacing.md),
          },
        ]}
      >
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color={theme.text} />
        </TouchableOpacity>
        <Avatar uri={partnerAvatar} name={partnerName} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerName, { color: theme.text }]} numberOfLines={1}>
            {partnerName}
          </Text>
          <View style={styles.transportRow}>
            <View style={[styles.transportDot, { backgroundColor: transportColor }]} />
            <Text style={[styles.transportText, { color: theme.textMuted }]}>
              {transportLabel}
            </Text>
          </View>
        </View>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id || m.clientMessageId || String(m.createdAt)}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => {
          if (!loadingOlder) {
            listRef.current?.scrollToEnd({ animated: true });
          }
        }}
        ListHeaderComponent={
          hasMoreOlder ? (
            <TouchableOpacity
              disabled={loadingOlder}
              onPress={() => void handleLoadOlder()}
              style={[
                styles.olderBtn,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.olderText, { color: theme.primary }]}>
                {loadingOlder ? 'Loading older messages…' : 'Load older messages'}
              </Text>
            </TouchableOpacity>
          ) : undefined
        }
        renderItem={({ item }) => {
          const mine = item.senderId === user?.id;
          const st = mine ? resolveChatMessageStatus(item) : null;
          return (
            <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
              <View
                style={[
                  styles.bubble,
                  mine
                    ? [styles.bubbleMine, { backgroundColor: theme.primary }]
                    : [
                        styles.bubbleTheirs,
                        { backgroundColor: theme.surface, borderColor: theme.border },
                      ],
                ]}
              >
                <Text
                  style={[
                    styles.bubbleText,
                    { color: mine ? theme.primaryOnDarkText : theme.text },
                  ]}
                >
                  {msgText(item)}
                </Text>
                <View style={styles.metaRow}>
                  {item.createdAt ? (
                    <Text
                      style={[
                        styles.time,
                        {
                          color: mine
                            ? 'rgba(255,255,255,0.78)'
                            : theme.textMuted,
                        },
                      ]}
                    >
                      {new Date(item.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  ) : null}
                  {mine && st ? (
                    <Text
                      style={[
                        styles.statusTick,
                        {
                          color:
                            st === 'failed'
                              ? '#FECACA'
                              : st === 'read'
                              ? '#A7F3D0'
                              : 'rgba(255,255,255,0.8)',
                        },
                      ]}
                    >
                      {st === 'sending'
                        ? '⋯'
                        : st === 'failed'
                        ? 'Failed'
                        : st === 'sent'
                        ? '✓'
                        : st === 'delivered'
                        ? '✓✓'
                        : '✓✓ Read'}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="chatbubbles-outline" size={36} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No messages yet. Say hello!
            </Text>
          </View>
        }
      />

      {sendError ? (
        <Text style={[styles.sendErr, { color: theme.danger }]}>{sendError}</Text>
      ) : null}

      <View
        style={[
          styles.inputBar,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            paddingBottom: Math.max(insets.bottom, Spacing.md),
          },
        ]}
      >
        <TextInput
          style={[
            styles.input,
            { backgroundColor: theme.surfaceAlt, color: theme.text },
          ]}
          placeholder={isOffline ? 'Offline — reconnect to send…' : 'Type a message…'}
          placeholderTextColor={theme.textMuted}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => void send()}
          returnKeyType="send"
          multiline
          maxLength={2000}
        />
        <TouchableOpacity
          style={[
            styles.sendBtn,
            { backgroundColor: theme.primary },
            (sending || !input.trim()) && { opacity: 0.55 },
          ]}
          onPress={() => void send()}
          disabled={sending || !input.trim()}
        >
          <Ionicons name="send" size={16} color={theme.primaryOnDarkText} />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
  },
  backBtn: { padding: 4, marginRight: 2 },
  headerName: { fontSize: FontSize.md, fontWeight: '800' },
  transportRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  transportDot: { width: 7, height: 7, borderRadius: 4 },
  transportText: { fontSize: 10, fontWeight: '700' },
  list: { padding: Spacing.lg, flexGrow: 1 },
  olderBtn: {
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 7,
    marginBottom: Spacing.md,
  },
  olderText: { fontSize: FontSize.xs, fontWeight: '700' },
  row: { marginBottom: Spacing.sm },
  rowMine: { alignItems: 'flex-end' },
  rowTheirs: { alignItems: 'flex-start' },
  bubble: {
    maxWidth: '78%',
    borderRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  bubbleMine: { borderBottomRightRadius: 4 },
  bubbleTheirs: { borderWidth: 1, borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: FontSize.sm, lineHeight: 19 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    marginTop: 3,
  },
  time: { fontSize: 10 },
  statusTick: { fontSize: 10, fontWeight: '700' },
  empty: { alignItems: 'center', paddingVertical: Spacing.xxxl },
  emptyText: { fontSize: FontSize.sm, marginTop: Spacing.sm },
  sendErr: { fontSize: FontSize.xs, paddingHorizontal: Spacing.lg, paddingVertical: 4 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 10,
    fontSize: FontSize.sm,
    maxHeight: 100,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
