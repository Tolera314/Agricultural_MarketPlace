import type { Request, Response, NextFunction } from 'express';
/**
 * Builds an authorized, privacy-safe live tracking snapshot for a deliveryJobId, shipmentId, or orderId.
 * Shared across /api/deliveries/:deliveryId/tracking and /api/buyer/orders/:orderId/tracking.
 */
export declare function buildDeliveryTrackingPayload(deliveryId: string, userId: string, role: string): Promise<{
    deliveryId: string;
    kind: "DELIVERY_JOB";
    orderId: string;
    orderStatus: import("@prisma/client").$Enums.OrderStatus;
    deliveryStatus: import("@prisma/client").$Enums.DeliveryStatus;
    trackingActive: boolean;
    trackingStopped: boolean;
    socketRoom: string;
    pickup: {
        latitude: number;
        longitude: number;
        address: string | null;
    };
    dropoff: {
        latitude: number;
        longitude: number;
        address: string | null;
    };
    courier: {
        id: string;
        name: string;
        phone: string | null;
        vehicleType: string;
        vehiclePlate: string | null;
    } | null;
    workerLocation: any;
    distances: {
        farmerToCustomer: {
            distanceMeters: number;
            distanceKm: number;
            distanceUnit: "km";
            distanceType: "STRAIGHT_LINE";
            method: string;
        };
        workerToPickup: {
            distanceMeters: number;
            distanceKm: number;
            distanceUnit: "km";
            distanceType: "STRAIGHT_LINE";
            method: string;
        } | null;
        workerToCustomer: {
            distanceMeters: number;
            distanceKm: number;
            distanceUnit: "km";
            distanceType: "STRAIGHT_LINE";
            method: string;
        } | null;
    };
    route: import("../services/routing.service.js").RouteCalculationResult;
    events: {
        id: string;
        latitude: number | null;
        longitude: number | null;
        status: import("@prisma/client").$Enums.DeliveryStatus;
        notes: string | null;
        occurredAt: Date;
        jobId: string;
        imageUrl: string | null;
    }[];
    trackingNumber?: never;
    pickups?: never;
} | {
    deliveryId: string;
    kind: "SHIPMENT";
    trackingNumber: string;
    deliveryStatus: import("@prisma/client").$Enums.ShipmentStatus;
    trackingActive: boolean;
    trackingStopped: boolean;
    socketRoom: string;
    pickup: {
        latitude: number;
        longitude: number;
        address: string;
    } | null;
    dropoff: {
        latitude: number;
        longitude: number;
        address: string;
    } | null;
    pickups: {
        id: string;
        createdAt: Date;
        orderId: string | null;
        status: import("@prisma/client").$Enums.ShipmentPickupStatus;
        pickupAddress: string;
        pickupLatitude: number;
        pickupLongitude: number;
        notes: string | null;
        shipmentId: string;
        farmerId: string;
        pickupSequence: number;
        scheduledTime: Date | null;
        actualArrivalTime: Date | null;
        collectedAt: Date | null;
        collectedQuantityKg: number;
        packageCount: number | null;
        cargoCondition: string;
        photoEvidenceUrl: string | null;
        farmerConfirmed: boolean;
        farmerConfirmedAt: Date | null;
    }[];
    courier: {
        id: string;
        name: string;
        phone: string | null;
        vehicleType: import("@prisma/client").$Enums.VehicleType;
        vehiclePlate: string | null;
    } | null;
    workerLocation: any;
    distances: {
        farmerToCustomer: {
            distanceMeters: number;
            distanceKm: number;
            distanceUnit: "km";
            distanceType: "STRAIGHT_LINE";
            method: string;
        } | null;
        workerToPickup: {
            distanceMeters: number;
            distanceKm: number;
            distanceUnit: "km";
            distanceType: "STRAIGHT_LINE";
            method: string;
        } | null;
        workerToCustomer: {
            distanceMeters: number;
            distanceKm: number;
            distanceUnit: "km";
            distanceType: "STRAIGHT_LINE";
            method: string;
        } | null;
    };
    route: import("../services/routing.service.js").RouteCalculationResult | null;
    events: {
        id: string;
        description: string | null;
        latitude: number | null;
        longitude: number | null;
        status: import("@prisma/client").$Enums.ShipmentStatus;
        shipmentId: string;
        occurredAt: Date;
        actorId: string | null;
        title: string;
    }[];
    orderId?: never;
    orderStatus?: never;
}>;
/**
 * GET /api/deliveries/:deliveryId/tracking
 * Authorized live tracking snapshot for buyer, involved farmer, assigned worker, or admin.
 * Strictly hides worker's live GPS once delivery ends or before worker accepts assignment.
 */
export declare function getDeliveryTrackingSnapshot(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/deliveries/:deliveryId/tracking/history
 * Paginated delivery breadcrumb history (role & participant verified).
 */
export declare function getDeliveryTrackingHistory(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/deliveries/:deliveryId/tracking/start
 * Worker or admin explicitly activates active live tracking session for an assigned delivery.
 */
export declare function startDeliveryTracking(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/deliveries/:deliveryId/tracking/stop
 * Stops active live-tracking room broadcasts for a delivery (called on completion, cancellation, or pause).
 */
export declare function stopDeliveryTracking(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
//# sourceMappingURL=delivery.controller.d.ts.map