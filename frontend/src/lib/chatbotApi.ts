'use client';

import { getApiBaseUrl } from './apiConfig';
import { authFetch } from './auth';
import { ApiClientError, getHumanReadableErrorMessage, safeParseApiResponse } from './errorHandler';
import type { SupportedLanguage } from './i18n';

export interface ChatSourceReference {
  title: string;
  sectionHeading: string | null;
  sourceReference: string;
  language: string;
  version: string;
  score: number;
}

export interface ChatMessageItem {
  id: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL';
  content: string;
  language: string;
  sourceReferences?: ChatSourceReference[] | null;
  toolsUsed?: string[];
  metadata?: { retrievedAt?: string } | null;
  createdAt: string;
  isError?: boolean;
  retryPrompt?: string;
}

export interface ChatConversationSummary {
  id: string;
  title: string;
  language: string;
  lastMessageAt: string;
  createdAt: string;
  messageCount: number;
  lastMessagePreview: string | null;
}

export interface ChatbotStatus {
  aiConfigured: boolean;
  model: string;
  embeddingProvider: string;
  knowledgeDocumentsIndexed: number;
  marketplaceOperational: boolean;
  role: string;
  supportedLanguages: string[];
}

export interface ChatStreamMeta {
  conversationId: string | null;
  language: SupportedLanguage;
  intent: string;
  role: string;
  toolsUsed: string[];
  sourceReferences: ChatSourceReference[];
  retrievedAt?: string;
}

export interface ChatTurnResult {
  conversationId: string | null;
  messageId: string | null;
  reply: string;
  language: SupportedLanguage;
  intent: string;
  role: string;
  toolsUsed: string[];
  sourceReferences: ChatSourceReference[];
  retrievedAt?: string;
  model: string;
  createdAt: string;
}

