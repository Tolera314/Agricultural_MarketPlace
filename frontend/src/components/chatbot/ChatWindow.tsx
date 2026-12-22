'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Pencil, Trash2, Check, X, MessageSquare, LogIn } from 'lucide-react';
import type { ChatConversationSummary, ChatMessageItem } from '@/lib/chatbotApi';
import type { SupportedLanguage } from '@/lib/i18n';
import { t as translate } from '@/lib/i18n';
import { ChatMessage } from './ChatMessage';
import { SuggestedQuestions } from './SuggestedQuestions';
import { TypingIndicator } from './TypingIndicator';

export function ChatWindow({
  isAuthenticated,
  language,
  showHistory,
  conversations,
  activeConversationId,
  messages,
  suggestions,
  isLoadingMessages,
  isStreaming,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onSelectSuggestion,
  onRetry,
}: {
  isAuthenticated: boolean;
  language: SupportedLanguage;
  showHistory: boolean;
  conversations: ChatConversationSummary[];
  activeConversationId: string | null;
  messages: ChatMessageItem[];
  suggestions: string[];
  isLoadingMessages: boolean;
  isStreaming: boolean;
  onSelectConversation: (conversationId: string) => void;
  onRenameConversation: (conversationId: string, title: string) => Promise<void>;
  onDeleteConversation: (conversationId: string) => Promise<void>;
  onSelectSuggestion: (question: string) => void;
  onRetry: (prompt: string) => void;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming, showHistory]);

  if (showHistory) {
    return (
      <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-[#F7FAF8] dark:bg-[#07150F]">
        <div className="flex items-center justify-between px-1 pb-1">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-emerald-300/70">
            {translate(language, 'chatbot.savedConversations')}
          </h3>
          <span className="text-[10px] font-semibold text-slate-400">
            {translate(language, 'chatbot.totalCount', { count: String(conversations.length) })}
          </span>
        </div>

        {conversations.length === 0 ? (
          <div className="text-center py-10 px-4 text-xs text-slate-500 dark:text-emerald-200/70">
            <MessageSquare className="w-7 h-7 mx-auto mb-2 text-emerald-600/60" />
            <p className="font-semibold">{translate(language, 'chatbot.noConversations')}</p>
            <p className="text-[11px] mt-1">{translate(language, 'chatbot.noConversationsHint')}</p>
          </div>
        ) : (
          conversations.map((conv) => {
            const isEditing = editingId === conv.id;
            const isActive = conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                className={`rounded-xl border p-2.5 transition-colors ${
                  isActive
                    ? 'bg-emerald-50 dark:bg-[#112A1F] border-emerald-300 dark:border-emerald-700'
                    : 'bg-white dark:bg-[#0D2118] border-slate-200 dark:border-[#1E4130]'
                }`}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={100}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="flex-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-[#081711] px-2 py-1 text-xs focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (editTitle.trim()) {
                          await onRenameConversation(conv.id, editTitle.trim());
                        }
                        setEditingId(null);
                      }}
                      aria-label={translate(language, 'chatbot.saveTitle')}
                      className="p-1 rounded-md bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label={translate(language, 'chatbot.cancelRename')}
                      className="p-1 rounded-md bg-slate-200 dark:bg-slate-800 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectConversation(conv.id)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <p className="text-xs font-bold text-slate-900 dark:text-emerald-50 truncate">
                        {conv.title}
                      </p>
                      {conv.lastMessagePreview && (
                        <p className="text-[11px] text-slate-500 dark:text-emerald-200/70 truncate mt-0.5">
                          {conv.lastMessagePreview}
                        </p>
                      )}
                      <p className="text-[10px] text-slate-400 mt-1">
                        {translate(language, 'chatbot.messagesCount', { count: String(conv.messageCount) })} · {conv.language.toUpperCase()}
                      </p>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={translate(language, 'chatbot.rename')}
                        onClick={() => {
                          setEditingId(conv.id);
                          setEditTitle(conv.title);
                        }}
                        className="p-1 rounded-md text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={translate(language, 'chatbot.delete')}
                        onClick={() => onDeleteConversation(conv.id)}
                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F7FAF8] dark:bg-[#07150F]">
      {isLoadingMessages ? (
        <div className="py-12 text-center text-xs text-slate-500 dark:text-emerald-200/70">
          {translate(language, 'chatbot.loadingConversation')}
        </div>
      ) : (
        <>
          {messages.map((msg) => (
            <ChatMessage key={msg.id} message={msg} language={language} onRetry={onRetry} />
          ))}

          {messages.length <= 1 && (
            <div className="pt-1">
              <SuggestedQuestions
                suggestions={suggestions}
                disabled={isStreaming}
                language={language}
                onSelect={onSelectSuggestion}
              />
              {!isAuthenticated && (
                <div className="mt-3 rounded-xl border border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/70 dark:bg-[#0F241A] p-2.5 flex items-center justify-between gap-2">
                  <p className="text-[11px] text-emerald-900 dark:text-emerald-200">
                    {translate(language, 'chatbot.signInPrompt')}
                  </p>
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-[11px] font-bold shrink-0"
                  >
                    <LogIn className="w-3 h-3" />
                    <span>{translate(language, 'chatbot.signIn')}</span>
                  </Link>
                </div>
              )}
            </div>
          )}

          {isStreaming && messages[messages.length - 1]?.role !== 'ASSISTANT' && <TypingIndicator language={language} />}
          {isStreaming &&
            messages[messages.length - 1]?.role === 'ASSISTANT' &&
            !messages[messages.length - 1]?.content && <TypingIndicator language={language} label={translate(language, 'chatbot.streaming')} />}

          <div ref={bottomRef} />
        </>
      )}
    </div>
  );
}
