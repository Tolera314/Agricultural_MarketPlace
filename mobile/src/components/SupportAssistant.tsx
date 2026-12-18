import React, { useEffect, useRef, useState } from 'react';
import {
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

interface Msg {
  id: string;
  from: 'user' | 'bot';
  text: string;
}

const FAQS: { q: string; a: string }[] = [
  { q: 'How do I place an order?', a: 'Browse the Market tab, open a product, choose a quantity and delivery address, then confirm your order. Payment can be made via Chapa or cash on delivery.' },
  { q: 'How do I track my order?', a: 'Open Orders, tap any order, and use the Track action to see the latest delivery status updates.' },
  { q: 'How do payments work?', a: 'Orders support online payment through Chapa and cash on delivery (COD). COD amounts are collected by the driver on arrival.' },
  { q: 'How do I become a verified farmer?', a: 'Complete your farmer profile and submit verification documents from your Profile tab. Our team reviews submissions and updates your verification status.' },
  { q: 'What should I do if my delivery is late?', a: 'Open the order in Orders, tap Track for the latest status, or message us here describing the issue and your order number.' },
  { q: 'How do I report a problem with a product?', a: 'Open the product, contact the farmer directly through Messages, or escalate here so our support team can create a ticket for you.' },
];

function botReply(input: string): string {
  const t = input.toLowerCase();
  const match = FAQS.find((f) => {
    const words = f.q.toLowerCase().replace(/[^a-z\s]/g, '').split(' ').filter((w) => w.length > 3);
    return words.some((w) => t.includes(w)) && words.filter((w) => t.includes(w)).length >= Math.min(2, words.length);
  });
  if (match) return match.a;
  if (/(human|agent|person|someone|support team|ticket)/.test(t)) {
    return 'I can help with common questions, but a human agent can assist with account, payment, or dispute issues. Type your issue below and tap "Contact Support" — our team will follow up.';
  }
  return 'I can help with ordering, payments, deliveries, and verification. Try one of the suggested questions, or describe your issue and choose Contact Support to reach our team.';
}

export function SupportAssistant({
  role = 'buyer',
  busy = false,
  onEscalate,
}: {
  role?: string;
  busy?: boolean;
  onEscalate?: (text: string) => void;
}) {
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: 'welcome',
      from: 'bot',
      text:
        role === 'farmer'
          ? 'Hello! I\'m the AgriMarket assistant. Ask me about orders, products, verification, or earnings.'
          : role === 'driver'
          ? 'Hello! I\'m the AgriMarket assistant. Ask me about deliveries, offers, or earnings.'
          : 'Hello! I\'m the AgriMarket assistant. Ask me about orders, payments, or deliveries.',
    },
  ]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const listRef = useRef<FlatList<Msg>>(null);
  const nextIdRef = useRef(1);
  const replyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    };
  }, []);

  const allocId = (prefix: 'u' | 'b') => {
    const id = `${prefix}-${nextIdRef.current}`;
    nextIdRef.current += 1;
    return id;
  };

  const send = (text?: string) => {
    const content = (text ?? input).trim();
    if (!content) return;
    setInput('');
    const userMsg: Msg = { id: allocId('u'), from: 'user', text: content };
    setMessages((m) => [...m, userMsg]);
    setTyping(true);
    if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    replyTimerRef.current = setTimeout(() => {
      setMessages((m) => [...m, { id: allocId('b'), from: 'bot', text: botReply(content) }]);
      setTyping(false);
    }, 500);
  };

  const escalate = () => {
    const transcript = messages.filter((m) => m.from === 'user').map((m) => m.text).join('\n');
    onEscalate?.(transcript || input || 'Mobile app support request');
    setMessages((m) => [...m, { id: allocId('b'), from: 'bot', text: 'I\'ve passed your conversation to our support team. They will follow up with you shortly.' }]);
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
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
              {FAQS.slice(0, 4).map((f) => (
                <TouchableOpacity key={f.q} style={styles.suggChip} onPress={() => send(f.q)}>
                  <Text style={styles.suggText} numberOfLines={1}>{f.q}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        }
        renderItem={({ item }) => (
          <View style={[styles.bubbleWrap, item.from === 'user' ? styles.bubbleWrapUser : styles.bubbleWrapBot]}>
            <View style={[styles.bubble, item.from === 'user' ? styles.bubbleUser : styles.bubbleBot]}>
              <Text style={[styles.bubbleText, item.from === 'user' && { color: '#fff' }]}>{item.text}</Text>
            </View>
          </View>
        )}
        ListFooterComponent={
          <>
            {typing ? (
              <View style={[styles.bubbleWrap, styles.bubbleWrapBot]}>
                <View style={[styles.bubble, styles.bubbleBot]}>
                  <Text style={styles.bubbleText}>…</Text>
                </View>
              </View>
            ) : null}
            <TouchableOpacity style={styles.escalateBtn} onPress={escalate} disabled={busy}>
              <Ionicons name="headset-outline" size={15} color={Colors.primary} />
              <Text style={styles.escalateText}>Contact human support</Text>
            </TouchableOpacity>
          </>
        }
      />
      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          placeholder="Type your question…"
          placeholderTextColor={Colors.textMuted}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => send()}
          returnKeyType="send"
          multiline
        />
        <TouchableOpacity style={styles.sendBtn} onPress={() => send()}>
          <Ionicons name="send" size={16} color="#fff" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  list: { padding: Spacing.lg, paddingBottom: Spacing.md },
  suggestions: { marginBottom: Spacing.md },
  suggTitle: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textMuted, marginBottom: Spacing.sm, textTransform: 'uppercase' },
  suggChip: {
    backgroundColor: Colors.primaryLight, borderRadius: Radius.full,
    paddingHorizontal: Spacing.md, paddingVertical: 7, maxWidth: 220,
  },
  suggText: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.primary },
  bubbleWrap: { marginBottom: Spacing.sm },
  bubbleWrapUser: { alignItems: 'flex-end' },
  bubbleWrapBot: { alignItems: 'flex-start' },
  bubble: { maxWidth: '82%', borderRadius: Radius.xl, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  bubbleUser: { backgroundColor: Colors.primary, borderBottomRightRadius: 4 },
  bubbleBot: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: FontSize.sm, color: Colors.text, lineHeight: 20 },
  escalateBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderColor: Colors.primary, borderRadius: Radius.full,
    paddingVertical: 10, marginTop: Spacing.sm,
  },
  escalateText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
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
