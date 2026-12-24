import type { Request, Response, NextFunction } from 'express';
export declare const logisticsController: {
    /**
     * GET /api/logistics/policies/public
     * Non-sensitive platform inter-city thresholds for transparent buyer/farmer UI display.
     */
    getPublicPolicy(_req: Request, res: Response, next: NextFunction): Promise<void>;
    getPublicCorridors(_req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * POST /api/logistics/upload
     * Upload transport license, vehicle registration, farm-gate pickup photo,
     * offloading shortage proof, or incident evidence via Cloudinary memory buffer.
     */
    uploadLogisticsMedia(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * POST /api/logistics/fulfillment/evaluate
     * Centralized evaluation of order routing: Local Courier vs Inter-City Bulk Freight.
     */
    evaluateFulfillment(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * POST /api/logistics/quotations/calculate
     * Calculate transparent V1 Fixed-Price transportation quotation with signed token.
     */
    calculateQuotation(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * GET /api/logistics/quotations/:orderId
     * Retrieve immutable quotation snapshot for an order (with optional expired quote recalculation).
     */
    getOrderQuotation(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * GET /api/logistics/worker/earnings
     * Inter-city freight settlement earnings summary for the authenticated delivery worker.
     */
    getWorkerEarnings(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * GET /api/logistics/worker/shipments
     * All assigned, active, and completed inter-city freight shipments for the authenticated delivery worker.
     */
    getWorkerShipments(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * GET /api/logistics/shipments/available
     * Verified truck delivery workers inspect unassigned fixed-price inter-city shipments matching vehicle capability.
     */
    getAvailableShipments(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * POST /api/logistics/shipments/:id/accept
     */
    acceptShipment(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * POST /api/logistics/shipments/:id/reject
     */
    rejectShipment(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * POST /api/logistics/shipments/:id/pickups/:pickupId/confirm
     */
    confirmPickup(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * POST /api/logistics/shipments/:id/milestone
     */
    updateMilestone(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * POST /api/logistics/shipments/:id/incidents
     */
    reportIncident(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * POST /api/logistics/shipments/deliver | /api/logistics/shipments/:id/deliver
     */
    verifyDelivery(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * POST /api/logistics/buyer/orders/:orderId/regenerate-otp
     */
    regenerateDeliveryOtp(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * GET /api/logistics/shipments/:id
     * Resource-level ownership check + role-based PII/OTP sanitization.
     */
    getShipmentDetails(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * GET /api/logistics/buyer/shipment/:orderId
     * Enforces strict buyer ownership (or admin), never exposes other users' OTP or private shipment.
     */
    getBuyerShipment(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * GET /api/logistics/farmer/orders
     * Inter-city farm-gate pickups belonging strictly to the authenticated farmer.
     */
    getFarmerOrders(req: Request, res: Response, next: NextFunction): Promise<void>;
    /**
     * PATCH /api/logistics/farmer/orders/:orderId/confirm-availability
     * Farmer confirms produce readiness & harvest stock availability for pickup scheduling.
     */
    farmerConfirmAvailability(req: Request, res: Response, next: NextFunction): Promise<void>;
    getAdminOverview(_req: Request, res: Response, next: NextFunction): Promise<void>;
    getAdminShipments(req: Request, res: Response, next: NextFunction): Promise<void>;
    adminAssignShipment(req: Request, res: Response, next: NextFunction): Promise<void>;
    adminRescheduleShipment(req: Request, res: Response, next: NextFunction): Promise<void>;
    getConsolidationCandidates(req: Request, res: Response, next: NextFunction): Promise<void>;
    adminEvaluateConsolidation(req: Request, res: Response, next: NextFunction): Promise<void>;
    adminConsolidate(req: Request, res: Response, next: NextFunction): Promise<void>;
    getAdminWorkers(req: Request, res: Response, next: NextFunction): Promise<void>;
    getAdminRates(_req: Request, res: Response, next: NextFunction): Promise<void>;
    saveAdminRate(req: Request, res: Response, next: NextFunction): Promise<void>;
    updateAdminRate(req: Request, res: Response, next: NextFunction): Promise<void>;
    getAdminPolicies(_req: Request, res: Response, next: NextFunction): Promise<void>;
    updateAdminPolicies(req: Request, res: Response, next: NextFunction): Promise<void>;
    getAdminDisputesAndIncidents(_req: Request, res: Response, next: NextFunction): Promise<void>;
    adminResolveDispute(req: Request, res: Response, next: NextFunction): Promise<void>;
    adminResolveIncident(req: Request, res: Response, next: NextFunction): Promise<void>;
    adminSettlePayout(req: Request, res: Response, next: NextFunction): Promise<void>;
    getAdminReports(_req: Request, res: Response, next: NextFunction): Promise<void>;
};
//# sourceMappingURL=logistics.controller.d.ts.map