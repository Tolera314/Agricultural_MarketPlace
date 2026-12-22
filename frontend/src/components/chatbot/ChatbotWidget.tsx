'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Bot } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  chatbotApi,
  type ChatConversationSummary,
  type ChatMessageItem,
} from '@/lib/chatbotApi';
import { getHumanReadableErrorMessage } from '@/lib/errorHandler';
import { normalizeLanguage, readCachedLanguage, type SupportedLanguage } from '@/lib/i18n';
import { ChatHeader } from './ChatHeader';
import { ChatInput } from './ChatInput';
import { ChatWindow } from './ChatWindow';

const HIDDEN_ROUTE_PREFIXES = [
  '/login',
  '/signup',
  '/verify-otp',
  '/forgot-password',
  '/reset-password',
  '/auth',
  '/onboarding',
  '/offline',
  '/checkout',
];

function formatRoleSubtitle(role?: string | null): string {
  switch (role) {
    case 'BUYER':
      return 'Buyer Assistant';
    case 'FARMER':
      return 'Farmer Assistant';
    case 'DELIVERY_WORKER':
      return 'Courier Assistant';
    case 'ADMIN':
      return 'Admin Assistant';
    case 'SUPERADMIN':
      return 'SuperAdmin Assistant';
    default:
      return 'Marketplace Guide';
  }
}

function makeWelcomeMessage(role?: string | null, lang: SupportedLanguage = 'en'): ChatMessageItem {
  let content =
    'Hello! I am the AgriMarket Assistant. Ask me about marketplace policies, Chapa payments, nearby products, farmers, or delivery rules.';
  if (lang === 'am') {
    content =
      'ሰላም! እኔ የAgriMarket AI ረዳት ነኝ። ስለ ትዕዛዞች፣ ምርቶች፣ የChapa ክፍያ እና የአቅርቦት ደንቦች በአማርኛ፣ በአፋን ኦሮሞ ወይም በእንግሊዝኛ ይጠይቁኝ።';
  } else if (lang === 'om') {
    content =
      'Akkam! Ani Gargaaraa AI AgriMarket ti. Waa’ee ajajaa, oomishaa, kaffaltii Chapa fi seera geejjibaa Afaan Oromoo, Amaariffa ykn Ingliziffaan na gaafadhu.';
  } else if (role === 'FARMER') {
    content =
      'Hello! I am the AgriMarket Assistant. Ask me about your active listings, low stock, orders awaiting confirmation, or farm verification rules.';
  } else if (role === 'DELIVERY_WORKER') {
    content =
      'Hello! I am the AgriMarket Assistant. Ask me about your assigned deliveries, inter-city shipments, OTP handover, or what to do if delivery fails.';
  } else if (role === 'ADMIN' || role === 'SUPERADMIN') {
    content =
      'Hello! I am the AgriMarket Assistant. Ask me about registered users, pending farmer approvals, order & delivery statistics, or platform governance policies.';
  } else if (role === 'BUYER') {
    content =
      'Hello! I am the AgriMarket Assistant. Ask me about your latest order, available produce in your city, nearby farmers, payments, or how to leave reviews.';
  }

  return {
    id: `welcome-${role || 'guest'}-${lang}`,
    role: 'ASSISTANT',
    content,
    language: lang,
    createdAt: new Date().toISOString(),
  };
}

