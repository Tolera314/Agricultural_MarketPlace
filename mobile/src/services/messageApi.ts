import {
  ChatMessage,
  Conversation,
  ConversationDetailResponse,
  Envelope,
} from '../types';
import { apiFetch } from './api';

export interface MessagePageOptions {
  before?: string;
  after?: string;
  limit?: number;
}

export const messageApi = {
  conversations: () =>
    apiFetch<Envelope<Conversation[] | { conversations?: Conversation[] }>>(
      '/api/messages/conversations'
    ),

  startConversation: (farmerId: string, initialMessage?: string) =>
    apiFetch<Envelope<Conversation & { conversationId?: string }>>('/api/messages/conversations', {
      method: 'POST',
      body: JSON.stringify({ farmerId, initialMessage }),
    }),

  messages: (conversationId: string, options: MessagePageOptions = {}) => {
    const q = new URLSearchParams();
    if (options.limit != null) q.set('limit', String(options.limit));
    if (options.before) q.set('before', options.before);
    if (options.after) q.set('after', options.after);
    const qs = q.toString();
    return apiFetch<Envelope<ConversationDetailResponse | ChatMessage[]>>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}${qs ? `?${qs}` : ''}`
    );
  },

  sendMessage: (conversationId: string, content: string, clientMessageId?: string) =>
    apiFetch<Envelope<ChatMessage>>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          content,
          ...(clientMessageId ? { clientMessageId } : {}),
        }),
      }
    ),

  markRead: (conversationId: string) =>
    apiFetch<Envelope<{ readCount?: number }>>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}/read`,
      { method: 'PATCH' }
    ),
};
