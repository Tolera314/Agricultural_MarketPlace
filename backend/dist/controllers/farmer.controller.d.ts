import type { Request, Response, NextFunction } from 'express';
/**
 * GET /api/farmer/dashboard
 * Retrieves the authenticated farmer's summary metrics and profile status.
 */
export declare function getFarmerDashboard(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/farmer/analytics?period=week|month|year
 * Aggregates real farmer OrderItem revenue into day-of-week, week-of-month, or monthly buckets.
 */
export declare function getFarmerAnalytics(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/farmer/products
 * Retrieves all product listings belonging to the authenticated farmer.
 */
export declare function getMyProducts(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/farmer/products/:id
 * Retrieves a single product listing owned by the authenticated farmer.
 */
export declare function getMyProductById(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * POST /api/farmer/products
 * Creates a new product listing.
 * STRICT ENFORCEMENT: Farmer MUST be VERIFIED by an administrator before listing products.
 */
export declare function createProduct(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * PATCH /api/farmer/products/:id
 * Updates an existing product listing.
 */
export declare function updateProduct(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * DELETE /api/farmer/products/:id
 * Deletes a product listing.
 */
export declare function deleteProduct(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/farmer/orders
 * Retrieves all order items and orders that contain products from the authenticated farmer.
 */
export declare function getFarmerOrders(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/farmer/orders/:id
 * Retrieves detailed single order view for the farmer's items in that order.
 */
export declare function getFarmerOrderById(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * PATCH /api/farmer/orders/:id/status
 * Updates the order fulfillment status by the farmer (e.g. PREPARING -> READY_FOR_PICKUP).
 */
export declare function updateFarmerOrderStatus(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/farmer/earnings
 * Calculates available balance, pending settlements, refund deductions, and ledger transactions.
 */
export declare function getFarmerEarnings(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * POST /api/farmer/withdraw
 * Submits a manual-verification PENDING farmer withdrawal request backed by FinancialLedgerEntry.
 */
export declare function requestFarmerWithdrawal(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/farmer/deliveries
 * Retrieves deliveries associated with the authenticated farmer's orders.
 */
export declare function getFarmerDeliveries(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/farmer/reviews
 * Retrieves reviews received by the farmer.
 */
export declare function getFarmerReviews(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * POST /api/farmer/reviews/:id/reply
 * Submits a public farmer response to a buyer review.
 */
export declare function replyFarmerReview(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * PUT /api/farmer/profile
 * Updates the farmer profile, farm name, and location metadata.
 */
export declare function updateFarmerProfile(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/farmer/settings
 * Retrieves farmer notification and default payout preferences.
 */
export declare function getFarmerSettings(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * PUT /api/farmer/settings
 * Saves farmer notification and default payout preferences.
 */
export declare function updateFarmerSettings(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * POST /api/farmer/upload-image
 * Uploads a verified farmer product image to Cloudinary.
 */
export declare function uploadProductImage(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * GET /api/farmer/notifications
 */
export declare function getFarmerNotifications(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * PATCH /api/farmer/notifications/:id/read
 */
export declare function markFarmerNotificationRead(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * POST /api/farmer/support
 */
export declare function submitFarmerSupportTicket(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
//# sourceMappingURL=farmer.controller.d.ts.map