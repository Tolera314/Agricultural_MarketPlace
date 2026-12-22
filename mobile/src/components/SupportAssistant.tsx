import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Radius, Spacing } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { normalizeLanguage, type SupportedLanguage } from '../lib/i18n';
import {
  chatbotApi,
  type MobileChatConversation,
  type MobileChatMessageItem,
} from '../services/chatbotApi';
import { getErrorMessage } from '../utils/format';

const DEFAULT_FALLBACK_SUGGESTIONS = [
  'How do I place an order?',
  'What payment methods does AgriMarket support?',
  'How does delivery tracking work?',
];

function welcomeForRole(role: string, lang: SupportedLanguage): string {
  if (lang === 'am') {
    return 'ሰላም! እኔ የAgriMarket AI ረዳት ነኝ። ስለ ትዕዛዞች፣ ምርቶች፣ የChapa ክፍያ እና አቅርቦት ይጠይቁኝ።';
  }
  if (lang === 'om') {
    return 'Akkam! Ani Gargaaraa AI AgriMarket ti. Waa’ee ajajaa, oomishaa, Chapa fi geejjibaa na gaafadhu.';
  }
  if (role === 'farmer') {
    return 'Hello! I am the AgriMarket Assistant. Ask me about your active listings, low stock, pending orders, verification, or policies.';
  }
  if (role === 'driver') {
    return 'Hello! I am the AgriMarket Assistant. Ask me about your assigned deliveries, inter-city shipments, OTP verification, or incident reporting.';
  }
  return 'Hello! I am the AgriMarket Assistant. Ask me about your orders, nearby products, farmers, Chapa payments, or marketplace rules.';
}

