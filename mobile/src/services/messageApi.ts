import {
  ChatMessage,
  Conversation,
  ConversationDetailResponse,
  Envelope,
} from '../types';
import { apiFetch } from './api';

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

  messages: (conversationId: string) =>
    apiFetch<Envelope<ConversationDetailResponse | ChatMessage[]>>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}`
    ),

  sendMessage: (conversationId: string, content: string) =>
    apiFetch<Envelope<ChatMessage>>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ content }),
      }
    ),

  markRead: (conversationId: string) =>
    apiFetch<Envelope<{ readCount?: number }>>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}/read`,
      { method: 'PATCH' }
    ),
};
