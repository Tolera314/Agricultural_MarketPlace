import crypto from 'crypto';
import prisma from '../config/prisma.js';
import { dispatchOrder } from './dispatch.service.js';
import { shipmentService } from './logistics/shipment.service.js';
import { inventoryService } from './logistics/inventory.service.js';
import { NotificationService } from './notification.service.js';
import { ConflictError } from '../utils/errors.js';
import { getBackendUrl, getCleanEnv, getFrontendUrl } from '../config/env.js';
const BACKEND_URL = getBackendUrl();
const FRONTEND_URL = getFrontendUrl();
export function getChapaBaseUrl() {
    return getCleanEnv(process.env.CHAPA_BASE_URL, 'https://api.chapa.co/v1').replace(/\/+$/, '');
}
export function getChapaSecretKey() {
    return getCleanEnv(process.env.CHAPA_SECRET_KEY, '');
}
export function getChapaWebhookSecret() {
    return getCleanEnv(process.env.CHAPA_WEBHOOK_SECRET, '');
}
/**
 * Payment sandbox fallback is disabled by default even in non-production.
 * Only explicit non-production opt-in (PAYMENT_SANDBOX_MODE=true) may initialize
 * or verify transactions without a live CHASECK_* secret key.
 */
export function isPaymentSandboxEnabled() {
    return process.env.NODE_ENV !== 'production' && getCleanEnv(process.env.PAYMENT_SANDBOX_MODE) === 'true';
}
export function isPaymentSimulationEnabled() {
    return process.env.NODE_ENV !== 'production' && getCleanEnv(process.env.PAYMENT_SIMULATION_ENABLED) === 'true';
}
// Dynamic Webhook URL: Uses explicit CHAPA_WEBHOOK_URL if defined, otherwise resolves from BACKEND_URL
export function getChapaWebhookUrl() {
    const configured = getCleanEnv(process.env.CHAPA_WEBHOOK_URL);
    const resolved = (configured || `${getBackendUrl()}/api/payment/chapa/webhook`).replace(/\/+$/, '');
    if (process.env.NODE_ENV === 'production' && !resolved.startsWith('https://')) {
        throw Object.assign(new Error('Chapa webhook callback URL must use HTTPS in production.'), { status: 500, code: 'INSECURE_WEBHOOK_URL' });
    }
    return resolved;
}
export function extractOrderIdFromTxRef(txRef) {
    const clean = String(txRef || '').trim();
    if (!clean)
        return null;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)) {
        return clean.toLowerCase();
    }
    const compactMatch = clean.match(/^AGRI-([0-9a-f]{32})-/i);
    if (compactMatch && compactMatch[1]) {
        const h = compactMatch[1].toLowerCase();
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    }
    return null;
}
function sanitizeReturnUrl(rawUrl, defaultUrl) {
    if (!rawUrl || typeof rawUrl !== 'string')
        return defaultUrl;
    const trimmed = rawUrl.trim();
    if (!trimmed)
        return defaultUrl;
    if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
        return `${FRONTEND_URL}${trimmed}`;
    }
    if (trimmed.startsWith('agrimarket://')) {
        return trimmed;
    }
    try {
        const parsed = new URL(trimmed);
        const frontendParsed = new URL(FRONTEND_URL);
        if (parsed.origin === frontendParsed.origin) {
            return trimmed;
        }
    }
    catch {
        // Reject malformed redirect URLs
    }
    return defaultUrl;
}
function isRetryablePaymentFailureOrder(order) {
    if (order.adminApproval?.status === 'REJECTED')
        return false;
    if (order.paymentStatus === 'FAILED' || order.payment?.status === 'FAILED')
        return true;
    if (order.status === 'CANCELLED') {
        const reason = (order.cancellationReason || '').toLowerCase();
        return reason.includes('payment failed') || reason.includes('reservation expired');
    }
    return false;
}
/**
 * Initializes (or retries) a Chapa payment checkout session for a given order without creating duplicate orders.
 * Strictly adheres to Chapa API specifications with automatic callback and return URL configuration.
 */