export function ChatbotWidget() {
  const pathname = usePathname() || '/';
  const { user, isAuthenticated } = useAuth();

  const isHiddenRoute = useMemo(
    () => HIDDEN_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix)),
    [pathname]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [aiAvailable, setAiAvailable] = useState(true);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [conversations, setConversations] = useState<ChatConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  // Sync preferred language from authenticated user profile or local cache
  useEffect(() => {
    const resolved = user?.preferredLanguage
      ? normalizeLanguage(user.preferredLanguage)
      : readCachedLanguage();
    setLanguage(resolved);
  }, [user?.preferredLanguage]);

  // Reset messages cleanly when role/session changes
  useEffect(() => {
    setActiveConversationId(null);
    setConversations([]);
    setShowHistory(false);
    setMessages([makeWelcomeMessage(user?.role, language)]);
  }, [user?.id, user?.role]);

  // Load status, suggestions & history lazily when opened
  const refreshMetadata = useCallback(async () => {
    try {
      const [statusRes, suggRes] = await Promise.all([
        chatbotApi.getStatus(isAuthenticated),
        chatbotApi.getSuggestions(language, isAuthenticated),
      ]);
      setAiAvailable(statusRes.aiConfigured);
      setSuggestions(suggRes.suggestions || []);

      if (isAuthenticated) {
        const histRes = await chatbotApi.listConversations(1, 20);
        setConversations(histRes.conversations || []);
      }
    } catch {
      // Never impact main marketplace UI if assistant status lookup fails
    }
  }, [isAuthenticated, language]);

  useEffect(() => {
    if (!isOpen) return;
    refreshMetadata();
  }, [isOpen, refreshMetadata]);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen]);

  const handleLanguageChange = (nextLang: SupportedLanguage) => {
    setLanguage(nextLang);
    if (messages.length <= 1) {
      setMessages([makeWelcomeMessage(user?.role, nextLang)]);
    }
  };

  const handleNewConversation = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setShowHistory(false);
    setActiveConversationId(null);
    setMessages([makeWelcomeMessage(user?.role, language)]);
  };

  const handleSelectConversation = async (conversationId: string) => {
    setShowHistory(false);
    setIsLoadingMessages(true);
    try {
      const res = await chatbotApi.getConversationMessages(conversationId);
      setActiveConversationId(conversationId);
      setMessages(
        res.messages.length > 0
          ? res.messages
          : [makeWelcomeMessage(user?.role, normalizeLanguage(res.conversation.language))]
      );
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'ASSISTANT',
          content: getHumanReadableErrorMessage(err, 'Could not load that conversation.'),
          language,
          createdAt: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      setIsLoadingMessages(false);
    }
  };

  const handleRenameConversation = async (conversationId: string, title: string) => {
    const res = await chatbotApi.renameConversation(conversationId, title);
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, title: res.conversation.title } : c))
    );
  };

  const handleDeleteConversation = async (conversationId: string) => {
    await chatbotApi.deleteConversation(conversationId);
    setConversations((prev) => prev.filter((c) => c.id !== conversationId));
    if (activeConversationId === conversationId) {
      handleNewConversation();
    }
  };

  const submitPrompt = async (promptText: string, clearDraft: boolean) => {
    const trimmed = promptText.trim();
    if (!trimmed || isStreaming) return;

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;
    const nowIso = new Date().toISOString();

    if (clearDraft) {
      setDraft('');
    }
    setShowHistory(false);
    setIsStreaming(true);

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'USER', content: trimmed, language, createdAt: nowIso },
      { id: assistantMsgId, role: 'ASSISTANT', content: '', language, createdAt: nowIso },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const final = await chatbotApi.streamMessage(
        {
          message: trimmed,
          conversationId: activeConversationId,
          language,
        },
        {
          onMeta: (meta) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      toolsUsed: meta.toolsUsed,
                      sourceReferences: meta.sourceReferences,
                      metadata: meta.retrievedAt ? { retrievedAt: meta.retrievedAt } : m.metadata,
                    }
                  : m
              )
            );
          },
          onToken: (token) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: `${m.content}${token}` } : m
              )
            );
          },
          onDone: (result) => {
            if (result.conversationId) {
              setActiveConversationId(result.conversationId);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      id: result.messageId || assistantMsgId,
                      content: result.reply,
                      language: result.language,
                      toolsUsed: result.toolsUsed,
                      sourceReferences: result.sourceReferences,
                      metadata: result.retrievedAt ? { retrievedAt: result.retrievedAt } : undefined,
                      createdAt: result.createdAt,
                    }
                  : m
              )
            );
          },
        },
        isAuthenticated,
        controller.signal
      );

      if (final.conversationId && isAuthenticated) {
        chatbotApi.listConversations(1, 20).then((r) => setConversations(r.conversations || [])).catch(() => {});
      }
    } catch (err: unknown) {
      const isAbort = (err as { name?: string })?.name === 'AbortError';
      if (isAbort) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, content: m.content || 'Response generation stopped.' }
              : m
          )
        );
      } else {
        // Restore unsent message on failure & render retry button cleanly
        if (clearDraft && !draft) {
          setDraft(trimmed);
        }
        const safeMsg = getHumanReadableErrorMessage(
          err,
          'AgriMarket Assistant is temporarily unavailable. Core marketplace features remain active.'
        );
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: safeMsg,
                  isError: true,
                  retryPrompt: trimmed,
                }
              : m
          )
        );
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  if (isHiddenRoute) return null;

  const placeholderText =
    language === 'am'
      ? 'ስለ AgriMarket ይጠይቁ...'
      : language === 'om'
      ? 'Waa’ee AgriMarket gaafadhu...'
      : 'Ask about orders, prices, policies...';

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open AgriMarket AI Assistant"
          className="fixed bottom-24 right-4 lg:bottom-6 lg:right-6 z-40 inline-flex items-center gap-2 rounded-full bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white px-4 py-3 shadow-xl border border-emerald-400/30 transition-all hover:scale-[1.02] active:scale-95 cursor-pointer"
        >
          <Bot className="w-5 h-5 text-white/90" />
          <span className="text-xs font-extrabold tracking-tight hidden sm:inline">Ask AI</span>
        </button>
      )}

      {isOpen && (
        <section
          role="dialog"
          aria-label="AgriMarket AI Assistant"
          className="fixed inset-x-3 bottom-20 top-16 sm:inset-auto sm:bottom-6 sm:right-6 sm:w-[410px] sm:h-[580px] sm:max-h-[calc(100vh-3rem)] z-50 flex flex-col rounded-2xl border border-slate-200 dark:border-[#1E4130] bg-white dark:bg-[#0D2118] shadow-2xl overflow-hidden"
        >
          <ChatHeader
            roleLabel={formatRoleSubtitle(user?.role)}
            aiAvailable={aiAvailable}
            language={language}
            showHistory={showHistory}
            canUseHistory={isAuthenticated}
            onChangeLanguage={handleLanguageChange}
            onToggleHistory={() => setShowHistory((v) => !v)}
            onNewConversation={handleNewConversation}
            onClose={() => setIsOpen(false)}
          />

          <ChatWindow
            isAuthenticated={isAuthenticated}
            showHistory={showHistory}
            conversations={conversations}
            activeConversationId={activeConversationId}
            messages={messages}
            suggestions={suggestions}
            isLoadingMessages={isLoadingMessages}
            isStreaming={isStreaming}
            onSelectConversation={handleSelectConversation}
            onRenameConversation={handleRenameConversation}
            onDeleteConversation={handleDeleteConversation}
            onSelectSuggestion={(q) => submitPrompt(q, false)}
            onRetry={(prompt) => submitPrompt(prompt, false)}
          />

          <ChatInput
            value={draft}
            isStreaming={isStreaming}
            placeholder={placeholderText}
            onChange={setDraft}
            onSend={() => submitPrompt(draft, true)}
            onStop={() => abortRef.current?.abort()}
          />
        </section>
      )}
    </>
  );
}
