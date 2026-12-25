/**
 * Shared Socket.IO Real-Time Event Contracts
 * Synchronized across backend (`backend/src/socket.ts`), web (`frontend/src`), and mobile (`mobile/src`).
 */

export interface SocketAckResponse {
  ok: boolean;
  room?: string;
  rooms?: string[];
  error?: string;
}

export interface ChatJoinPayload {
  conversationId: string;
}

export interface ChatLeavePayload {
  conversationId: string;
}

export interface ChatReadPayload {
  conversationId: string;
}

export interface ChatDeliveredPayload {
  conversationId: string;
  messageId?: string;
}

export interface ChatMessageBroadcast {
  conversationId: string;
  message: {
    id: string;
    conversationId: string;
    senderId: string;
    content: string;
    isRead: boolean;
    createdAt: string;
    clientMessageId?: string;
    sender?: {
      id: string;
      fullName: string;
      role: string;
    };
  };
}

export interface ChatStatusBroadcast {
  conversationId: string;
  status: 'sent' | 'delivered' | 'read';
  messageId?: string;
  actorId?: string;
  readCount?: number;
  occurredAt: string;
}

export interface UserNotificationBroadcast {
  id: string;
  title: string;
  message: string;
  type: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface TrackingJoinPayload {
  deliveryId?: string;
  orderId?: string;
  shipmentId?: string;
}

export interface WorkerLocationPushPayload {
  latitude: number;
  longitude: number;
  accuracy?: number;
  speed?: number;
  heading?: number;
  batteryLevel?: number;
  capturedAt?: string;
  consentGranted?: boolean;
}

export interface ClientToServerEvents {
  'chat:join': (payload: ChatJoinPayload, ack?: (res: SocketAckResponse) => void) => void;
  'chat:leave': (payload: ChatLeavePayload) => void;
  'chat:read': (payload: ChatReadPayload, ack?: (res: SocketAckResponse) => void) => void;
  'chat:delivered': (payload: ChatDeliveredPayload) => void;
  'tracking:join': (payload: TrackingJoinPayload, ack?: (res: SocketAckResponse) => void) => void;
  'tracking:leave': (payload: TrackingJoinPayload) => void;
  'worker:location': (payload: WorkerLocationPushPayload, ack?: (res: SocketAckResponse) => void) => void;
  'admin:fleet:join': (ack?: (res: SocketAckResponse) => void) => void;
  'admin:fleet:leave': () => void;
}

export interface ServerToClientEvents {
  'chat:message': (payload: ChatMessageBroadcast) => void;
  'chat:conversation:updated': (payload: ChatMessageBroadcast) => void;
  'chat:status': (payload: ChatStatusBroadcast) => void;
  'notification:new': (payload: UserNotificationBroadcast) => void;
  'tracking:snapshot': (payload: Record<string, unknown>) => void;
  'tracking:location': (payload: Record<string, unknown>) => void;
  'tracking:status': (payload: Record<string, unknown>) => void;
  'tracking:stopped': (payload: Record<string, unknown>) => void;
}