export async function initializeChapaPayment(orderId, returnUrl, requesterUserId, requesterRole) {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
            buyer: true,
            items: true,
            childOrders: {
                include: { items: true },
            },
            payment: true,
            adminApproval: true,
        },
    });
    if (!order) {
        throw Object.assign(new Error(`Order not found: ${orderId}`), { status: 404 });
    }
    if (requesterUserId &&
        requesterRole !== 'ADMIN' &&
        requesterRole !== 'SUPERADMIN' &&
        order.buyerId !== requesterUserId) {
        throw Object.assign(new Error('You are not authorized to pay for this order.'), { status: 403 });
    }
    if (order.status === 'PENDING_APPROVAL' || order.adminApproval?.status === 'PENDING') {
        throw Object.assign(new Error('This inter-city order requires administrator approval before payment can be initialized.'), { status: 400, code: 'APPROVAL_REQUIRED' });
    }
    if (order.paymentStatus === 'COMPLETED') {
        throw Object.assign(new Error(`Order #${orderId.slice(-6).toUpperCase()} is already paid.`), { status: 400 });
    }
    if (order.status === 'REFUNDED' || order.adminApproval?.status === 'REJECTED') {
        throw Object.assign(new Error(`Cannot initialize payment for ${order.status.toLowerCase()} order.`), { status: 400 });
    }
    const isRetryAfterFailureOrExpiry = isRetryablePaymentFailureOrder(order);
    if (order.status === 'CANCELLED' && !isRetryAfterFailureOrExpiry) {
        throw Object.assign(new Error(`Cannot initialize payment for ${order.status.toLowerCase()} order.`), { status: 400 });
    }
    if (['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED', 'PARTIALLY_DELIVERED'].includes(order.status) && order.paymentMethod === 'CASH_ON_DELIVERY') {
        throw Object.assign(new Error('Cash-on-delivery orders already confirmed cannot switch to digital pre-payment after dispatch.'), { status: 400 });
    }
    const txRef = `AGRI-${order.id.replace(/-/g, '')}-${Date.now().toString(36)}`;
    const amountNumber = Number(order.totalAmount);
    const amountStr = amountNumber.toFixed(2);
    const buyerName = (order.buyer?.fullName || 'AgriMarket Customer').trim();
    const nameParts = buyerName.split(/\s+/);
    const firstName = nameParts[0] || 'Customer';
    const lastName = nameParts.slice(1).join(' ') || 'Buyer';
    // Chapa requires valid email format (non-.local) and clean Ethiopian/international phone format (10-15 chars)
    const cleanPhone = (order.buyer?.phone || '').replace(/[^0-9]/g, '');
    const localEthiopianPhone = cleanPhone.startsWith('251') && cleanPhone.length === 12
        ? `0${cleanPhone.slice(3)}`
        : cleanPhone;
    const rawEmail = order.buyer?.email?.trim() || '';
    const isValidPublicEmail = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(rawEmail) && !rawEmail.toLowerCase().endsWith('.local');
    const email = isValidPublicEmail
        ? rawEmail
        : `${cleanPhone || 'customer'}@agrimarket.et`;
    const chapaPhone = /^[0-9]{10,15}$/.test(localEthiopianPhone) ? localEthiopianPhone : undefined;
    const webhookUrl = getChapaWebhookUrl();
    const defaultReturnUrl = `${FRONTEND_URL}/dashboard/buyer?tab=orders&tx_ref=${txRef}&payment=success&orderId=${order.id}`;
    const safeReturnUrl = sanitizeReturnUrl(returnUrl, defaultReturnUrl);
    const finalReturnUrl = safeReturnUrl.includes('tx_ref=')
        ? safeReturnUrl
        : `${safeReturnUrl}${safeReturnUrl.includes('?') ? '&' : '?'}tx_ref=${encodeURIComponent(txRef)}&payment=success&orderId=${encodeURIComponent(order.id)}`;
    const existingGatewayResp = order.payment?.gatewayResponse && typeof order.payment.gatewayResponse === 'object'
        ? order.payment.gatewayResponse
        : {};
    const previousAttempts = Array.isArray(existingGatewayResp.attempts)
        ? existingGatewayResp.attempts
        : [];
    if (order.payment?.gatewayReference && order.payment.gatewayReference !== txRef) {
        previousAttempts.push({
            txRef: order.payment.gatewayReference,
            status: order.payment.status,
            recordedAt: new Date().toISOString(),
        });
    }
    const needsStockReReserve = order.status === 'CANCELLED' || order.paymentStatus === 'FAILED';
    const reservationExpiry = new Date(Date.now() + 30 * 60 * 1000);
    const persistInitializedPayment = async (checkoutStatus, gatewayResponsePayload) => {
        await prisma.$transaction(async (tx) => {
            if (needsStockReReserve) {
                const reclaimed = await tx.order.updateMany({
                    where: {
                        id: order.id,
                        status: { in: ['CANCELLED'] },
                        paymentStatus: { not: 'COMPLETED' },
                    },
                    data: {
                        status: 'PENDING_PAYMENT',
                        paymentStatus: 'PENDING',
                        paymentMethod: 'CHAPA',
                        cancelledAt: null,
                        cancellationReason: null,
                        reservationExpiresAt: reservationExpiry,
                    },
                });
                // Also handle retry when status stayed PENDING_PAYMENT with paymentStatus FAILED
                if (reclaimed.count === 0) {
                    const reclaimedFailed = await tx.order.updateMany({
                        where: {
                            id: order.id,
                            status: { in: ['DRAFT', 'PENDING_PAYMENT', 'APPROVED'] },
                            paymentStatus: 'FAILED',
                        },
                        data: {
                            status: 'PENDING_PAYMENT',
                            paymentStatus: 'PENDING',
                            paymentMethod: 'CHAPA',
                            cancelledAt: null,
                            cancellationReason: null,
                            reservationExpiresAt: reservationExpiry,
                        },
                    });
                    if (reclaimedFailed.count === 0) {
                        throw new ConflictError('Payment initialization already transitioned this order concurrently. Please refresh and retry.', 'PAYMENT_INIT_CONFLICT');
                    }
                }
                const effectiveItemsToReserve = order.isParentOrder && order.childOrders.length > 0
                    ? order.childOrders.flatMap((c) => c.items)
                    : order.items;
                for (const item of effectiveItemsToReserve) {
                    const listingName = item.listingSnapshot?.name || 'Produce item';
                    await inventoryService.reserveStock(tx, item.listingId, Number(item.quantity), listingName);
                }
                if (order.isParentOrder && order.childOrders.length > 0) {
                    await tx.order.updateMany({
                        where: { parentOrderId: order.id, status: { not: 'CANCELLED' } },
                        data: {
                            status: 'PENDING_PAYMENT',
                            paymentStatus: 'PENDING',
                            paymentMethod: 'CHAPA',
                            cancelledAt: null,
                            cancellationReason: null,
                            reservationExpiresAt: reservationExpiry,
                        },
                    });
                }
            }
            else {
                const updatedOrder = await tx.order.updateMany({
                    where: {
                        id: order.id,
                        paymentStatus: { not: 'COMPLETED' },
                        status: { notIn: ['CANCELLED', 'REFUNDED', 'DELIVERED'] },
                    },
                    data: {
                        paymentMethod: 'CHAPA',
                        paymentStatus: 'PENDING',
                        status: 'PENDING_PAYMENT',
                        cancelledAt: null,
                        cancellationReason: null,
                        reservationExpiresAt: reservationExpiry,
                    },
                });
                if (updatedOrder.count === 0) {
                    throw new ConflictError('Order state changed concurrently and cannot initialize Chapa payment.', 'PAYMENT_INIT_CONFLICT');
                }
                if (order.isParentOrder && order.childOrders.length > 0) {
                    await tx.order.updateMany({
                        where: { parentOrderId: order.id, status: { not: 'CANCELLED' } },
                        data: {
                            paymentMethod: 'CHAPA',
                            paymentStatus: 'PENDING',
                            status: 'PENDING_PAYMENT',
                            cancelledAt: null,
                            cancellationReason: null,
                            reservationExpiresAt: reservationExpiry,
                        },
                    });
                }
            }
            await tx.payment.upsert({
                where: { orderId: order.id },
                create: {
                    orderId: order.id,
                    amount: amountNumber,
                    paymentMethod: 'CHAPA',
                    status: 'PENDING',
                    gatewayReference: txRef,
                    gatewayResponse: {
                        ...(gatewayResponsePayload || { mode: checkoutStatus.toLowerCase() }),
                        attempts: previousAttempts,
                    },
                },
                update: {
                    gatewayReference: txRef,
                    paymentMethod: 'CHAPA',
                    status: 'PENDING',
                    gatewayResponse: {
                        ...(gatewayResponsePayload || { mode: checkoutStatus.toLowerCase() }),
                        attempts: previousAttempts,
                    },
                },
            });
        }, { maxWait: 15000, timeout: 30000 });
    };
    const chapaSecretKey = getChapaSecretKey();
    const chapaBaseUrl = getChapaBaseUrl();
    // 1. Real Chapa API integration when secret key is provided
    if (chapaSecretKey && chapaSecretKey.startsWith('CHASECK')) {
        try {
            const payload = {
                amount: amountStr,
                currency: 'ETB',
                email,
                first_name: firstName,
                last_name: lastName,
                ...(chapaPhone ? { phone_number: chapaPhone } : {}),
                tx_ref: txRef,
                callback_url: webhookUrl,
                return_url: finalReturnUrl,
                'customization[title]': 'AgriMarket Ethiopia',
                'customization[description]': `Payment for order #${order.id.slice(-6).toUpperCase()}`,
            };
            const response = await fetch(`${chapaBaseUrl}/transaction/initialize`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${chapaSecretKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload),
            });
            const resData = (await response.json());
            if (resData.status === 'success' && resData.data?.checkout_url) {
                await persistInitializedPayment('INITIALIZED', resData);
                return {
                    checkoutUrl: resData.data.checkout_url,
                    txRef,
                    status: 'INITIALIZED',
                    orderId: order.id,
                    amount: amountNumber,
                    currency: 'ETB',
                };
            }
            console.warn('[Chapa API Live Call Response Warning]:', resData);
            if (!isPaymentSandboxEnabled()) {
                throw Object.assign(new Error(resData?.message || 'Unable to initialize Chapa payment session right now. Please try again.'), { status: 502, code: 'CHAPA_INIT_FAILED' });
            }
        }
        catch (apiErr) {
            if (apiErr?.code === 'CHAPA_INIT_FAILED')
                throw apiErr;
            console.warn('[Chapa API Live Call Exception]:', apiErr?.message);
            if (!isPaymentSandboxEnabled()) {
                throw Object.assign(new Error('Chapa payment gateway is temporarily unreachable. Please retry shortly.'), { status: 502, code: 'CHAPA_UNREACHABLE' });
            }
        }
    }
    else if (!isPaymentSandboxEnabled()) {
        throw Object.assign(new Error('Chapa payment gateway is not configured. Live CHASECK key is required unless explicit non-production PAYMENT_SANDBOX_MODE=true is enabled.'), { status: 500, code: 'CHAPA_NOT_CONFIGURED' });
    }
    // 2. Explicit Non-Production Sandbox Fallback Simulation (gated by PAYMENT_SANDBOX_MODE=true)
    const simulatedCheckoutUrl = `${FRONTEND_URL}/checkout/simulate-chapa?tx_ref=${encodeURIComponent(txRef)}&orderId=${encodeURIComponent(order.id)}&amount=${amountStr}&returnUrl=${encodeURIComponent(finalReturnUrl)}`;
    await persistInitializedPayment('SIMULATED', { mode: 'sandbox_simulation', txRef });
    return {
        checkoutUrl: simulatedCheckoutUrl,
        txRef,
        status: 'SIMULATED',
        orderId: order.id,
        amount: amountNumber,
        currency: 'ETB',
    };
}
/**
 * Validates HMAC-SHA256 signature for incoming Chapa webhooks.
 * Uses constant-time equality check to prevent timing attacks.
 * Supports both raw Buffer and string payloads.
 */
