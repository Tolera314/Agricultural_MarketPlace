import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { MenuButton } from './AiButtons';
import { useAuth } from '../contexts/AuthContext';
import { normalizeLanguage, type SupportedLanguage } from '../lib/i18n';
import {
  chatbotApi,
  type MobileChatConversation,
  type MobileChatMessageItem,
  type MobileChatStreamMeta,
  type MobileChatTurnResult,
} from '../services/chatbotApi';
import { getErrorMessage } from '../utils/format';

// ─── Toolbar menu icon ────────────────────────────────────────────────────────
// Three-line hamburger with a shorter middle line (matches sidebar reference).
// When history is open it shows a back-to-chat chevron instead.

function MenuSvgIcon({ active, color }: { active: boolean; color: string }) {
  if (active) {
    // Chat bubble icon — indicates "back to chat"
    return (
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Path
          d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path d="M3 6h18"  stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Path d="M3 12h10" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Path d="M3 18h18" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STREAMING_MSG_ID = '__streaming__';

const DEFAULT_FALLBACK_SUGGESTIONS = [
  'How do I place an order?',
  'What payment methods does AgriMarket support?',
  'How does delivery tracking work?',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function welcomeForRole(role: string, lang: SupportedLanguage): string {
  if (lang === 'am') {
    return 'ሰላም! እኔ የAgriMarket AI ረዳት ነኝ። ስለ ትዕዛዞች፣ ምርቶች፣ የChapa ክፍያ እና አቅርቦት ይጠይቁኝ።';
  }
  if (lang === 'om') {
    return 'Akkam! Ani Gargaaraa AI AgriMarket ti. Waa\'ee ajajaa, oomishaa, Chapa fi geejjibaa na gaafadhu.';
  }
  if (role === 'farmer') {
    return 'Hello! I am the AgriMarket Assistant. Ask me about your active listings, low stock, pending orders, verification, or policies.';
  }
  if (role === 'driver') {
    return 'Hello! I am the AgriMarket Assistant. Ask me about your assigned deliveries, inter-city shipments, OTP verification, or incident reporting.';
  }
  return 'Hello! I am the AgriMarket Assistant. Ask me about your orders, nearby products, farmers, Chapa payments, or marketplace rules.';
}

function formatSafeMobileSource(ref: { title: string; sectionHeading?: string | null }): string {
  const cleanTitle = String(ref.title || '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/docs\/[a-z0-9_./-]+\.md(?:#[^\s]*)?/gi, '')
    .trim();
  const cleanSection = ref.sectionHeading
    ? String(ref.sectionHeading).replace(/https?:\/\/\S+/gi, '').trim()
    : '';
  if (cleanSection && cleanSection.toLowerCase() !== cleanTitle.toLowerCase()) {
    return `${cleanTitle} · ${cleanSection}`;
  }
  return cleanTitle || 'AgriMarket Help Guide';
}

// ─── Inline markdown renderer ─────────────────────────────────────────────────

function renderInlineMarkdown(
  line: string,
  baseColor: string,
  codeBg: string,
  codeColor: string
) {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <Text key={`b-${idx}`} style={{ fontWeight: '800', color: baseColor }}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <Text
          key={`c-${idx}`}
          style={{
            fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
            fontSize: FontSize.xs,
            backgroundColor: codeBg,
            color: codeColor,
          }}
        >
          {` ${part.slice(1, -1)} `}
        </Text>
      );
    }
    return <React.Fragment key={`t-${idx}`}>{part}</React.Fragment>;
  });
}

function FormattedBubbleContent({
  content,
  isUser,
  isDark,
  primaryOnDarkText,
}: {
  content: string;
  isUser: boolean;
  isDark: boolean;
  primaryOnDarkText: string;
}) {
  if (isUser) {
    return <Text style={[styles.bubbleText, { color: primaryOnDarkText }]}>{content}</Text>;
  }

  const baseColor = isDark ? Colors.darkText : Colors.text;
  const codeBg = isDark ? '#132A20' : '#EBF7F0';
  const codeColor = isDark ? Colors.primaryDarkTheme : Colors.primaryDark;
  const lines = String(content || '')
    .replace(/\r\n/g, '\n')
    .split('\n');

  return (
    <View style={{ gap: 4 }}>
      {lines.map((rawLine, index) => {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          return <View key={`gap-${index}`} style={{ height: 4 }} />;
        }
        const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
        if (headingMatch) {
          return (
            <Text key={`h-${index}`} style={[styles.bubbleText, { fontWeight: '800', color: baseColor }]}>
              {renderInlineMarkdown(headingMatch[1], baseColor, codeBg, codeColor)}
            </Text>
          );
        }
        const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <Text key={`li-${index}`} style={[styles.bubbleText, { color: baseColor, paddingLeft: 6 }]}>
              {'• '}
              {renderInlineMarkdown(bulletMatch[1], baseColor, codeBg, codeColor)}
            </Text>
          );
        }
        return (
          <Text key={`p-${index}`} style={[styles.bubbleText, { color: baseColor }]}>
            {renderInlineMarkdown(trimmed, baseColor, codeBg, codeColor)}
          </Text>
        );
      })}
    </View>
  );
}

