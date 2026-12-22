import { Envelope } from '../types';
import { apiFetch } from './api';
import type { SupportedLanguage } from '../lib/i18n';
import { unwrapResponse } from '../utils/format';

export interface MobileChatSourceRef {
  title: string;
  sectionHeading: string | null;
  sourceReference: string;
  language: string;
  version: string;
  score: number;
}

export interface MobileChatMessageItem {
  id: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL';
  content: string;
  language: string;
  sourceReferences?: MobileChatSourceRef[] | null;
  toolsUsed?: string[];
  metadata?: { retrievedAt?: string } | null;
  createdAt: string;
  isError?: boolean;
  retryPrompt?: string;
}

export interface MobileChatConversation {
  id: string;
  title: string;
  language: string;
  lastMessageAt: string;
  messageCount: number;
  lastMessagePreview: string | null;
}

export interface MobileChatTurnResult {
  conversationId: string | null;
  messageId: string | null;
  reply: string;
  language: SupportedLanguage;
  intent: string;
  role: string;
  toolsUsed: string[];
  sourceReferences: MobileChatSourceRef[];
  retrievedAt?: string;
  model: string;
  createdAt: string;
}

export const chatbotApi = {
  async status(isAuthenticated: boolean) {
    const res = await apiFetch<
      Envelope<{
        aiConfigured: boolean;
        knowledgeDocumentsIndexed: number;
        marketplaceOperational: boolean;
      }>
    >('/api/chatbot/status', { method: 'GET' }, { auth: isAuthenticated });
    return unwrapResponse<{
      aiConfigured: boolean;
      knowledgeDocumentsIndexed: number;
      marketplaceOperational: boolean;
    }>(res);
  },

  async suggestions(language: SupportedLanguage | undefined, isAuthenticated: boolean) {
    const qs = language ? `?language=${encodeURIComponent(language)}` : '';
    const res = await apiFetch<
      Envelope<{ role: string; language: SupportedLanguage; suggestions: string[] }>
    >(`/api/chatbot/suggestions${qs}`, { method: 'GET' }, { auth: isAuthenticated });
    return unwrapResponse<{ role: string; language: SupportedLanguage; suggestions: string[] }>(res);
  },

  async sendMessage(
    payload: { message: string; conversationId?: string | null; language?: SupportedLanguage },
    isAuthenticated: boolean
  ) {
    const res = await apiFetch<Envelope<MobileChatTurnResult>>(
      '/api/chatbot/message',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      { auth: isAuthenticated }
    );
    return unwrapResponse<MobileChatTurnResult>(res);
  },

  async listConversations() {
    const res = await apiFetch<Envelope<{ conversations: MobileChatConversation[]; total: number }>>(
      '/api/chatbot/conversations',
      { method: 'GET' }
    );
    return unwrapResponse<{ conversations: MobileChatConversation[]; total: number }>(res);
  },

  async getConversationMessages(conversationId: string) {
    const res = await apiFetch<
      Envelope<{
        conversation: MobileChatConversation;
        messages: MobileChatMessageItem[];
      }>
    >(`/api/chatbot/conversations/${conversationId}`, { method: 'GET' });
    return unwrapResponse<{
      conversation: MobileChatConversation;
      messages: MobileChatMessageItem[];
    }>(res);
  },

  async deleteConversation(conversationId: string) {
    const res = await apiFetch<Envelope<{ deleted: boolean }>>(
      `/api/chatbot/conversations/${conversationId}`,
      { method: 'DELETE' }
    );
    return unwrapResponse<{ deleted: boolean }>(res);
  },
};