export function verifyChapaWebhookSignature(rawBody, signature) {
    if (!signature)
        return false;
    const candidateSecrets = [getChapaWebhookSecret(), getChapaSecretKey()].filter(Boolean);
    if (candidateSecrets.length === 0) {
        return false;
    }
    const cleanSig = signature.trim().toLowerCase();
    for (const secret of candidateSecrets) {
        try {
            const hmac = crypto.createHmac('sha256', secret);
            hmac.update(rawBody);
            const computedHex = hmac.digest('hex').toLowerCase();
            // Timing-safe constant-time comparison
            const computedBuf = Buffer.from(computedHex, 'utf8');
            const sigBuf = Buffer.from(cleanSig, 'utf8');
            if (computedBuf.length === sigBuf.length && crypto.timingSafeEqual(computedBuf, sigBuf)) {
                return true;
            }
        }
        catch (err) {
            console.warn('[Webhook signature check warning]:', err?.message);
        }
    }
    return false;
}
export async function resolvePaymentTarget(txRef) {
    const payment = await prisma.payment.findUnique({
        where: { gatewayReference: txRef },
        include: { order: { select: { id: true, buyerId: true, totalAmount: true, status: true } } },
    });
    if (payment) {
        return {
            orderId: payment.orderId,
            buyerId: payment.order?.buyerId,
            expectedAmount: Number(payment.amount ?? payment.order?.totalAmount ?? 0),
        };
    }
    const exactOrderId = extractOrderIdFromTxRef(txRef);
    if (!exactOrderId)
        return null;
    const orderFallback = await prisma.order.findUnique({
        where: { id: exactOrderId },
        select: { id: true, buyerId: true, totalAmount: true },
    });
    if (!orderFallback)
        return null;
    return {
        orderId: orderFallback.id,
        buyerId: orderFallback.buyerId,
        expectedAmount: Number(orderFallback.totalAmount),
    };
}
export async function assertPaymentActorAccess(txRef, userId, role) {
    const target = await resolvePaymentTarget(txRef);
    if (!target) {
        throw Object.assign(new Error(`No payment record found matching gateway reference: ${txRef}`), { status: 404 });
    }
    const isAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
    if (!isAdmin && target.buyerId !== userId) {
        throw Object.assign(new Error('You are not authorized to verify or modify another customer’s payment.'), { status: 403 });
    }
    return target;
}
/**
 * Performs Server-to-Server Verification directly with Chapa Gateway API:
 * GET https://api.chapa.co/v1/transaction/verify/:tx_ref
 */