// ─── Streaming indicator (three animated dots) ────────────────────────────────

function TypingDots({ color }: { color: string }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setFrame((f) => (f + 1) % 4), 480);
    return () => clearInterval(id);
  }, []);
  const dots = '.'.repeat(frame);
  return (
    <Text style={[styles.bubbleText, { color, minWidth: 20 }]}>
      Thinking{dots}
    </Text>
  );
}

// ─── History item with inline rename ─────────────────────────────────────────

function HistoryItem({
  conv,
  isActive,
  onPress,
  onRename,
  onDelete,
}: {
  conv: MobileChatConversation;
  isActive: boolean;
  onPress: () => void;
  onRename: (newTitle: string) => void;
  onDelete: () => void;
}) {
  const theme = useThemeColors();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(conv.title);

  const commitRename = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== conv.title) onRename(trimmed);
    else setDraft(conv.title);
  };

  return (
    <View
      style={[
        styles.historyItem,
        { backgroundColor: theme.surface, borderColor: theme.border },
        isActive && { borderColor: theme.primary, backgroundColor: theme.primaryTint },
      ]}
    >
      {editing ? (
        <TextInput
          style={[styles.historyRenameInput, { color: theme.text, borderColor: theme.primary, backgroundColor: theme.surfaceAlt }]}
          value={draft}
          onChangeText={setDraft}
          onBlur={commitRename}
          onSubmitEditing={commitRename}
          autoFocus
          returnKeyType="done"
          selectTextOnFocus
        />
      ) : (
        <TouchableOpacity style={{ flex: 1 }} onPress={onPress} activeOpacity={0.75}>
          <Text style={[styles.historyTitle, { color: theme.text }]} numberOfLines={1}>
            {conv.title}
          </Text>
          {conv.lastMessagePreview ? (
            <Text style={[styles.historyPreview, { color: theme.textSecondary }]} numberOfLines={1}>
              {conv.lastMessagePreview}
            </Text>
          ) : null}
        </TouchableOpacity>
      )}

      <View style={styles.historyActions}>
        <TouchableOpacity
          onPress={() => { setEditing(true); setDraft(conv.title); }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
        >
          <Ionicons name="pencil-outline" size={15} color={theme.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onDelete}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
        >
          <Ionicons name="trash-outline" size={15} color={theme.danger} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function SupportAssistant({
  role = 'buyer',
  busy = false,
  onEscalate,
}: {
  role?: string;
  busy?: boolean;
  onEscalate?: ((text: string) => void) | undefined;
}) {
  const theme = useThemeColors();
  const { user, isAuthenticated } = useAuth();
  const router = useRouter();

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
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [input, setInput] = useState('');

  // Streaming state
  const [streaming, setStreaming] = useState(false);
  const [streamingToken, setStreamingToken] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const listRef = useRef<FlatList<MobileChatMessageItem>>(null);
  const nextIdRef = useRef(1);

  const allocId = (prefix: 'u' | 'a') => {
    const id = `${prefix}-${nextIdRef.current}`;
    nextIdRef.current += 1;
    return id;
  };

  // ── Metadata load ────────────────────────────────────────────────────────

  const loadMetadata = useCallback(async () => {
    try {
      setMetadataError(null);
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
    } catch (err: unknown) {
      setMetadataError(getErrorMessage(err, 'Live assistant status could not be refreshed.'));
    }
  }, [isAuthenticated, language]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  // ── Conversation actions ─────────────────────────────────────────────────

  const changeLanguage = (nextLang: SupportedLanguage) => {
    setLanguage(nextLang);
    if (messages.length <= 1) {
      setMessages([{
        id: 'welcome',
        role: 'ASSISTANT',
        content: welcomeForRole(role, nextLang),
        language: nextLang,
        createdAt: new Date().toISOString(),
      }]);
    }
  };

  const startNewConversation = () => {
    // Cancel any in-progress stream
    abortRef.current?.abort();
    setConversationId(null);
    setShowHistory(false);
    setStreaming(false);
    setStreamingToken('');
    setMessages([{
      id: 'welcome',
      role: 'ASSISTANT',
      content: welcomeForRole(role, language),
      language,
      createdAt: new Date().toISOString(),
    }]);
  };

  const loadConversation = async (id: string) => {
    setShowHistory(false);
    setStreaming(true);
    try {
      const data = await chatbotApi.getConversationMessages(id);
      if (data) {
        setConversationId(id);
        setMessages(
          data.messages.length > 0
            ? data.messages
            : [{
                id: 'welcome',
                role: 'ASSISTANT',
                content: welcomeForRole(role, language),
                language,
                createdAt: new Date().toISOString(),
              }]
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
      setStreaming(false);
    }
  };

  const handleRename = async (id: string, newTitle: string) => {
    try {
      await chatbotApi.renameConversation(id, newTitle);
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: newTitle } : c))
      );
    } catch {
      // silent — rename is non-critical
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await chatbotApi.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (conversationId === id) startNewConversation();
    } catch {
      // silent
    }
  };

  const stopStream = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setStreamingToken('');
  };

  // ── Send with SSE streaming ───────────────────────────────────────────────

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || streaming) return;
    if (!text) setInput('');
    setShowHistory(false);

    const userMsgId = allocId('u');
    setMessages((m) => [
      ...m,
      { id: userMsgId, role: 'USER', content, language, createdAt: new Date().toISOString() },
    ]);

    // Start streaming
    setStreaming(true);
    setStreamingToken('');

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    // Accumulate tokens into a ref so we can read the final value in onDone
    let accumulated = '';

    try {
      const result = await chatbotApi.streamMessage(
        { message: content, conversationId, language },
        {
          onMeta: (meta: MobileChatStreamMeta) => {
            if (meta.conversationId) setConversationId(meta.conversationId);
          },
          onToken: (token: string) => {
            accumulated += token;
            setStreamingToken(accumulated);
            listRef.current?.scrollToEnd({ animated: false });
          },
          onDone: (finalResult: MobileChatTurnResult) => {
            if (finalResult.conversationId) setConversationId(finalResult.conversationId);
          },
          onError: (msg: string) => {
            // Handled in catch below after re-throw
          },
        },
        isAuthenticated,
        ctrl.signal
      );

      // Stream completed — commit the final message
      setStreamingToken('');
      setStreaming(false);
      abortRef.current = null;

      setMessages((m) => [
        ...m,
        {
          id: result.messageId || allocId('a'),
          role: 'ASSISTANT',
          content: result.reply || accumulated,
          language: result.language,
          sourceReferences: result.sourceReferences,
          toolsUsed: result.toolsUsed,
          metadata: result.retrievedAt ? { retrievedAt: result.retrievedAt } : null,
          createdAt: result.createdAt,
        },
      ]);

      if (isAuthenticated) {
        chatbotApi
          .listConversations()
          .then((c) => c && setConversations(c.conversations))
          .catch(() => {});
      }
    } catch (e: unknown) {
      if ((e as Error)?.name === 'AbortError') {
        // User stopped stream — if we have partial content, commit it
        setStreaming(false);
        setStreamingToken('');
        abortRef.current = null;
        if (accumulated.trim()) {
          setMessages((m) => [
            ...m,
            {
              id: allocId('a'),
              role: 'ASSISTANT',
              content: accumulated.trim() + '\n\n*(response stopped)*',
              language,
              createdAt: new Date().toISOString(),
            },
          ]);
        }
        return;
      }

      setStreaming(false);
      setStreamingToken('');
      abortRef.current = null;

      // Restore draft so user can retry without retyping
      if (!text) setInput(content);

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

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      {/* ── Toolbar ── */}
      <View style={[styles.toolbar, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor:
                  aiAvailable === false
                    ? Colors.warning
                    : aiAvailable
                    ? theme.primary
                    : Colors.textMuted,
              },
            ]}
          />
          <Text style={[styles.statusLabel, { color: theme.text }]}>AI Assistant</Text>
        </View>

        <View style={styles.toolbarActions}>
          {(['en', 'am', 'om'] as const).map((code) => (
            <TouchableOpacity
              key={code}
              onPress={() => changeLanguage(code)}
              style={[
                styles.langBtn,
                { backgroundColor: theme.surfaceAlt },
                language === code && { backgroundColor: theme.primary },
              ]}
            >
              <Text
                style={[
                  styles.langText,
                  { color: theme.textSecondary },
                  language === code && { color: theme.primaryOnDarkText },
                ]}
              >
                {code.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}

          {isAuthenticated ? (
            showHistory ? (
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => setShowHistory(false)}
                accessibilityRole="button"
                accessibilityLabel="Back to chat"
              >
                <Ionicons name="chatbubble-outline" size={18} color={theme.primary} />
              </TouchableOpacity>
            ) : (
              <MenuButton
                size={36}
                onPress={() => setShowHistory(true)}
              />
            )
          ) : null}
          <TouchableOpacity style={styles.iconBtn} onPress={startNewConversation}>
            <Ionicons name="add-circle-outline" size={18} color={theme.primary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Conversation history panel ── */}
      {showHistory ? (
        <ScrollView
          style={[styles.historyWrap, { backgroundColor: theme.background }]}
          contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.sm }}
        >
          <Text style={[styles.suggTitle, { color: theme.textMuted }]}>Previous Conversations</Text>
          {conversations.length === 0 ? (
            <Text style={{ fontSize: FontSize.sm, color: theme.textSecondary }}>
              No saved AI conversations yet.
            </Text>
          ) : (
            conversations.map((c) => (
              <HistoryItem
                key={c.id}
                conv={c}
                isActive={c.id === conversationId}
                onPress={() => loadConversation(c.id)}
                onRename={(newTitle) => handleRename(c.id, newTitle)}
                onDelete={() => handleDelete(c.id)}
              />
            ))
          )}
        </ScrollView>
      ) : (
        /* ── Message list ── */
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListHeaderComponent={
            <View style={styles.suggestions}>
              {/* ── Guest sign-in prompt ── */}
              {!isAuthenticated ? (
                <View style={[styles.signInBanner, { backgroundColor: theme.primaryTint, borderColor: theme.primary + '33' }]}>
                  <Text style={[styles.signInText, { color: theme.text }]}>
                    Sign in to check personal orders, deliveries, and saved chat history.
                  </Text>
                  <TouchableOpacity
                    style={[styles.signInBtn, { backgroundColor: theme.primary }]}
                    onPress={() => router.push('/(auth)/login')}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="log-in-outline" size={15} color="#fff" />
                    <Text style={styles.signInBtnText}>Sign in</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {metadataError || !aiAvailable ? (
                <Text style={[styles.suggTitle, { color: theme.warning, marginBottom: Spacing.xs }]}>
                  {metadataError ||
                    'Assistant AI is running in degraded mode — core marketplace guidance remains available.'}
                </Text>
              ) : null}
              <Text style={[styles.suggTitle, { color: theme.textMuted }]}>Suggested questions</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: Spacing.sm }}
              >
                {suggestions.map((q) => (
                  <TouchableOpacity
                    key={q}
                    style={[styles.suggChip, { backgroundColor: theme.primaryTint }]}
                    onPress={() => send(q)}
                    disabled={streaming}
                  >
                    <Text style={[styles.suggText, { color: theme.primary }]} numberOfLines={1}>
                      {q}
                    </Text>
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
                    ? [styles.bubbleUser, { backgroundColor: theme.primary }]
                    : item.isError
                    ? [styles.bubbleError, { borderColor: theme.warning }]
                    : [styles.bubbleBot, { backgroundColor: theme.surface, borderColor: theme.border }],
                ]}
              >
                <FormattedBubbleContent
                  content={item.content}
                  isUser={item.role === 'USER'}
                  isDark={theme.isDark}
                  primaryOnDarkText={theme.primaryOnDarkText}
                />
                {item.toolsUsed && item.toolsUsed.length > 0 ? (
                  <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                    Verified live marketplace data
                  </Text>
                ) : null}
                {item.sourceReferences && item.sourceReferences.length > 0 ? (
                  <View style={styles.sourcesRow}>
                    {item.sourceReferences.slice(0, 3).map((s, idx) => (
                      <View
                        key={`src-${idx}`}
                        style={[
                          styles.sourceChip,
                          { borderColor: theme.primary + '55', backgroundColor: theme.primaryTint },
                        ]}
                      >
                        <Text
                          style={[styles.sourceChipText, { color: theme.primary }]}
                          numberOfLines={1}
                        >
                          {formatSafeMobileSource(s)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {item.isError && item.retryPrompt ? (
                  <TouchableOpacity
                    style={styles.retryBtn}
                    onPress={() => send(item.retryPrompt)}
                    disabled={streaming}
                  >
                    <Text style={styles.retryText}>Retry</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          )}
          ListFooterComponent={
            <>
              {/* Live streaming bubble */}
              {streaming && streamingToken ? (
                <View style={[styles.bubbleWrap, styles.bubbleWrapBot]}>
                  <View
                    style={[
                      styles.bubble,
                      styles.bubbleBot,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                    ]}
                  >
                    <FormattedBubbleContent
                      content={streamingToken}
                      isUser={false}
                      isDark={theme.isDark}
                      primaryOnDarkText={theme.primaryOnDarkText}
                    />
                    {/* Blinking cursor */}
                    <Text style={{ color: theme.primary, fontWeight: '800', marginTop: 2 }}>▌</Text>
                  </View>
                </View>
              ) : null}

              {/* Typing indicator — shown while streaming with no tokens yet */}
              {streaming && !streamingToken ? (
                <View style={[styles.bubbleWrap, styles.bubbleWrapBot]}>
                  <View
                    style={[
                      styles.bubble,
                      styles.bubbleBot,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                      },
                    ]}
                  >
                    <ActivityIndicator size="small" color={theme.primary} />
                    <TypingDots color={theme.text} />
                  </View>
                </View>
              ) : null}

              {onEscalate ? (
                <TouchableOpacity
                  style={[styles.escalateBtn, { borderColor: theme.primary }]}
                  onPress={escalate}
                  disabled={busy || streaming}
                >
                  <Ionicons name="headset-outline" size={15} color={theme.primary} />
                  <Text style={[styles.escalateText, { color: theme.primary }]}>
                    Contact human support
                  </Text>
                </TouchableOpacity>
              ) : null}
            </>
          }
        />
      )}

      {/* ── Input bar ── */}
      <View
        style={[
          styles.inputBar,
          { backgroundColor: theme.surface, borderTopColor: theme.border },
        ]}
      >
        <TextInput
          style={[
            styles.input,
            { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border },
          ]}
          placeholder="Ask about orders, prices, or policies…"
          placeholderTextColor={theme.textMuted}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => void send()}
          returnKeyType="send"
          multiline
          editable={!streaming}
        />

        {streaming ? (
          /* Stop button while streaming */
          <TouchableOpacity
            style={[styles.sendBtn, { backgroundColor: theme.danger }]}
            onPress={stopStream}
          >
            <Ionicons name="stop" size={16} color="#fff" />
          </TouchableOpacity>
        ) : (
          /* Send button */
          <TouchableOpacity
            style={[
              styles.sendBtn,
              { backgroundColor: theme.primary },
              !input.trim() && { opacity: 0.45 },
            ]}
            onPress={() => void send()}
            disabled={!input.trim()}
          >
            <Ionicons name="send" size={16} color={theme.primaryOnDarkText} />
          </TouchableOpacity>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusLabel: { fontSize: FontSize.xs, fontWeight: '700' },
  toolbarActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  langBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.sm,
  },
  langText: { fontSize: 11, fontWeight: '700' },
  iconBtn: { padding: 4 },

  historyWrap: { flex: 1 },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    marginBottom: Spacing.sm,
  },
  historyTitle: { fontSize: FontSize.sm, fontWeight: '700' },
  historyPreview: { fontSize: FontSize.xs, marginTop: 2 },
  historyRenameInput: {
    flex: 1,
    fontSize: FontSize.sm,
    fontWeight: '700',
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  historyActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },

  list: { padding: Spacing.lg, paddingBottom: Spacing.md },
  suggestions: { marginBottom: Spacing.md },
  suggTitle: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    marginBottom: Spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  suggChip: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    maxWidth: 230,
  },
  suggText: { fontSize: FontSize.xs, fontWeight: '600' },

  bubbleWrap: { marginBottom: Spacing.sm },
  bubbleWrapUser: { alignItems: 'flex-end' },
  bubbleWrapBot: { alignItems: 'flex-start' },
  bubble: {
    maxWidth: '84%',
    borderRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  bubbleUser: { borderBottomRightRadius: 4 },
  bubbleBot: { borderWidth: 1, borderBottomLeftRadius: 4 },
  bubbleError: { backgroundColor: '#FFFBEB', borderWidth: 1, borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: FontSize.sm, lineHeight: 20 },
  metaText: { fontSize: 10, fontWeight: '600', marginTop: 6 },
  sourcesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  sourceChip: { borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  sourceChipText: { fontSize: 10, fontWeight: '700' },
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
    borderRadius: Radius.full,
    paddingVertical: 10,
    marginTop: Spacing.sm,
  },
  escalateText: { fontSize: FontSize.xs, fontWeight: '700' },

  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 10,
    fontSize: FontSize.sm,
    maxHeight: 100,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── Guest sign-in banner ──────────────────────────────────────
  signInBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  signInText: {
    flex: 1,
    fontSize: FontSize.xs,
    lineHeight: 18,
    fontWeight: '500',
  },
  signInBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  signInBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
});
