import { apiFetch } from './api';

export const messageApi = {
  conversations: () => apiFetch('/api/messages/conversations'),
  startConversation: (farmerId: string, initialMessage?: string) =>
    apiFetch('/api/messages/conversations', {
      method: 'POST',
      body: JSON.stringify({ farmerId, initialMessage }),
    }),
  messages: (conversationId: string) =>
    apiFetch(`/api/messages/conversations/${conversationId}`),
  sendMessage: (conversationId: string, content: string) =>
    apiFetch(`/api/messages/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  markRead: (conversationId: string) =>
    apiFetch(`/api/messages/conversations/${conversationId}/read`, { method: 'PATCH' }),
};