export async function verifyTransactionWithChapaApi(txRef, expectedAmount, expectedCurrency = 'ETB') {
    const chapaSecretKey = getChapaSecretKey();
    const chapaBaseUrl = getChapaBaseUrl();
    if (!chapaSecretKey || !chapaSecretKey.startsWith('CHASECK')) {
        if (!isPaymentSandboxEnabled()) {
            return {
                isVerified: false,
                error: 'Chapa gateway key is not configured for payment verification.',
            };
        }
        // In explicit non-production sandbox mode without live secret key, accept valid txRef format
        return {
            isVerified: true,
            status: 'success',
            txRef,
            ...(expectedAmount !== undefined ? { amount: expectedAmount } : {}),
            currency: expectedCurrency,
            gatewayData: { mode: 'sandbox_simulation', tx_ref: txRef, status: 'success', amount: expectedAmount, currency: expectedCurrency },
        };
    }
    try {
        const response = await fetch(`${chapaBaseUrl}/transaction/verify/${txRef}`, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${chapaSecretKey}`,
                'Content-Type': 'application/json',
            },
        });
        const data = (await response.json());
        if (data.status === 'success' && data.data) {
            const txStatus = (data.data.status || '').toLowerCase();
            const isPaid = txStatus === 'success' || txStatus === 'paid';
            const paidAmount = Number(data.data.amount);
            const paidCurrency = String(data.data.currency || '').toUpperCase();
            if (isPaid && paidCurrency && paidCurrency !== expectedCurrency.toUpperCase()) {
                return {
                    isVerified: false,
                    status: data.data.status,
                    amount: paidAmount,
                    currency: paidCurrency,
                    txRef: data.data.tx_ref || txRef,
                    error: `Gateway currency mismatch: expected ${expectedCurrency}, got ${paidCurrency}.`,
                    gatewayData: data.data,
                };
            }
            if (isPaid && expectedAmount !== undefined && (!Number.isFinite(paidAmount) || paidAmount + 0.01 < expectedAmount)) {
                return {
                    isVerified: false,
                    status: data.data.status,
                    amount: paidAmount,
                    currency: paidCurrency,
                    txRef: data.data.tx_ref || txRef,
                    error: `Gateway verified amount (${paidAmount}) is below order total (${expectedAmount}).`,
                    gatewayData: data.data,
                };
            }
            return {
                isVerified: isPaid,
                status: data.data.status,
                amount: paidAmount,
                currency: data.data.currency,
                txRef: data.data.tx_ref || txRef,
                gatewayData: data.data,
            };
        }
        return {
            isVerified: false,
            status: data.status,
            error: data.message || 'Transaction verification unsuccessful at gateway.',
            gatewayData: data,
        };
    }
    catch (err) {
        console.error('[Chapa verify API exception]:', err.message);
        return {
            isVerified: false,
            error: err.message,
        };
    }
}
async function notifyConfirmedOrderParticipants(params) {
    const { orderId, buyerId, txRef, awaitingApproval, tradeType, fulfillmentType, isParentOrder, deliveryOtp, childOrders, effectiveItems, } = params;
    const orderCode = orderId.slice(-6).toUpperCase();
    const isIntercity = tradeType === 'INTERCITY' ||
        fulfillmentType === 'INTERCITY_BULK' ||
        fulfillmentType === 'INTERCITY_CONSOLIDATED';
    let otpSnippet = '';
    let hasDeliveryOtp = false;
    if (!awaitingApproval && !isIntercity) {
        if (deliveryOtp) {
            otpSnippet = ` Delivery OTP: ${deliveryOtp}. Share this code with your courier only after inspecting your produce.`;
            hasDeliveryOtp = true;
        }
        else if (isParentOrder && childOrders.length > 0) {
            const childOtps = childOrders
                .filter((c) => c.status !== 'CANCELLED' && c.deliveryOtp)
                .map((c) => `#${c.id.slice(-6).toUpperCase()}: ${c.deliveryOtp}`);
            if (childOtps.length > 0) {
                otpSnippet = ` Delivery OTPs: ${childOtps.join(', ')}.`;
                hasDeliveryOtp = true;
            }
        }
    }
    NotificationService.notifyUserLogisticsEvent({
        userId: buyerId,
        title: awaitingApproval
            ? `Payment Received — Awaiting Route Approval`
            : `Payment Confirmed for Order #${orderCode}`,
        message: awaitingApproval
            ? `Your Chapa payment (${txRef}) succeeded. Your inter-city order is now queued for admin approval.`
            : `Your Chapa payment (${txRef}) is confirmed and your produce order is now being fulfilled.${otpSnippet}`,
        type: 'ORDER_PAYMENT_CONFIRMED',
        metadata: {
            orderId,
            txRef,
            ...(hasDeliveryOtp ? { isDeliveryOtp: true } : {}),
        },
        sendSms: true,
        sendEmail: true,
    });
    if (!awaitingApproval) {
        const farmerIds = Array.from(new Set(effectiveItems.map((item) => item.listing?.farmerId).filter(Boolean)));
        for (const farmerId of farmerIds) {
            NotificationService.notifyUserLogisticsEvent({
                userId: farmerId,
                title: `New Paid Order #${orderCode}`,
                message: `A buyer completed Chapa payment for order #${orderCode}. Prepare the produce for pickup.`,
                type: 'ORDER_NEW_PAID',
                metadata: { orderId, txRef },
                sendSms: true,
            });
        }
    }
}
/**
 * Finalizes order confirmation and courier/freight dispatch upon verified payment.
 * Atomically commits reserved inventory and creates Shipment idempotently.
 */
