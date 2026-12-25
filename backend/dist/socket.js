import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import prisma from './config/prisma.js';
import { getCleanEnv } from './config/env.js';
import { getJwtSecret } from './middleware/requireAuth.js';
import { ACTIVE_DELIVERY_JOB_STATUSES, ACTIVE_SHIPMENT_STATUSES, computeFreshness, locationService, } from './services/location.service.js';
import { MessageService } from './services/message.service.js';
const JOB_ROOM = (jobId) => `delivery:job:${jobId}`;
const SHIPMENT_ROOM = (shipmentId) => `delivery:shipment:${shipmentId}`;
const ORDER_ROOM = (orderId) => `order:${orderId}`;
const CHAT_ROOM = (conversationId) => `chat:${conversationId}`;
const WORKER_ROOM = (userId) => `worker:${userId}`;
const ADMIN_FLEET_ROOM = 'admin:fleet';
let ioInstance = null;
let redisPubClient = null;
let redisSubClient = null;
let socketScalingMode = 'single_node';
export function getSocketScalingMode() {
    return socketScalingMode;
}
function isOriginAllowedForSocket(origin) {
    if (!origin)
        return true;
    const normalizedOrigin = origin.replace(/\/+$/, '');
    const configuredFrontend = getCleanEnv(process.env.FRONTEND_URL).replace(/\/+$/, '');
    const extraAllowedOrigins = getCleanEnv(process.env.ALLOWED_ORIGINS)
        .split(',')
        .map((o) => getCleanEnv(o).replace(/\/+$/, ''))
        .filter(Boolean);
    const isDevOrTest = process.env.NODE_ENV !== 'production';
    if (configuredFrontend && normalizedOrigin === configuredFrontend)
        return true;
    if (extraAllowedOrigins.includes(normalizedOrigin))
        return true;
    if (isDevOrTest &&
        (normalizedOrigin.startsWith('http://localhost') ||
            normalizedOrigin.startsWith('http://127.0.0.1'))) {
        return true;
    }
    const explicitHosts = new Set();
    if (configuredFrontend && configuredFrontend.startsWith('https://')) {
        try {
            explicitHosts.add(new URL(configuredFrontend).hostname);
        }
        catch {
            // ignore parsing error
        }
    }
    for (const rawOrigin of [process.env.FRONTEND_URLS, process.env.CORS_ALLOWED_ORIGINS].filter(Boolean).join(',').split(',')) {
        const cleaned = rawOrigin.trim();
        if (!cleaned)
            continue;
        try {
            explicitHosts.add(new URL(cleaned).hostname);
        }
        catch {
            // ignore invalid URL
        }
    }
    if (explicitHosts.size > 0) {
        try {
            const incomingHost = new URL(normalizedOrigin).hostname;
            if (explicitHosts.has(incomingHost)) {
                return true;
            }
        }
        catch {
            return false;
        }
    }
    return false;
}
function parseCookiesFromHeader(cookieHeader) {
    const result = {};
    if (!cookieHeader)
        return result;
    for (const part of cookieHeader.split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1)
            continue;
        const key = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        if (key) {
            try {
                result[key] = decodeURIComponent(val);
            }
            catch {
                result[key] = val;
            }
        }
    }
    return result;
}
function extractTokenFromSocket(socket) {
    const authToken = socket.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
        return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const authHeader = socket.handshake.headers?.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        return authHeader.slice(7).trim();
    }
    // Query-string tokens are intentionally rejected: they leak into access logs,
    // proxies, and browser history. Clients must use handshake auth or headers.
    const cookies = parseCookiesFromHeader(socket.handshake.headers?.cookie);
    return cookies.accessToken || cookies.token || null;
}
export async function authorizeTrackingTarget(targetId, userId, role) {
    // Accept deliveryJobId, shipmentId, or orderId cleanly
    let job = await prisma.deliveryJob.findUnique({
        where: { id: targetId },
        include: {
            order: {
                include: {
                    items: { select: { listing: { select: { farmerId: true } } } },
                },
            },
        },
    });
    if (!job) {
        job = await prisma.deliveryJob.findUnique({
            where: { orderId: targetId },
            include: {
                order: {
                    include: {
                        items: { select: { listing: { select: { farmerId: true } } } },
                    },
                },
            },
        });
    }
    if (job) {
        const isAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
        const isAssignedWorker = job.assignedWorker === userId;
        const isBuyer = job.order.buyerId === userId;
        const isFarmer = job.order.items.some((item) => item.listing.farmerId === userId);
        if (!isAdmin && !isAssignedWorker && !isBuyer && !isFarmer) {
            return {
                allowed: false,
                code: 'TRACKING_FORBIDDEN',
                message: 'You are not authorized to view live tracking for this delivery.',
                roomNames: [],
            };
        }
        const trackingActive = ACTIVE_DELIVERY_JOB_STATUSES.includes(job.status);
        return {
            allowed: true,
            kind: 'DELIVERY_JOB',
            deliveryJobId: job.id,
            orderId: job.orderId,
            workerId: job.assignedWorker,
            status: job.status,
            trackingActive,
            roomNames: [JOB_ROOM(job.id), ORDER_ROOM(job.orderId)],
        };
    }
    let shipment = await prisma.shipment.findUnique({
        where: { id: targetId },
        include: {
            shipmentOrders: {
                include: {
                    order: {
                        include: {
                            items: { select: { listing: { select: { farmerId: true } } } },
                        },
                    },
                },
            },
        },
    });
    if (!shipment) {
        const linked = await prisma.shipmentOrder.findFirst({
            where: { orderId: targetId },
            select: { shipmentId: true },
        });
        if (linked) {
            shipment = await prisma.shipment.findUnique({
                where: { id: linked.shipmentId },
                include: {
                    shipmentOrders: {
                        include: {
                            order: {
                                include: {
                                    items: { select: { listing: { select: { farmerId: true } } } },
                                },
                            },
                        },
                    },
                },
            });
        }
    }
    if (!shipment) {
        return {
            allowed: false,
            code: 'DELIVERY_NOT_FOUND',
            message: 'Delivery or order tracking session not found.',
            roomNames: [],
        };
    }
    const isAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
    const isAssignedWorker = shipment.assignedWorkerId === userId;
    const isParticipant = shipment.shipmentOrders.some((so) => so.order.buyerId === userId ||
        so.order.items.some((item) => item.listing.farmerId === userId));
    if (!isAdmin && !isAssignedWorker && !isParticipant) {
        return {
            allowed: false,
            code: 'TRACKING_FORBIDDEN',
            message: 'You are not authorized to view tracking for this shipment.',
            roomNames: [],
        };
    }
    const trackingActive = ACTIVE_SHIPMENT_STATUSES.includes(shipment.status);
    const rooms = [
        SHIPMENT_ROOM(shipment.id),
        ...shipment.shipmentOrders.map((so) => ORDER_ROOM(so.orderId)),
    ];
    return {
        allowed: true,
        kind: 'SHIPMENT',
        shipmentId: shipment.id,
        workerId: shipment.assignedWorkerId,
        status: shipment.status,
        trackingActive,
        roomNames: Array.from(new Set(rooms)),
    };
}
export async function authorizeChatParticipant(conversationId, userId) {
    const conv = await prisma.conversation.findUnique({
        where: { id: conversationId },
        select: { id: true, buyerId: true, farmerId: true },
    });
    if (!conv) {
        return { allowed: false, code: 'NOT_FOUND', message: 'Conversation not found.' };
    }
    const isParticipant = conv.buyerId === userId || conv.farmerId === userId;
    if (!isParticipant) {
        return {
            allowed: false,
            code: 'FORBIDDEN',
            message: 'You are not an authorized participant in this conversation.',
        };
    }
    return { allowed: true };
}
export async function initSocketServer(httpServer) {
    if (ioInstance)
        return ioInstance;
    const io = new SocketIOServer(httpServer, {
        cors: {
            origin: (origin, callback) => {
                if (isOriginAllowedForSocket(origin)) {
                    callback(null, true);
                }
                else {
                    callback(new Error('Origin not allowed by Socket.IO CORS policy'));
                }
            },
            credentials: true,
        },
        transports: ['websocket', 'polling'],
        pingTimeout: 25_000,
        pingInterval: 15_000,
    });
    // Optional distributed Redis adapter for horizontal backend scaling when REDIS_URL is present
    const redisUrl = (process.env.REDIS_URL || '').trim();
    if (redisUrl) {
        try {
            const [{ Redis }, { createAdapter }] = await Promise.all([
                import('ioredis'),
                import('@socket.io/redis-adapter'),
            ]);
            redisPubClient = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
            redisSubClient = redisPubClient.duplicate();
            redisPubClient.on('error', (err) => {
                console.warn('[Socket.IO Redis Pub] Error (degraded gracefully):', err?.message || err);
            });
            redisSubClient.on('error', (err) => {
                console.warn('[Socket.IO Redis Sub] Error (degraded gracefully):', err?.message || err);
            });
            await Promise.all([redisPubClient.connect(), redisSubClient.connect()]);
            io.adapter(createAdapter(redisPubClient, redisSubClient));
            socketScalingMode = 'redis';
            console.log('✅ Socket.IO distributed Redis adapter active (socket_adapter=redis)');
        }
        catch (err) {
            socketScalingMode = 'single_node';
            console.warn('⚠️  Socket.IO Redis adapter unavailable; falling back to single-node adapter (socket_adapter=single_node):', err?.message);
        }
    }
    else {
        socketScalingMode = 'single_node';
        if (process.env.NODE_ENV === 'production') {
            console.warn('⚠️  Socket.IO running with single-node adapter in production because REDIS_URL is unset (socket_adapter=single_node).');
        }
    }
    // Strict JWT & tokenVersion Authentication Middleware
    io.use(async (socket, next) => {
        try {
            const token = extractTokenFromSocket(socket);
            if (!token) {
                return next(new Error('AUTH_REQUIRED: Authentication token missing'));
            }
            const payload = jwt.verify(token, getJwtSecret());
            if (!payload?.sub) {
                return next(new Error('INVALID_TOKEN: Malformed JWT payload'));
            }
            const dbUser = await prisma.user.findUnique({
                where: { id: payload.sub },
                select: { id: true, isActive: true, tokenVersion: true, role: true, fullName: true },
            });
            if (!dbUser || !dbUser.isActive) {
                return next(new Error('ACCOUNT_INACTIVE: Account is inactive or suspended'));
            }
            if (typeof payload.tokenVersion === 'number'
                ? dbUser.tokenVersion !== payload.tokenVersion
                : dbUser.tokenVersion > 1) {
                return next(new Error('SESSION_REVOKED: Session expired, please sign in again'));
            }
            const authCtx = {
                userId: dbUser.id,
                role: dbUser.role,
                fullName: dbUser.fullName,
            };
            socket.data.auth = authCtx;
            return next();
        }
        catch (err) {
            return next(new Error(err?.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN'));
        }
    });
    io.on('connection', (socket) => {
        const auth = socket.data.auth;
        socket.join(WORKER_ROOM(auth.userId));
        socket.on('admin:fleet:join', (ack) => {
            if (auth.role !== 'ADMIN' && auth.role !== 'SUPERADMIN') {
                ack?.({ ok: false, code: 'FORBIDDEN', message: 'Admin access required.' });
                return;
            }
            socket.join(ADMIN_FLEET_ROOM);
            ack?.({ ok: true, room: ADMIN_FLEET_ROOM });
        });
        socket.on('admin:fleet:leave', () => {
            socket.leave(ADMIN_FLEET_ROOM);
        });
        // Authorized delivery/order tracking subscription
        socket.on('tracking:join', async (payload, ack) => {
            try {
                const targetId = String(payload?.deliveryId || payload?.shipmentId || payload?.orderId || '').trim();
                if (!targetId) {
                    ack?.({ ok: false, code: 'TARGET_REQUIRED', message: 'deliveryId, shipmentId, or orderId is required.' });
                    return;
                }
                const access = await authorizeTrackingTarget(targetId, auth.userId, auth.role);
                if (!access.allowed) {
                    ack?.({ ok: false, code: access.code, message: access.message });
                    return;
                }
                for (const room of access.roomNames) {
                    await socket.join(room);
                }
                let currentLocation = null;
                if (access.trackingActive && access.workerId) {
                    const workerLoc = await locationService.getLatestUserLocation(access.workerId, 'DELIVERY_WORKER');
                    if (workerLoc.latestLocation) {
                        currentLocation = {
                            workerId: access.workerId,
                            latitude: workerLoc.latestLocation.latitude,
                            longitude: workerLoc.latestLocation.longitude,
                            accuracy: workerLoc.latestLocation.accuracy,
                            heading: workerLoc.latestLocation.heading,
                            speed: workerLoc.latestLocation.speed,
                            recordedAt: workerLoc.latestLocation.capturedAt,
                            ...computeFreshness(workerLoc.latestLocation.capturedAt, workerLoc.latestLocation.isSharing),
                        };
                    }
                }
                const snapshot = {
                    ok: true,
                    kind: access.kind,
                    deliveryJobId: access.deliveryJobId ?? null,
                    shipmentId: access.shipmentId ?? null,
                    orderId: access.orderId ?? null,
                    status: access.status,
                    trackingActive: access.trackingActive,
                    currentLocation,
                };
                socket.emit('tracking:snapshot', snapshot);
                ack?.(snapshot);
            }
            catch (err) {
                ack?.({ ok: false, code: 'JOIN_ERROR', message: err?.message || 'Failed to join tracking room.' });
            }
        });
        socket.on('tracking:leave', async (payload) => {
            const targetId = String(payload?.deliveryId || payload?.shipmentId || payload?.orderId || '').trim();
            if (!targetId)
                return;
            await Promise.all([
                socket.leave(JOB_ROOM(targetId)),
                socket.leave(SHIPMENT_ROOM(targetId)),
                socket.leave(ORDER_ROOM(targetId)),
            ]);
        });
        // Live GPS telemetry stream from authenticated DELIVERY_WORKER
        socket.on('worker:location', async (payload, ack) => {
            try {
                if (auth.role !== 'DELIVERY_WORKER') {
                    ack?.({ ok: false, code: 'FORBIDDEN_ROLE', message: 'Only delivery workers can stream telemetry.' });
                    return;
                }
                const result = await locationService.updateLiveLocation(auth.userId, auth.role, {
                    latitude: payload?.latitude,
                    longitude: payload?.longitude,
                    accuracy: payload?.accuracy,
                    altitude: payload?.altitude,
                    heading: payload?.heading,
                    speed: payload?.speed,
                    recordedAt: payload?.recordedAt ?? payload?.capturedAt,
                    deliveryJobId: payload?.deliveryJobId,
                    shipmentId: payload?.shipmentId,
                    source: 'WORKER_TRACKING',
                    strictAccuracy: true,
                    consentGranted: true,
                });
                emitDeliveryLocationUpdate({
                    workerId: auth.userId,
                    workerName: auth.fullName,
                    latitude: result.latitude,
                    longitude: result.longitude,
                    accuracy: result.accuracy,
                    heading: result.heading,
                    speed: result.speed,
                    recordedAt: result.recordedAt,
                    deliveryJobIds: result.activeDeliveryJobIds,
                    shipmentIds: result.activeShipmentIds,
                });
                ack?.({
                    ok: true,
                    recordedAt: result.recordedAt,
                    dbPersisted: result.dbPersisted,
                    breadcrumbsRecorded: result.breadcrumbsRecorded,
                    activeDeliveryJobIds: result.activeDeliveryJobIds,
                    activeShipmentIds: result.activeShipmentIds,
                });
            }
            catch (err) {
                ack?.({
                    ok: false,
                    code: err?.code || 'LOCATION_UPDATE_FAILED',
                    message: err?.message || 'Failed to process GPS update.',
                });
            }
        });
        // Offline buffered GPS recovery stream upon reconnection
        socket.on('tracking:batch', async (payload, ack) => {
            try {
                if (auth.role !== 'DELIVERY_WORKER') {
                    ack?.({ ok: false, code: 'FORBIDDEN_ROLE', message: 'Only delivery workers can sync queued tracking batches.' });
                    return;
                }
                const summary = await locationService.ingestOfflineBatch(auth.userId, auth.role, payload?.updates || []);
                const latest = summary.latest?.latestLocation;
                if (latest) {
                    const [jobs, shipments] = await Promise.all([
                        prisma.deliveryJob.findMany({
                            where: { assignedWorker: auth.userId, status: { in: ACTIVE_DELIVERY_JOB_STATUSES } },
                            select: { id: true },
                        }),
                        prisma.shipment.findMany({
                            where: { assignedWorkerId: auth.userId, status: { in: ACTIVE_SHIPMENT_STATUSES } },
                            select: { id: true },
                        }),
                    ]);
                    emitDeliveryLocationUpdate({
                        workerId: auth.userId,
                        workerName: auth.fullName,
                        latitude: latest.latitude,
                        longitude: latest.longitude,
                        accuracy: latest.accuracy,
                        heading: latest.heading,
                        speed: latest.speed,
                        recordedAt: latest.capturedAt,
                        deliveryJobIds: jobs.map((j) => j.id),
                        shipmentIds: shipments.map((s) => s.id),
                    });
                }
                ack?.({ ok: true, summary });
            }
            catch (err) {
                ack?.({ ok: false, code: err?.code || 'BATCH_SYNC_FAILED', message: err?.message || 'Batch sync failed.' });
            }
        });
        // ─── Authenticated Hybrid Chat Messaging Rooms ──────────────────────
        socket.on('chat:join', async (payload, ack) => {
            try {
                const conversationId = String(payload?.conversationId || '').trim();
                if (!conversationId) {
                    ack?.({ ok: false, code: 'CONVERSATION_REQUIRED', message: 'conversationId is required.' });
                    return;
                }
                const access = await authorizeChatParticipant(conversationId, auth.userId);
                if (!access.allowed) {
                    ack?.({ ok: false, code: access.code, message: access.message });
                    return;
                }
                await socket.join(CHAT_ROOM(conversationId));
                emitChatStatus({
                    conversationId,
                    status: 'delivered',
                    actorId: auth.userId,
                });
                ack?.({ ok: true, conversationId, room: CHAT_ROOM(conversationId) });
            }
            catch (err) {
                ack?.({ ok: false, code: 'CHAT_JOIN_ERROR', message: err?.message || 'Failed to join chat room.' });
            }
        });
        socket.on('chat:leave', async (payload) => {
            const conversationId = String(payload?.conversationId || '').trim();
            if (!conversationId)
                return;
            await socket.leave(CHAT_ROOM(conversationId));
        });
        socket.on('chat:message', async (payload, ack) => {
            try {
                const conversationId = String(payload?.conversationId || '').trim();
                const content = typeof payload?.content === 'string' ? payload.content : '';
                const clientMessageId = typeof payload?.clientMessageId === 'string' ? payload.clientMessageId : undefined;
                if (!conversationId) {
                    ack?.({ ok: false, code: 'CONVERSATION_REQUIRED', message: 'conversationId is required.' });
                    return;
                }
                const message = await MessageService.sendMessage(conversationId, auth.userId, content, {
                    ...(clientMessageId ? { clientMessageId } : {}),
                });
                ack?.({ ok: true, status: 'sent', data: message });
            }
            catch (err) {
                ack?.({
                    ok: false,
                    code: err?.code || 'CHAT_SEND_FAILED',
                    message: err?.message || 'Could not deliver message.',
                });
            }
        });
        socket.on('chat:delivered', async (payload) => {
            try {
                const conversationId = String(payload?.conversationId || '').trim();
                if (!conversationId)
                    return;
                const access = await authorizeChatParticipant(conversationId, auth.userId);
                if (!access.allowed)
                    return;
                emitChatStatus({
                    conversationId,
                    status: 'delivered',
                    ...(payload?.messageId ? { messageId: String(payload.messageId) } : {}),
                    actorId: auth.userId,
                });
            }
            catch {
                // Non-blocking delivery receipt
            }
        });
        socket.on('chat:read', async (payload, ack) => {
            try {
                const conversationId = String(payload?.conversationId || '').trim();
                if (!conversationId) {
                    ack?.({ ok: false, code: 'CONVERSATION_REQUIRED', message: 'conversationId is required.' });
                    return;
                }
                const res = await MessageService.markAsRead(conversationId, auth.userId);
                ack?.({ ok: true, ...res });
            }
            catch (err) {
                ack?.({
                    ok: false,
                    code: err?.code || 'CHAT_READ_FAILED',
                    message: err?.message || 'Could not update read receipt.',
                });
            }
        });
    });
    ioInstance = io;
    return io;
}
export function getSocketServer() {
    return ioInstance;
}
export function emitDeliveryLocationUpdate(params) {
    if (!ioInstance)
        return;
    const freshness = computeFreshness(params.recordedAt, true);
    const eventPayload = {
        workerId: params.workerId,
        workerName: params.workerName,
        latitude: params.latitude,
        longitude: params.longitude,
        accuracy: params.accuracy,
        heading: params.heading,
        speed: params.speed,
        recordedAt: typeof params.recordedAt === 'string' ? params.recordedAt : params.recordedAt.toISOString(),
        ...freshness,
    };
    for (const jobId of params.deliveryJobIds || []) {
        ioInstance.to(JOB_ROOM(jobId)).emit('tracking:location', {
            ...eventPayload,
            deliveryJobId: jobId,
        });
    }
    for (const shipmentId of params.shipmentIds || []) {
        ioInstance.to(SHIPMENT_ROOM(shipmentId)).emit('tracking:location', {
            ...eventPayload,
            shipmentId,
        });
    }
    ioInstance.to(ADMIN_FLEET_ROOM).emit('admin:fleet:location', eventPayload);
}
export async function emitDeliveryLifecycleEvent(params) {
    if (!ioInstance)
        return;
    const rooms = [];
    if (params.deliveryJobId)
        rooms.push(JOB_ROOM(params.deliveryJobId));
    if (params.shipmentId)
        rooms.push(SHIPMENT_ROOM(params.shipmentId));
    if (params.orderId)
        rooms.push(ORDER_ROOM(params.orderId));
    const payload = {
        deliveryJobId: params.deliveryJobId ?? null,
        shipmentId: params.shipmentId ?? null,
        orderId: params.orderId ?? null,
        workerId: params.workerId ?? null,
        status: params.status,
        trackingActive: params.trackingActive,
        reason: params.reason ?? null,
        occurredAt: new Date().toISOString(),
    };
    for (const room of rooms) {
        ioInstance.to(room).emit('tracking:status', payload);
        if (!params.trackingActive) {
            ioInstance.to(room).emit('tracking:stopped', payload);
            ioInstance.in(room).socketsLeave(room);
        }
    }
    ioInstance.to(ADMIN_FLEET_ROOM).emit('admin:fleet:status', payload);
}
export function emitChatMessage(params) {
    if (!ioInstance)
        return;
    const payload = {
        conversationId: params.conversationId,
        message: params.message,
    };
    ioInstance.to(CHAT_ROOM(params.conversationId)).emit('chat:message', payload);
    ioInstance.to(WORKER_ROOM(params.recipientId)).emit('chat:conversation:updated', payload);
}
export function emitChatStatus(params) {
    if (!ioInstance)
        return;
    ioInstance.to(CHAT_ROOM(params.conversationId)).emit('chat:status', {
        conversationId: params.conversationId,
        status: params.status,
        ...(params.messageId ? { messageId: params.messageId } : {}),
        ...(params.actorId ? { actorId: params.actorId } : {}),
        ...(params.readCount !== undefined ? { readCount: params.readCount } : {}),
        occurredAt: new Date().toISOString(),
    });
}
export function emitUserNotification(params) {
    if (!ioInstance || !params.userId)
        return;
    ioInstance.to(WORKER_ROOM(params.userId)).emit('notification:new', {
        id: params.notification.id,
        title: params.notification.title,
        message: params.notification.message,
        type: params.notification.type,
        metadata: params.notification.metadata ?? null,
        createdAt: params.notification.createdAt instanceof Date
            ? params.notification.createdAt.toISOString()
            : params.notification.createdAt || new Date().toISOString(),
    });
}
export function getSocketHealthStatus() {
    return {
        initialized: Boolean(ioInstance),
        adapterMode: redisPubClient && redisSubClient ? 'redis' : 'single_node',
        connectedClients: ioInstance?.engine?.clientsCount ?? 0,
    };
}
export async function shutdownSocketServer() {
    if (ioInstance) {
        await new Promise((resolve) => ioInstance.close(() => resolve()));
        ioInstance = null;
    }
    await Promise.all([
        redisPubClient?.quit?.().catch(() => undefined),
        redisSubClient?.quit?.().catch(() => undefined),
    ]);
    redisPubClient = null;
    redisSubClient = null;
}
//# sourceMappingURL=socket.js.map