async function performChatFetch(
  path: string,
  options: RequestInit,
  isAuthenticated: boolean
): Promise<Response> {
  if (isAuthenticated) {
    return authFetch(path, options);
  }
  return fetch(`${getApiBaseUrl()}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    credentials: 'include',
  });
}

async function requestChatJson<T>(
  path: string,
  options: RequestInit,
  isAuthenticated: boolean
): Promise<T> {
  let res: Response;
  try {
    res = await performChatFetch(path, options, isAuthenticated);
  } catch (err) {
    throw new ApiClientError({
      code: 'NETWORK_ERROR',
      message: getHumanReadableErrorMessage(err),
      status: 0,
    });
  }

  const parsed = await safeParseApiResponse<T>(res);
  if (!parsed.ok) {
    throw new ApiClientError(
      parsed.error || {
        message: getHumanReadableErrorMessage(res.status),
        status: res.status,
      }
    );
  }

  return parsed.data as T;
}

export const chatbotApi = {
  getStatus(isAuthenticated: boolean): Promise<ChatbotStatus> {
    return requestChatJson<ChatbotStatus>('/api/chatbot/status', { method: 'GET' }, isAuthenticated);
  },

  getSuggestions(
    language: SupportedLanguage | undefined,
    isAuthenticated: boolean
  ): Promise<{ role: string; language: SupportedLanguage; suggestions: string[] }> {
    const qs = language ? `?language=${encodeURIComponent(language)}` : '';
    return requestChatJson(`/api/chatbot/suggestions${qs}`, { method: 'GET' }, isAuthenticated);
  },

  sendMessage(
    payload: { message: string; conversationId?: string | null; language?: SupportedLanguage },
    isAuthenticated: boolean
  ): Promise<ChatTurnResult> {
    return requestChatJson<ChatTurnResult>(
      '/api/chatbot/message',
      { method: 'POST', body: JSON.stringify(payload) },
      isAuthenticated
    );
  },

  async streamMessage(
    payload: { message: string; conversationId?: string | null; language?: SupportedLanguage },
    callbacks: {
      onMeta?: (meta: ChatStreamMeta) => void;
      onToken?: (token: string) => void;
      onDone?: (result: ChatTurnResult) => void;
    },
    isAuthenticated: boolean,
    signal?: AbortSignal
  ): Promise<ChatTurnResult> {
    const res = await performChatFetch(
      '/api/chatbot/stream',
      {
        method: 'POST',
        body: JSON.stringify(payload),
        signal,
      },
      isAuthenticated
    );

    if (!res.ok) {
      const parsed = await safeParseApiResponse<never>(res);
      throw new ApiClientError(
        parsed.error || {
          message: getHumanReadableErrorMessage(res.status),
          status: res.status,
        }
      );
    }

    if (!res.body) {
      return this.sendMessage(payload, isAuthenticated);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResult: ChatTurnResult | null = null;

    const processEventBlock = (block: string) => {
      const lines = block.split('\n');
      let eventType = 'message';
      const dataLines: string[] = [];

      for (const rawLine of lines) {
        const line = rawLine.trimEnd();
        if (line.startsWith('event:')) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) return;
      const jsonStr = dataLines.join('\n');
      let parsed: unknown;
      try {
        parsed = JSON.parse(jsonStr);
      } catch {
        return;
      }

      if (eventType === 'meta') {
        callbacks.onMeta?.(parsed as ChatStreamMeta);
      } else if (eventType === 'token') {
        const tok = (parsed as { token?: string })?.token;
        if (typeof tok === 'string') callbacks.onToken?.(tok);
      } else if (eventType === 'done') {
        finalResult = parsed as ChatTurnResult;
        callbacks.onDone?.(finalResult);
      } else if (eventType === 'error') {
        const errPayload = parsed as { code?: string; message?: string };
        throw new ApiClientError({
          code: errPayload.code || 'AI_STREAM_ERROR',
          message:
            errPayload.message ||
            'The AI assistant ran into a temporary issue. Please try again shortly.',
          status: 503,
        });
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let separatorIdx = buffer.indexOf('\n\n');
      while (separatorIdx !== -1) {
        const block = buffer.slice(0, separatorIdx).trim();
        buffer = buffer.slice(separatorIdx + 2);
        if (block) processEventBlock(block);
        separatorIdx = buffer.indexOf('\n\n');
      }
    }

    if (buffer.trim()) {
      processEventBlock(buffer.trim());
    }

    if (!finalResult) {
      throw new ApiClientError({
        code: 'STREAM_INTERRUPTED',
        message: 'Response stream ended unexpectedly. You can retry cleanly.',
        status: 503,
      });
    }

    return finalResult;
  },

  listConversations(page = 1, limit = 20): Promise<{
    conversations: ChatConversationSummary[];
    total: number;
  }> {
    return requestChatJson(`/api/chatbot/conversations?page=${page}&limit=${limit}`, { method: 'GET' }, true);
  },

  createConversation(title?: string, language?: SupportedLanguage): Promise<{
    conversation: ChatConversationSummary;
  }> {
    return requestChatJson(
      '/api/chatbot/conversations',
      { method: 'POST', body: JSON.stringify({ title, language }) },
      true
    );
  },

  getConversationMessages(conversationId: string): Promise<{
    conversation: ChatConversationSummary;
    messages: ChatMessageItem[];
  }> {
    return requestChatJson(`/api/chatbot/conversations/${conversationId}`, { method: 'GET' }, true);
  },

  renameConversation(conversationId: string, title: string): Promise<{
    conversation: ChatConversationSummary;
  }> {
    return requestChatJson(
      `/api/chatbot/conversations/${conversationId}`,
      { method: 'PATCH', body: JSON.stringify({ title }) },
      true
    );
  },

  deleteConversation(conversationId: string): Promise<{ deleted: boolean; conversationId: string }> {
    return requestChatJson(`/api/chatbot/conversations/${conversationId}`, { method: 'DELETE' }, true);
  },
};