export async function finalizePaymentSuccess(txRef, gatewayResponse) {
    const payment = await prisma.payment.findUnique({
        where: { gatewayReference: txRef },
        include: {
            order: {
                include: {
                    items: {
                        include: {
                            listing: { select: { farmerId: true, name: true } },
                        },
                    },
                    childOrders: {
                        include: {
                            items: {
                                include: {
                                    listing: { select: { farmerId: true, name: true } },
                                },
                            },
                        },
                    },
                    adminApproval: true,
                },
            },
        },
    });
    if (!payment) {
        const exactOrderId = extractOrderIdFromTxRef(txRef);
        const orderFallback = exactOrderId
            ? await prisma.order.findUnique({
                where: { id: exactOrderId },
                include: { payment: true },
            })
            : null;
        if (orderFallback) {
            return finalizePaymentSuccessById(orderFallback.id, txRef, gatewayResponse);
        }
        throw Object.assign(new Error(`No payment record found matching gateway reference: ${txRef}`), { status: 404 });
    }
    const awaitingApproval = payment.order.status === 'PENDING_APPROVAL' || payment.order.adminApproval?.status === 'PENDING';
    const wasAlreadyConfirmed = payment.order.status === 'CONFIRMED';
    const effectiveItems = payment.order.isParentOrder && payment.order.childOrders.length > 0
        ? payment.order.childOrders.flatMap((c) => c.items)
        : payment.order.items;
    // Atomic in-transaction conditional claim prevents concurrent webhooks from double-committing stock or dispatching
    const { alreadyProcessed } = await prisma.$transaction(async (tx) => {
        const claimedPayment = await tx.payment.updateMany({
            where: {
                id: payment.id,
                status: { not: 'COMPLETED' },
            },
            data: {
                status: 'COMPLETED',
                paidAt: new Date(),
                gatewayResponse: gatewayResponse || payment.gatewayResponse,
            },
        });
        if (claimedPayment.count === 0) {
            return { alreadyProcessed: true };
        }
        const nextOrderStatus = awaitingApproval ? 'PENDING_APPROVAL' : 'CONFIRMED';
        const claimedOrder = await tx.order.updateMany({
            where: {
                id: payment.orderId,
                paymentStatus: { not: 'COMPLETED' },
            },
            data: {
                status: nextOrderStatus,
                paymentStatus: 'COMPLETED',
                confirmedAt: awaitingApproval ? null : new Date(),
                reservationExpiresAt: null,
            },
        });
        if (claimedOrder.count > 0 && payment.order.isParentOrder && payment.order.childOrders.length > 0) {
            await tx.order.updateMany({
                where: {
                    parentOrderId: payment.orderId,
                    status: { not: 'CANCELLED' },
                },
                data: {
                    status: nextOrderStatus,
                    paymentStatus: 'COMPLETED',
                    confirmedAt: awaitingApproval ? null : new Date(),
                    reservationExpiresAt: null,
                },
            });
        }
        if (claimedOrder.count > 0 && !awaitingApproval && !wasAlreadyConfirmed) {
            for (const item of effectiveItems) {
                await inventoryService.commitReservation(tx, item.listingId, Number(item.quantity));
            }
        }
        return { alreadyProcessed: false };
    }, { maxWait: 15000, timeout: 30000 });
    if (alreadyProcessed) {
        return {
            success: true,
            orderId: payment.orderId,
            txRef,
            alreadyProcessed: true,
            message: 'Payment was previously processed and confirmed.',
        };
    }
    if (!awaitingApproval) {
        const order = await prisma.order.findUnique({
            where: { id: payment.orderId },
            include: { childOrders: true },
        });
        const targets = order?.isParentOrder && order.childOrders.length > 0
            ? order.childOrders.filter((c) => c.status !== 'CANCELLED')
            : order
                ? [order]
                : [];
        for (const target of targets) {
            if (target.tradeType === 'INTERCITY' || target.fulfillmentType === 'INTERCITY_BULK' || target.fulfillmentType === 'INTERCITY_CONSOLIDATED') {
                try {
                    await shipmentService.createShipmentFromOrder(target.id);
                }
                catch (err) {
                    console.warn(`[Logistics activation after payment for order ${target.id}]:`, err?.message);
                }
            }
            else {
                dispatchOrder(target.id).catch((err) => {
                    console.warn(`[Local dispatch after payment for order ${target.id}]:`, err?.message);
                });
            }
        }
    }
    notifyConfirmedOrderParticipants({
        orderId: payment.orderId,
        buyerId: payment.order.buyerId,
        txRef,
        awaitingApproval,
        tradeType: payment.order.tradeType,
        fulfillmentType: payment.order.fulfillmentType,
        isParentOrder: payment.order.isParentOrder,
        deliveryOtp: payment.order.deliveryOtp,
        childOrders: payment.order.childOrders,
        effectiveItems,
    });
    return {
        success: true,
        orderId: payment.orderId,
        txRef,
        alreadyProcessed: false,
        message: awaitingApproval
            ? 'Payment completed. Order remains awaiting administrator approval before freight dispatch.'
            : 'Payment confirmed and logistics fulfillment activated.',
    };
}
async function finalizePaymentSuccessById(orderId, txRef, gatewayResponse) {
    const existingOrder = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
            items: {
                include: {
                    listing: { select: { farmerId: true, name: true } },
                },
            },
            childOrders: {
                include: {
                    items: {
                        include: {
                            listing: { select: { farmerId: true, name: true } },
                        },
                    },
                },
            },
            adminApproval: true,
            payment: true,
        },
    });
    if (!existingOrder) {
        throw Object.assign(new Error(`Order not found: ${orderId}`), { status: 404 });
    }
    const awaitingApproval = existingOrder.status === 'PENDING_APPROVAL' || existingOrder.adminApproval?.status === 'PENDING';
    const wasAlreadyConfirmed = existingOrder.status === 'CONFIRMED';
    const effectiveItems = existingOrder.isParentOrder && existingOrder.childOrders.length > 0
        ? existingOrder.childOrders.flatMap((c) => c.items)
        : existingOrder.items;
    const { alreadyProcessed } = await prisma.$transaction(async (tx) => {
        const nextOrderStatus = awaitingApproval ? 'PENDING_APPROVAL' : 'CONFIRMED';
        const claimedOrder = await tx.order.updateMany({
            where: {
                id: orderId,
                paymentStatus: { not: 'COMPLETED' },
            },
            data: {
                status: nextOrderStatus,
                paymentStatus: 'COMPLETED',
                confirmedAt: awaitingApproval ? null : new Date(),
                reservationExpiresAt: null,
            },
        });
        if (claimedOrder.count === 0) {
            return { alreadyProcessed: true };
        }
        if (existingOrder.isParentOrder && existingOrder.childOrders.length > 0) {
            await tx.order.updateMany({
                where: {
                    parentOrderId: orderId,
                    status: { not: 'CANCELLED' },
                },
                data: {
                    status: nextOrderStatus,
                    paymentStatus: 'COMPLETED',
                    confirmedAt: awaitingApproval ? null : new Date(),
                    reservationExpiresAt: null,
                },
            });
        }
        await tx.payment.upsert({
            where: { orderId },
            create: {
                orderId,
                amount: existingOrder.totalAmount,
                paymentMethod: 'CHAPA',
                status: 'COMPLETED',
                gatewayReference: txRef,
                paidAt: new Date(),
                gatewayResponse,
            },
            update: {
                status: 'COMPLETED',
                paidAt: new Date(),
                gatewayReference: txRef,
                gatewayResponse,
            },
        });
        if (!awaitingApproval && !wasAlreadyConfirmed) {
            for (const item of effectiveItems) {
                await inventoryService.commitReservation(tx, item.listingId, Number(item.quantity));
            }
        }
        return { alreadyProcessed: false };
    }, { maxWait: 15000, timeout: 30000 });
    if (alreadyProcessed) {
        return {
            success: true,
            orderId,
            txRef,
            alreadyProcessed: true,
            message: 'Payment was previously processed and confirmed.',
        };
    }
    if (!awaitingApproval) {
        const order = await prisma.order.findUnique({
            where: { id: orderId },
            include: { childOrders: true },
        });
        const targets = order?.isParentOrder && order.childOrders.length > 0
            ? order.childOrders.filter((c) => c.status !== 'CANCELLED')
            : order
                ? [order]
                : [];
        for (const target of targets) {
            if (target.tradeType === 'INTERCITY' || target.fulfillmentType === 'INTERCITY_BULK' || target.fulfillmentType === 'INTERCITY_CONSOLIDATED') {
                try {
                    await shipmentService.createShipmentFromOrder(target.id);
                }
                catch (err) {
                    console.warn(`[Logistics activation fallback for order ${target.id}]:`, err?.message);
                }
            }
            else {
                dispatchOrder(target.id).catch((err) => {
                    console.warn(`[Local dispatch fallback for order ${target.id}]:`, err?.message);
                });
            }
        }
    }
    notifyConfirmedOrderParticipants({
        orderId,
        buyerId: existingOrder.buyerId,
        txRef,
        awaitingApproval,
        tradeType: existingOrder.tradeType,
        fulfillmentType: existingOrder.fulfillmentType,
        isParentOrder: existingOrder.isParentOrder,
        deliveryOtp: existingOrder.deliveryOtp,
        childOrders: existingOrder.childOrders,
        effectiveItems,
    });
    return {
        success: true,
        orderId,
        txRef,
        alreadyProcessed: false,
        message: 'Payment confirmed successfully.',
    };
}
/**
 * Releases reserved stock and prevents shipment creation when a Chapa payment fails or is declined.
 */