export function SupportAssistant({
  role = 'buyer',
  busy = false,
  onEscalate,
}: {
  role?: string;
  busy?: boolean;
  onEscalate?: ((text: string) => void) | undefined;
}) {
  const { user, isAuthenticated } = useAuth();
  const [language, setLanguage] = useState<SupportedLanguage>(() =>
    normalizeLanguage(user?.preferredLanguage)
  );
  const [messages, setMessages] = useState<MobileChatMessageItem[]>(() => [
    {
      id: 'welcome',
      role: 'ASSISTANT',
      content: welcomeForRole(role, normalizeLanguage(user?.preferredLanguage)),
      language: normalizeLanguage(user?.preferredLanguage),
      createdAt: new Date().toISOString(),
    },
  ]);
  const [suggestions, setSuggestions] = useState<string[]>(DEFAULT_FALLBACK_SUGGESTIONS);
  const [conversations, setConversations] = useState<MobileChatConversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList<MobileChatMessageItem>>(null);
  const nextIdRef = useRef(1);

  const loadMetadata = useCallback(async () => {
    try {
      const [statusRes, suggRes] = await Promise.all([
        chatbotApi.status(isAuthenticated),
        chatbotApi.suggestions(language, isAuthenticated),
      ]);
      if (statusRes) setAiAvailable(statusRes.aiConfigured);
      if (suggRes?.suggestions?.length) setSuggestions(suggRes.suggestions);
      if (isAuthenticated) {
        const convRes = await chatbotApi.listConversations();
        if (convRes?.conversations) setConversations(convRes.conversations);
      }
    } catch {
      // Keep assistant non-blocking even if backend status fetch fails
    }
  }, [isAuthenticated, language]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  const allocId = (prefix: 'u' | 'a') => {
    const id = `${prefix}-${nextIdRef.current}`;
    nextIdRef.current += 1;
    return id;
  };

  const changeLanguage = (nextLang: SupportedLanguage) => {
    setLanguage(nextLang);
    if (messages.length <= 1) {
      setMessages([
        {
          id: 'welcome',
          role: 'ASSISTANT',
          content: welcomeForRole(role, nextLang),
          language: nextLang,
          createdAt: new Date().toISOString(),
        },
      ]);
    }
  };

  const startNewConversation = () => {
    setConversationId(null);
    setShowHistory(false);
    setMessages([
      {
        id: 'welcome',
        role: 'ASSISTANT',
        content: welcomeForRole(role, language),
        language,
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  const loadConversation = async (id: string) => {
    setShowHistory(false);
    setSending(true);
    try {
      const data = await chatbotApi.getConversationMessages(id);
      if (data) {
        setConversationId(id);
        setMessages(
          data.messages.length > 0
            ? data.messages
            : [
                {
                  id: 'welcome',
                  role: 'ASSISTANT',
                  content: welcomeForRole(role, language),
                  language,
                  createdAt: new Date().toISOString(),
                },
              ]
        );
      }
    } catch (e: unknown) {
      setMessages((prev) => [
        ...prev,
        {
          id: allocId('a'),
          role: 'ASSISTANT',
          content: getErrorMessage(e, 'Unable to load conversation history.'),
          language,
          createdAt: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || sending) return;
    if (!text) setInput('');
    setShowHistory(false);

    const nowIso = new Date().toISOString();
    setMessages((m) => [
      ...m,
      { id: allocId('u'), role: 'USER', content, language, createdAt: nowIso },
    ]);
    setSending(true);

    try {
      const res = await chatbotApi.sendMessage(
        {
          message: content,
          conversationId,
          language,
        },
        isAuthenticated
      );
      if (res) {
        if (res.conversationId) {
          setConversationId(res.conversationId);
        }
        setMessages((m) => [
          ...m,
          {
            id: res.messageId || allocId('a'),
            role: 'ASSISTANT',
            content: res.reply,
            language: res.language,
            sourceReferences: res.sourceReferences,
            toolsUsed: res.toolsUsed,
            metadata: res.retrievedAt ? { retrievedAt: res.retrievedAt } : null,
            createdAt: res.createdAt,
          },
        ]);
        if (isAuthenticated) {
          chatbotApi.listConversations().then((c) => c && setConversations(c.conversations)).catch(() => {});
        }
      }
    } catch (e: unknown) {
      if (!text && !input) {
        setInput(content);
      }
      setMessages((m) => [
        ...m,
        {
          id: allocId('a'),
          role: 'ASSISTANT',
          content: getErrorMessage(
            e,
            'AgriMarket Assistant is temporarily unavailable. You can still contact support or browse the marketplace.'
          ),
          language,
          createdAt: new Date().toISOString(),
          isError: true,
          retryPrompt: content,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const escalate = () => {
    const transcript = messages
      .filter((m) => m.role === 'USER')
      .map((m) => m.content)
      .join('\n');
    onEscalate?.(transcript || input || 'Mobile app support request');
    setMessages((m) => [
      ...m,
      {
        id: allocId('a'),
        role: 'ASSISTANT',
        content: 'I have submitted your support request. Our team will follow up with you shortly.',
        language,
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={styles.toolbar}>
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: aiAvailable ? Colors.success : Colors.warning }]} />
          <Text style={styles.statusLabel}>AI Assistant</Text>
        </View>
        <View style={styles.toolbarActions}>
          {(['en', 'am', 'om'] as const).map((code) => (
            <TouchableOpacity
              key={code}
              onPress={() => changeLanguage(code)}
              style={[styles.langBtn, language === code && styles.langBtnActive]}
            >
              <Text style={[styles.langText, language === code && styles.langTextActive]}>
                {code.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
          {isAuthenticated ? (
            <TouchableOpacity style={styles.iconBtn} onPress={() => setShowHistory((v) => !v)}>
              <Ionicons name="time-outline" size={18} color={Colors.primary} />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.iconBtn} onPress={startNewConversation}>
            <Ionicons name="add-circle-outline" size={18} color={Colors.primary} />
          </TouchableOpacity>
        </View>
      </View>

      {showHistory ? (
        <ScrollView style={styles.historyWrap} contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.sm }}>
          <Text style={styles.suggTitle}>Previous Conversations</Text>
          {conversations.length === 0 ? (
            <Text style={{ fontSize: FontSize.sm, color: Colors.textSecondary }}>
              No saved AI conversations yet.
            </Text>
          ) : (
            conversations.map((c) => (
              <TouchableOpacity
                key={c.id}
                style={[styles.historyItem, c.id === conversationId && styles.historyItemActive]}
                onPress={() => loadConversation(c.id)}
              >
                <Text style={styles.historyTitle} numberOfLines={1}>{c.title}</Text>
                {c.lastMessagePreview ? (
                  <Text style={styles.historyPreview} numberOfLines={1}>{c.lastMessagePreview}</Text>
                ) : null}
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListHeaderComponent={
            <View style={styles.suggestions}>
              <Text style={styles.suggTitle}>Suggested questions</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
                {suggestions.map((q) => (
                  <TouchableOpacity key={q} style={styles.suggChip} onPress={() => send(q)}>
                    <Text style={styles.suggText} numberOfLines={1}>{q}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.bubbleWrap, item.role === 'USER' ? styles.bubbleWrapUser : styles.bubbleWrapBot]}>
              <View
                style={[
                  styles.bubble,
                  item.role === 'USER'
                    ? styles.bubbleUser
                    : item.isError
                    ? styles.bubbleError
                    : styles.bubbleBot,
                ]}
              >
                <Text style={[styles.bubbleText, item.role === 'USER' && { color: '#fff' }]}>{item.content}</Text>
                {item.toolsUsed && item.toolsUsed.length > 0 ? (
                  <Text style={styles.metaText}>Verified live marketplace data</Text>
                ) : null}
                {item.sourceReferences && item.sourceReferences.length > 0 ? (
                  <Text style={styles.metaText}>
                    Sources: {item.sourceReferences.slice(0, 2).map((s) => s.title).join(', ')}
                  </Text>
                ) : null}
                {item.isError && item.retryPrompt ? (
                  <TouchableOpacity style={styles.retryBtn} onPress={() => send(item.retryPrompt)}>
                    <Text style={styles.retryText}>Retry</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          )}
          ListFooterComponent={
            <>
              {sending ? (
                <View style={[styles.bubbleWrap, styles.bubbleWrapBot]}>
                  <View style={[styles.bubble, styles.bubbleBot, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                    <ActivityIndicator size="small" color={Colors.primary} />
                    <Text style={styles.bubbleText}>Thinking...</Text>
                  </View>
                </View>
              ) : null}
              {onEscalate ? (
                <TouchableOpacity style={styles.escalateBtn} onPress={escalate} disabled={busy}>
                  <Ionicons name="headset-outline" size={15} color={Colors.primary} />
                  <Text style={styles.escalateText}>Contact human support</Text>
                </TouchableOpacity>
              ) : null}
            </>
          }
        />
      )}

      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          placeholder="Ask about orders, prices, or policies…"
          placeholderTextColor={Colors.textMuted}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => send()}
          returnKeyType="send"
          multiline
        />
        <TouchableOpacity style={styles.sendBtn} onPress={() => send()} disabled={sending || !input.trim()}>
          <Ionicons name="send" size={16} color="#fff" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusLabel: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.text },
  toolbarActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  langBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surfaceAlt,
  },
  langBtnActive: { backgroundColor: Colors.primary },
  langText: { fontSize: 11, fontWeight: '700', color: Colors.textSecondary },
  langTextActive: { color: '#fff' },
  iconBtn: { padding: 4 },
  historyWrap: { flex: 1, backgroundColor: Colors.background },
  historyItem: {
    padding: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  historyItemActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryLight },
  historyTitle: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  historyPreview: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  list: { padding: Spacing.lg, paddingBottom: Spacing.md },
  suggestions: { marginBottom: Spacing.md },
  suggTitle: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textMuted, marginBottom: Spacing.sm, textTransform: 'uppercase' },
  suggChip: {
    backgroundColor: Colors.primaryLight,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    maxWidth: 230,
  },
  suggText: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.primary },
  bubbleWrap: { marginBottom: Spacing.sm },
  bubbleWrapUser: { alignItems: 'flex-end' },
  bubbleWrapBot: { alignItems: 'flex-start' },
  bubble: { maxWidth: '84%', borderRadius: Radius.xl, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  bubbleUser: { backgroundColor: Colors.primary, borderBottomRightRadius: 4 },
  bubbleBot: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderBottomLeftRadius: 4 },
  bubbleError: { backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: FontSize.sm, color: Colors.text, lineHeight: 20 },
  metaText: { fontSize: 10, fontWeight: '600', color: Colors.textSecondary, marginTop: 6 },
  retryBtn: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    backgroundColor: Colors.warning,
  },
  retryText: { fontSize: FontSize.xs, fontWeight: '700', color: '#fff' },
  escalateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: Radius.full,
    paddingVertical: 10,
    marginTop: Spacing.sm,
  },
  escalateText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  input: {
    flex: 1,
    backgroundColor: Colors.surfaceAlt,
    borderRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 10,
    fontSize: FontSize.sm,
    color: Colors.text,
    maxHeight: 100,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
