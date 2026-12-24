import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
export interface SocketAuthContext {
    userId: string;
    role: string;
    fullName: string;
}
export declare function getSocketScalingMode(): 'redis' | 'single_node';
export declare function authorizeTrackingTarget(targetId: string, userId: string, role: string): Promise<{
    allowed: boolean;
    code?: string;
    message?: string;
    kind?: 'DELIVERY_JOB' | 'SHIPMENT';
    deliveryJobId?: string;
    shipmentId?: string;
    orderId?: string;
    workerId?: string | null;
    status?: string;
    trackingActive?: boolean;
    roomNames: string[];
}>;
export declare function authorizeChatParticipant(conversationId: string, userId: string): Promise<{
    allowed: boolean;
    code?: string;
    message?: string;
}>;
export declare function initSocketServer(httpServer: HttpServer): Promise<SocketIOServer>;
export declare function getSocketServer(): SocketIOServer | null;
export declare function emitDeliveryLocationUpdate(params: {
    workerId: string;
    workerName?: string;
    latitude: number;
    longitude: number;
    accuracy: number | null;
    heading: number | null;
    speed: number | null;
    recordedAt: Date | string;
    deliveryJobIds?: string[];
    shipmentIds?: string[];
}): void;
export declare function emitDeliveryLifecycleEvent(params: {
    deliveryJobId?: string;
    shipmentId?: string;
    orderId?: string;
    status: string;
    workerId?: string | null;
    trackingActive: boolean;
    reason?: string;
}): Promise<void>;
export declare function emitChatMessage(params: {
    conversationId: string;
    recipientId: string;
    message: Record<string, any>;
}): void;
export declare function emitChatStatus(params: {
    conversationId: string;
    status: 'sent' | 'delivered' | 'read';
    messageId?: string;
    actorId?: string;
    readCount?: number;
}): void;
export declare function emitUserNotification(params: {
    userId: string;
    notification: {
        id: string;
        title: string;
        message: string;
        type: string;
        metadata?: Record<string, any> | null;
        createdAt?: Date | string;
    };
}): void;
export declare function getSocketHealthStatus(): {
    initialized: boolean;
    adapterMode: string;
    connectedClients: number;
};
export declare function shutdownSocketServer(): Promise<void>;
//# sourceMappingURL=socket.d.ts.map