export async function finalizePaymentFailure(txRef, reason = 'Payment failed or cancelled at gateway') {
    const payment = await prisma.payment.findFirst({
        where: { gatewayReference: txRef },
        include: {
            order: {
                include: {
                    items: true,
                    childOrders: { include: { items: true } },
                },
            },
        },
    });
    if (!payment || payment.status === 'COMPLETED' || payment.status === 'FAILED') {
        return { success: true, alreadyHandled: true };
    }
    if (payment.gatewayReference && payment.gatewayReference !== txRef) {
        return { success: true, alreadyHandled: true, superseded: true };
    }
    const handled = await prisma.$transaction(async (tx) => {
        const claimed = await tx.payment.updateMany({
            where: {
                id: payment.id,
                status: { notIn: ['COMPLETED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED'] },
            },
            data: {
                status: 'FAILED',
                gatewayResponse: { reason, failedAt: new Date().toISOString() },
            },
        });
        if (claimed.count === 0) {
            return false;
        }
        await tx.order.update({
            where: { id: payment.orderId },
            data: {
                paymentStatus: 'FAILED',
                status: 'CANCELLED',
                cancelledAt: new Date(),
                cancellationReason: reason,
                reservationExpiresAt: null,
            },
        });
        if (payment.order.isParentOrder && payment.order.childOrders.length > 0) {
            await tx.order.updateMany({
                where: { parentOrderId: payment.orderId, status: { not: 'CANCELLED' } },
                data: {
                    paymentStatus: 'FAILED',
                    status: 'CANCELLED',
                    cancelledAt: new Date(),
                    cancellationReason: reason,
                    reservationExpiresAt: null,
                },
            });
        }
        const effectiveFailureItems = payment.order.isParentOrder && payment.order.childOrders.length > 0
            ? payment.order.childOrders.flatMap((c) => c.items)
            : payment.order.items;
        for (const item of effectiveFailureItems) {
            await inventoryService.releaseReservation(tx, item.listingId, Number(item.quantity));
        }
        return true;
    }, { maxWait: 15000, timeout: 30000 });
    if (!handled) {
        return { success: true, alreadyHandled: true };
    }
    NotificationService.notifyUserLogisticsEvent({
        userId: payment.order.buyerId,
        title: 'Payment Failed — Reserved Stock Released',
        message: `Your payment (${txRef}) could not be completed. Reserved produce has been released back to the marketplace.`,
        type: 'PAYMENT_FAILED',
        metadata: { orderId: payment.orderId, txRef },
    });
    return { success: true, orderId: payment.orderId, txRef };
}
/**
 * Retrieves payment status and associated order summary
 */
export async function getPaymentDetails(orderId) {
    return prisma.payment.findUnique({
        where: { orderId },
        include: {
            order: {
                select: {
                    id: true,
                    buyerId: true,
                    status: true,
                    paymentStatus: true,
                    totalAmount: true,
                    confirmedAt: true,
                    deliveryAddress: true,
                },
            },
        },
    });
}
//# sourceMappingURL=payment.service.js.map