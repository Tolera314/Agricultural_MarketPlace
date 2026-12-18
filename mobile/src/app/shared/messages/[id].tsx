import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { messageApi } from '../../../services/messageApi';
import { useAuth } from '../../../contexts/AuthContext';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { getErrorMessage, unwrapResponse } from '../../../utils/format';
import { Avatar, ErrorView, LoadingView } from '../../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../../constants/theme';
import { ChatMessage, ConversationDetailResponse } from '../../../types';

function msgText(m: ChatMessage): string {
  return m.content || m.message || m.text || '';
}

interface ChatState {
  name: string;
  messages: ChatMessage[];
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const fetchChat = useCallback(async (): Promise<ChatState> => {
    const res = await messageApi.messages(id);
    const payload = unwrapResponse<ConversationDetailResponse | ChatMessage[]>(res);
    let msgs: ChatMessage[] = [];
    let partnerTitle = 'Chat';

    if (Array.isArray(payload)) {
      msgs = payload;
    } else if (payload) {
      msgs = payload.messages || [];
      const conv = payload.conversation;
      partnerTitle =
        conv?.partnerFarmName ||
        conv?.partnerName ||
        conv?.participantName ||
        conv?.otherUserName ||
        conv?.name ||
        'Chat';
    }

    messageApi.markRead(id).catch(() => {});
    return { name: partnerTitle, messages: msgs };
  }, [id]);

  const { data, setData, loading, error, reload, refresh } = useAsyncResource(
    fetchChat,
    'Failed to load messages.'
  );

  useEffect(() => {
    const timer = setInterval(() => {
      refresh();
    }, 8000);
    return () => clearInterval(timer);
  }, [refresh]);

  const messages = data?.messages ?? [];
  const name = data?.name ?? 'Chat';

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    setSendError(null);
    setSending(true);
    try {
      const sentRes = await messageApi.sendMessage(id, text);
      const created = unwrapResponse<ChatMessage>(sentRes);
      if (created) {
        setData((prev) =>
          prev
            ? { ...prev, messages: [...prev.messages, created] }
            : { name, messages: [created] }
        );
      } else {
        refresh();
      }
    } catch (e: unknown) {
      setSendError(getErrorMessage(e, 'Failed to send.'));
      setInput(text);
    } finally {
      setSending(false);
    }
  };

  if (loading && !data) return <LoadingView label="Loading chat…" />;
  if (error && messages.length === 0) return <ErrorView message={error} onRetry={reload} />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: Colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={styles.header}>
        <Avatar name={name} size={36} />
        <Text style={styles.headerName} numberOfLines={1}>{name}</Text>
      </View>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        renderItem={({ item }) => {
          const mine = item.senderId === user?.id;
          return (
            <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
              <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                <Text style={[styles.bubbleText, mine && { color: '#fff' }]}>{msgText(item)}</Text>
                {item.createdAt ? (
                  <Text style={[styles.time, mine && { color: 'rgba(255,255,255,0.75)' }]}>
                    {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="chatbubbles-outline" size={36} color={Colors.textMuted} />
            <Text style={styles.emptyText}>No messages yet. Say hello!</Text>
          </View>
        }
      />
      {sendError ? <Text style={styles.sendErr}>{sendError}</Text> : null}
      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          placeholder="Type a message…"
          placeholderTextColor={Colors.textMuted}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={send}
          returnKeyType="send"
          multiline
        />
        <TouchableOpacity style={styles.sendBtn} onPress={send} disabled={sending || !input.trim()}>
          <Ionicons name="send" size={16} color="#fff" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    backgroundColor: Colors.surface, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerName: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text, flex: 1 },
  list: { padding: Spacing.lg, flexGrow: 1 },
  row: { marginBottom: Spacing.sm },
  rowMine: { alignItems: 'flex-end' },
  rowTheirs: { alignItems: 'flex-start' },
  bubble: { maxWidth: '78%', borderRadius: Radius.xl, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  bubbleMine: { backgroundColor: Colors.primary, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: FontSize.sm, color: Colors.text, lineHeight: 19 },
  time: { fontSize: 10, color: Colors.textMuted, marginTop: 3, alignSelf: 'flex-end' },
  empty: { alignItems: 'center', paddingVertical: Spacing.xxxl },
  emptyText: { fontSize: FontSize.sm, color: Colors.textMuted, marginTop: Spacing.sm },
  sendErr: { color: Colors.danger, fontSize: FontSize.xs, paddingHorizontal: Spacing.lg, paddingVertical: 4 },
  inputBar: {
    flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm,
    padding: Spacing.md, backgroundColor: Colors.surface,
    borderTopWidth: 1, borderTopColor: Colors.border,
  },
  input: {
    flex: 1, backgroundColor: Colors.surfaceAlt, borderRadius: Radius.xl,
    paddingHorizontal: Spacing.lg, paddingVertical: 10, fontSize: FontSize.sm,
    color: Colors.text, maxHeight: 100,
  },
  sendBtn: {
    width: 42, height: 42, borderRadius: Radius.full,
    backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center',
  },
});
