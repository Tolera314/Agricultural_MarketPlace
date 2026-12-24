import type { Request, Response, NextFunction } from 'express';
/**
 * POST /api/payment/chapa/initialize
 * Initiates payment with Chapa for an order.
 */
export declare function handleInitializeChapa(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * POST /api/payment/chapa/webhook
 * Receives Chapa payment completion webhooks with timing-safe HMAC-SHA256 signature verification.
 * Supports direct and aliased routes.
 */
export declare function handleChapaWebhook(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/payment/chapa/verify/:txRef
 * Client return verification endpoint: Confirms payment with Chapa Gateway upon buyer return.
 */
export declare function handleVerifyChapa(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/payment/status/:orderId
 * Returns the current payment and order status for an order
 */
export declare function handleGetPaymentStatus(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * POST /api/payment/simulate-success
 * Sandbox utility for local development and demo testing when outside live gateway
 */
export declare function handleSimulatePayment(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
//# sourceMappingURL=payment.controller.d.ts.map