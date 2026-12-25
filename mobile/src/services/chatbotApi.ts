import { Envelope } from '../types';
import { apiFetch, API_BASE_URL, getAccessToken } from './api';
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

export interface MobileChatStreamMeta {
  conversationId: string | null;
  language: SupportedLanguage;
  intent: string;
  role: string;
  toolsUsed: string[];
  sourceReferences: MobileChatSourceRef[];
  retrievedAt?: string;
}

// ─── SSE helpers ─────────────────────────────────────────────────────────────

/**
 * Parse one SSE block (delimited by \n\n) into { eventType, json }.
 * Returns null when the block carries no data line.
 */
function parseSseBlock(block: string): { eventType: string; json: unknown } | null {
  const lines = block.split('\n');
  let eventType = 'message';
  const dataLines: string[] = [];

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.startsWith('event:')) {
      eventType = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trim());
    }
  }

  if (dataLines.length === 0) return null;
  try {
    return { eventType, json: JSON.parse(dataLines.join('\n')) };
  } catch {
    return null;
  }
}

// ─── Main API object ──────────────────────────────────────────────────────────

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
      { method: 'POST', body: JSON.stringify(payload) },
      { auth: isAuthenticated }
    );
    return unwrapResponse<MobileChatTurnResult>(res);
  },

  /**
   * SSE streaming send.  Calls POST /api/chatbot/stream and processes the
   * event stream in real time, invoking callbacks for each event type.
   * Falls back to sendMessage when the response body is unavailable.
   *
   * Compatible with Expo / Hermes (fetch + ReadableStream).
   */
  async streamMessage(
    payload: { message: string; conversationId?: string | null; language?: SupportedLanguage },
    callbacks: {
      onMeta?: (meta: MobileChatStreamMeta) => void;
      onToken?: (token: string) => void;
      onDone?: (result: MobileChatTurnResult) => void;
      onError?: (message: string) => void;
    },
    isAuthenticated: boolean,
    signal?: AbortSignal
  ): Promise<MobileChatTurnResult> {
    // Build headers with optional auth token
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    };
    const token = getAccessToken();
    if (isAuthenticated && token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}/api/chatbot/stream`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal,
        credentials: 'include',
      });
    } catch (err: unknown) {
      if ((err as Error)?.name === 'AbortError') throw err;
      // Network failure — degrade to blocking sendMessage
      return this.sendMessage(payload, isAuthenticated) as Promise<MobileChatTurnResult>;
    }

    // Non-2xx or no body — degrade to blocking sendMessage
    if (!res.ok || !res.body) {
      return this.sendMessage(payload, isAuthenticated) as Promise<MobileChatTurnResult>;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResult: MobileChatTurnResult | null = null;

    const flush = (block: string) => {
      const parsed = parseSseBlock(block);
      if (!parsed) return;
      const { eventType, json } = parsed;

      if (eventType === 'meta') {
        callbacks.onMeta?.(json as MobileChatStreamMeta);
      } else if (eventType === 'token') {
        const tok = (json as { token?: string })?.token;
        if (typeof tok === 'string') callbacks.onToken?.(tok);
      } else if (eventType === 'done') {
        finalResult = json as MobileChatTurnResult;
        callbacks.onDone?.(finalResult);
      } else if (eventType === 'error') {
        const errPayload = json as { message?: string };
        const msg =
          errPayload.message ||
          'The AI assistant ran into a temporary issue. Please try again shortly.';
        callbacks.onError?.(msg);
        throw new Error(msg);
      }
    };

    // Read the stream chunk-by-chunk
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sep = buffer.indexOf('\n\n');
      while (sep !== -1) {
        const block = buffer.slice(0, sep).trim();
        buffer = buffer.slice(sep + 2);
        if (block) flush(block);
        sep = buffer.indexOf('\n\n');
      }
    }

    // Flush any remaining partial block
    if (buffer.trim()) flush(buffer.trim());

    if (!finalResult) {
      // Stream ended without a done event — fall back to sendMessage to get a clean result
      return this.sendMessage(payload, isAuthenticated) as Promise<MobileChatTurnResult>;
    }

    return finalResult;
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

  async renameConversation(conversationId: string, title: string) {
    const res = await apiFetch<Envelope<{ conversation: MobileChatConversation }>>(
      `/api/chatbot/conversations/${conversationId}`,
      { method: 'PATCH', body: JSON.stringify({ title }) }
    );
    return unwrapResponse<{ conversation: MobileChatConversation }>(res);
  },

  async deleteConversation(conversationId: string) {
    const res = await apiFetch<Envelope<{ deleted: boolean }>>(
      `/api/chatbot/conversations/${conversationId}`,
      { method: 'DELETE' }
    );
    return unwrapResponse<{ deleted: boolean }>(res);
  },
};
