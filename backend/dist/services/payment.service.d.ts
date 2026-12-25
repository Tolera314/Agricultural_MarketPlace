export declare function getChapaBaseUrl(): string;
export declare function getChapaSecretKey(): string;
export declare function getChapaWebhookSecret(): string;
/**
 * Payment sandbox fallback is disabled by default even in non-production.
 * Only explicit non-production opt-in (PAYMENT_SANDBOX_MODE=true) may initialize
 * or verify transactions without a live CHASECK_* secret key.
 */
export declare function isPaymentSandboxEnabled(): boolean;
export declare function isPaymentSimulationEnabled(): boolean;
export declare function getChapaWebhookUrl(): string;
export declare function extractOrderIdFromTxRef(txRef: string): string | null;
export interface InitializePaymentResult {
    checkoutUrl: string;
    txRef: string;
    status: 'INITIALIZED' | 'SIMULATED';
    orderId: string;
    amount: number;
    currency: string;
}
export interface ChapaVerificationResult {
    isVerified: boolean;
    status?: string;
    amount?: number;
    currency?: string;
    txRef?: string;
    gatewayData?: any;
    error?: string;
}
/**
 * Initializes (or retries) a Chapa payment checkout session for a given order without creating duplicate orders.
 * Strictly adheres to Chapa API specifications with automatic callback and return URL configuration.
 */
export declare function initializeChapaPayment(orderId: string, returnUrl?: string, requesterUserId?: string, requesterRole?: string): Promise<InitializePaymentResult>;
/**
 * Validates HMAC-SHA256 signature for incoming Chapa webhooks.
 * Uses constant-time equality check to prevent timing attacks.
 * Supports both raw Buffer and string payloads.
 */
export declare function verifyChapaWebhookSignature(rawBody: Buffer | string, signature?: string): boolean;
export declare function resolvePaymentTarget(txRef: string): Promise<{
    orderId: string;
    buyerId: string;
    expectedAmount: number;
} | null>;
export declare function assertPaymentActorAccess(txRef: string, userId?: string, role?: string): Promise<{
    orderId: string;
    buyerId: string;
    expectedAmount: number;
}>;
/**
 * Performs Server-to-Server Verification directly with Chapa Gateway API:
 * GET https://api.chapa.co/v1/transaction/verify/:tx_ref
 */
export declare function verifyTransactionWithChapaApi(txRef: string, expectedAmount?: number, expectedCurrency?: string): Promise<ChapaVerificationResult>;
/**
 * Finalizes order confirmation and courier/freight dispatch upon verified payment.
 * Atomically commits reserved inventory and creates Shipment idempotently.
 */
export declare function finalizePaymentSuccess(txRef: string, gatewayResponse?: any): Promise<{
    success: boolean;
    orderId: string;
    txRef: string;
    alreadyProcessed: boolean;
    message: string;
}>;
/**
 * Releases reserved stock and prevents shipment creation when a Chapa payment fails or is declined.
 */
export declare function finalizePaymentFailure(txRef: string, reason?: string): Promise<{
    success: boolean;
    alreadyHandled: boolean;
    superseded?: never;
    orderId?: never;
    txRef?: never;
} | {
    success: boolean;
    alreadyHandled: boolean;
    superseded: boolean;
    orderId?: never;
    txRef?: never;
} | {
    success: boolean;
    orderId: string;
    txRef: string;
    alreadyHandled?: never;
    superseded?: never;
}>;
/**
 * Retrieves payment status and associated order summary
 */
export declare function getPaymentDetails(orderId: string): Promise<({
    order: {
        id: string;
        totalAmount: import("@prisma/client-runtime-utils").Decimal;
        status: import("@prisma/client").$Enums.OrderStatus;
        buyerId: string;
        deliveryAddress: string;
        paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
        confirmedAt: Date | null;
    };
} & {
    id: string;
    createdAt: Date;
    updatedAt: Date;
    orderId: string;
    status: import("@prisma/client").$Enums.PaymentStatus;
    idempotencyKey: string | null;
    paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
    amount: import("@prisma/client-runtime-utils").Decimal;
    gatewayReference: string | null;
    gatewayResponse: import("@prisma/client/runtime/client").JsonValue | null;
    paidAt: Date | null;
    refundedAt: Date | null;
    refundAmount: import("@prisma/client-runtime-utils").Decimal | null;
    refundReason: string | null;
}) | null>;
//# sourceMappingURL=payment.service.d.ts.map