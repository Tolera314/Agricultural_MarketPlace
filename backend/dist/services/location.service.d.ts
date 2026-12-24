import { DeliveryStatus, ShipmentStatus } from '@prisma/client';
export declare const ACTIVE_DELIVERY_JOB_STATUSES: DeliveryStatus[];
export declare const ACTIVE_SHIPMENT_STATUSES: ShipmentStatus[];
export declare function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number;
export declare function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number;
export type FreshnessStatus = 'LIVE' | 'RECENT' | 'STALE' | 'UNAVAILABLE';
export interface LocationFreshness {
    locationAgeSeconds: number | null;
    isStale: boolean;
    isLocationRecent: boolean;
    staleThresholdSeconds: number;
    maxAgeSecondsThreshold: number;
    stalenessStatus: 'RECENT' | 'OUTDATED';
    freshness: FreshnessStatus;
}
export declare function computeFreshness(recordedAt: Date | string | null | undefined, isSharing?: boolean): LocationFreshness;
export interface RawLocationInput {
    latitude?: unknown;
    longitude?: unknown;
    accuracy?: unknown;
    altitude?: unknown;
    heading?: unknown;
    speed?: unknown;
    recordedAt?: unknown;
    capturedAt?: unknown;
    consentGranted?: unknown;
    consentPurpose?: unknown;
    source?: unknown;
    deliveryJobId?: string | undefined;
    shipmentId?: string | undefined;
    strictAccuracy?: boolean | undefined;
    isOfflineReplay?: boolean | undefined;
    rejectSuspiciousMovement?: boolean | undefined;
    recordConsentAudit?: boolean | undefined;
    forcePersist?: boolean | undefined;
    ipAddress?: string | null | undefined;
    userAgent?: string | null | undefined;
}
export interface ValidatedLocationInput {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    altitude: number | null;
    heading: number | null;
    speed: number | null;
    recordedAt: Date;
    source: string;
    consentGranted: boolean;
    consentPurpose: string;
    isLowAccuracy: boolean;
}
export declare function validateLocationInput(raw: RawLocationInput, options?: {
    requireExplicitConsent?: boolean;
    role?: string;
}): ValidatedLocationInput;
export interface CachedLatestLocation {
    userId: string;
    latitude: number;
    longitude: number;
    accuracy: number | null;
    altitude: number | null;
    heading: number | null;
    speed: number | null;
    source: string;
    isSharing: boolean;
    consentGranted: boolean;
    recordedAt: string;
    updatedAt: string;
}
export declare function getLatestLocationCacheKey(userId: string): string;
export declare function getLastBreadcrumbCacheKey(scopeKey: string): string;
export declare class LocationService {
    /**
     * Central ingestion path for GPS/location updates across REST, Socket.IO, and worker lifecycle hooks.
     * Implements Redis-first caching, movement/interval DB write throttling, teleport anomaly detection,
     * worker profile sync, and delivery-scoped breadcrumb persistence.
     */
    updateLiveLocation(userId: string, role: string, raw: RawLocationInput, options?: {
        requireExplicitConsent?: boolean | undefined;
    }): Promise<{
        locationAgeSeconds: number | null;
        isStale: boolean;
        isLocationRecent: boolean;
        staleThresholdSeconds: number;
        maxAgeSecondsThreshold: number;
        stalenessStatus: "RECENT" | "OUTDATED";
        freshness: FreshnessStatus;
        recordId: string | null;
        userId: string;
        latitude: number;
        longitude: number;
        accuracy: number | null;
        altitude: number | null;
        heading: number | null;
        speed: number | null;
        source: string;
        capturedAt: Date;
        recordedAt: Date;
        isLowAccuracy: boolean;
        suspiciousMovement: boolean;
        impliedSpeedKmh: number | null;
        dbPersisted: boolean;
        breadcrumbsRecorded: number;
        activeDeliveryJobIds: string[];
        activeShipmentIds: string[];
        workerProfile: any;
    }>;
    /**
     * Synchronizes queued GPS coordinates captured while offline, in chronological order.
     */
    ingestOfflineBatch(userId: string, role: string, updates: RawLocationInput[]): Promise<{
        total: number;
        accepted: number;
        rejected: number;
        results: {
            index: number;
            ok: boolean;
            reason?: string;
        }[];
        latest: {
            maxAgeSecondsThreshold: number;
            hasConsented: boolean;
            locationAgeSeconds: number | null;
            isStale: boolean;
            isLocationRecent: boolean;
            staleThresholdSeconds: number;
            stalenessStatus: "RECENT" | "OUTDATED";
            freshness: FreshnessStatus;
            latestLocation: {
                latitude: number;
                longitude: number;
                accuracy: number | null;
                altitude: number | null;
                heading: number | null;
                speed: number | null;
                source: string;
                capturedAt: Date;
                isSharing: boolean;
                consentGranted: boolean;
            } | null;
            workerProfile: {
                locationAgeSeconds: number | null;
                isStale: boolean;
                isLocationRecent: boolean;
                staleThresholdSeconds: number;
                maxAgeSecondsThreshold: number;
                stalenessStatus: "RECENT" | "OUTDATED";
                freshness: FreshnessStatus;
                id: string;
                operatingCities: string[];
                availability: import("@prisma/client").$Enums.WorkerAvailability;
                verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                lastLatitude: number | null;
                lastLongitude: number | null;
                lastAccuracy: number | null;
                lastLocationAt: Date | null;
                locationConsentGranted: boolean;
                locationConsentAt: Date | null;
            } | null;
        };
    }>;
    /**
     * Returns current live GPS (Redis-first with PostgreSQL fallback), staleness metrics,
     * and role-specific worker metadata.
     */
    getLatestUserLocation(userId: string, role?: string): Promise<{
        maxAgeSecondsThreshold: number;
        hasConsented: boolean;
        locationAgeSeconds: number | null;
        isStale: boolean;
        isLocationRecent: boolean;
        staleThresholdSeconds: number;
        stalenessStatus: "RECENT" | "OUTDATED";
        freshness: FreshnessStatus;
        latestLocation: {
            latitude: number;
            longitude: number;
            accuracy: number | null;
            altitude: number | null;
            heading: number | null;
            speed: number | null;
            source: string;
            capturedAt: Date;
            isSharing: boolean;
            consentGranted: boolean;
        } | null;
        workerProfile: {
            locationAgeSeconds: number | null;
            isStale: boolean;
            isLocationRecent: boolean;
            staleThresholdSeconds: number;
            maxAgeSecondsThreshold: number;
            stalenessStatus: "RECENT" | "OUTDATED";
            freshness: FreshnessStatus;
            id: string;
            operatingCities: string[];
            availability: import("@prisma/client").$Enums.WorkerAvailability;
            verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
            lastLatitude: number | null;
            lastLongitude: number | null;
            lastAccuracy: number | null;
            lastLocationAt: Date | null;
            locationConsentGranted: boolean;
            locationConsentAt: Date | null;
        } | null;
    }>;
    /**
     * Returns permanent registered addresses separated from live GPS coordinates.
     */
    getRegisteredLocations(userId: string): Promise<{
        registered: {
            farmer: {
                farmName: string;
                region: string | null;
                woreda: string | null;
                farmLatitude: number;
                farmLongitude: number;
                market: {
                    id: string;
                    name: string;
                    latitude: number;
                    longitude: number;
                    cityId: string;
                } | null;
            } | null;
            buyer: {
                preferredDeliveryAddress: string | null;
                preferredLatitude: number | null;
                preferredLongitude: number | null;
            } | null;
            buyerAddresses: {
                id: string;
                createdAt: Date;
                updatedAt: Date;
                city: string;
                latitude: number;
                longitude: number;
                buyerId: string;
                label: string;
                streetAddress: string;
                subcity: string | null;
                isDefault: boolean;
                deliveryNotes: string | null;
            }[];
            worker: {
                operatingCities: string[];
                deliveryZone: {
                    id: string;
                    name: string;
                    latitude: number;
                    longitude: number;
                    radiusKm: number;
                } | null;
                availability: import("@prisma/client").$Enums.WorkerAvailability;
            } | null;
        };
        liveDevice: {
            maxAgeSecondsThreshold: number;
            hasConsented: boolean;
            locationAgeSeconds: number | null;
            isStale: boolean;
            isLocationRecent: boolean;
            staleThresholdSeconds: number;
            stalenessStatus: "RECENT" | "OUTDATED";
            freshness: FreshnessStatus;
            latestLocation: {
                latitude: number;
                longitude: number;
                accuracy: number | null;
                altitude: number | null;
                heading: number | null;
                speed: number | null;
                source: string;
                capturedAt: Date;
                isSharing: boolean;
                consentGranted: boolean;
            } | null;
            workerProfile: {
                locationAgeSeconds: number | null;
                isStale: boolean;
                isLocationRecent: boolean;
                staleThresholdSeconds: number;
                maxAgeSecondsThreshold: number;
                stalenessStatus: "RECENT" | "OUTDATED";
                freshness: FreshnessStatus;
                id: string;
                operatingCities: string[];
                availability: import("@prisma/client").$Enums.WorkerAvailability;
                verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                lastLatitude: number | null;
                lastLongitude: number | null;
                lastAccuracy: number | null;
                lastLocationAt: Date | null;
                locationConsentGranted: boolean;
                locationConsentAt: Date | null;
            } | null;
        };
    }>;
    /**
     * Updates permanent registered farm or buyer delivery coordinates separately from live GPS.
     */
    updateRegisteredLocation(userId: string, role: string, input: {
        latitude: unknown;
        longitude: unknown;
        addressLabel?: string | undefined;
        region?: string | undefined;
        woreda?: string | undefined;
    }): Promise<{
        role: string;
        registeredLocation: {
            id: string;
            woreda: string | null;
            farmName: string;
            farmLatitude: number;
            farmLongitude: number;
            region: string | null;
        };
    } | {
        role: string;
        registeredLocation: {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            userId: string;
            preferredDeliveryAddress: string | null;
            preferredLatitude: number | null;
            preferredLongitude: number | null;
        };
    }>;
    /**
     * Revokes consent, stops sharing, clears worker live GPS fields, and evicts Redis cache.
     */
    revokeConsent(userId: string): Promise<{
        revokedRecordsCount: number;
    }>;
    /**
     * Returns paginated location breadcrumb history strictly scoped to a DeliveryJob or Shipment,
     * verifying participant or administrative authorization.
     */
    getDeliveryHistory(deliveryId: string, viewerId: string, viewerRole: string, pagination?: {
        page?: number;
        limit?: number;
    }): Promise<{
        deliveryId: string;
        kind: string;
        status: "UNASSIGNED" | "BROADCASTING" | "ASSIGNED" | "HEADING_TO_PICKUP" | "PICKED_UP" | "EN_ROUTE" | "DELIVERED" | "FAILED" | "CANCELLED" | "REQUESTED" | "QUOTATION_PENDING" | "AWAITING_APPROVAL" | "SCHEDULED" | "PICKUP_IN_PROGRESS" | "LOADING" | "READY_FOR_DISPATCH" | "IN_TRANSIT" | "ARRIVED" | "UNLOADING" | "PARTIALLY_DELIVERED";
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        history: {
            id: string;
            latitude: number;
            longitude: number;
            accuracy: number | null;
            heading: number | null;
            speed: number | null;
            recordedAt: Date;
            deliveryWorkerId: string;
        }[];
    }>;
    /**
     * Purges expired route breadcrumb records older than configured retention days.
     */
    purgeExpiredHistory(retentionDays?: number): Promise<{
        deletedCount: number;
    }>;
    /**
     * Administrative audit listing of consent location records.
     */
    getAdminLocationRecords(page?: number, limit?: number, filters?: {
        role?: string | undefined;
        isRevoked?: string | undefined;
    }): Promise<{
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        records: {
            id: string;
            userId: string;
            user: {
                id: string;
                email: string | null;
                phone: string | null;
                fullName: string;
                role: import("@prisma/client").$Enums.Role;
            };
            coordinates: {
                latitude: number;
                longitude: number;
                accuracy: number | null;
            };
            consent: {
                granted: boolean;
                purpose: string;
                version: string;
                isRevoked: boolean;
                revokedAt: Date | null;
            };
            capturedAt: Date;
            createdAt: Date;
            freshness: LocationFreshness;
        }[];
    }>;
    /**
     * Authorized Admin/SuperAdmin operational fleet monitoring snapshot:
     * active deliveries, active shipments, and verified workers' operational GPS health.
     */
    getAdminFleetOverview(): Promise<{
        summary: {
            totalVerifiedWorkers: number;
            activeWorkers: number;
            staleSignalWorkers: number;
            activeDeliveryJobs: number;
            activeShipments: number;
        };
        workers: {
            locationAgeSeconds: number | null;
            isStale: boolean;
            isLocationRecent: boolean;
            staleThresholdSeconds: number;
            maxAgeSecondsThreshold: number;
            stalenessStatus: "RECENT" | "OUTDATED";
            freshness: FreshnessStatus;
            id: string;
            userId: string;
            fullName: string;
            phone: string | null;
            isActive: boolean;
            vehicleType: import("@prisma/client").$Enums.VehicleType;
            availability: import("@prisma/client").$Enums.WorkerAvailability;
            operatingCities: string[];
            deliveryZone: {
                id: string;
                name: string;
                latitude: number;
                longitude: number;
            } | null;
            latitude: number | null;
            longitude: number | null;
            accuracy: number | null;
            recordedAt: Date | null;
        }[];
        activeJobs: ({
            order: {
                id: string;
                status: import("@prisma/client").$Enums.OrderStatus;
                buyer: {
                    id: string;
                    fullName: string;
                };
                deliveryAddress: string;
                deliveryLatitude: number;
                deliveryLongitude: number;
            };
            worker: {
                id: string;
                phone: string | null;
                fullName: string;
            } | null;
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            orderId: string;
            assignedWorker: string | null;
            status: import("@prisma/client").$Enums.DeliveryStatus;
            pickupAddress: string | null;
            pickupLatitude: number;
            pickupLongitude: number;
            dropoffAddress: string | null;
            dropoffLatitude: number;
            dropoffLongitude: number;
            requiredVehicleType: import("@prisma/client").$Enums.VehicleType | null;
            requiredCapacityKg: number | null;
            broadcastRadiusKm: number;
            offerExpirySeconds: number;
            acceptedAt: Date | null;
            pickedUpAt: Date | null;
            deliveredAt: Date | null;
            failedAt: Date | null;
            proofOfDeliveryUrl: string | null;
            proofOfDeliveryPublicId: string | null;
            cashCollected: import("@prisma/client-runtime-utils").Decimal | null;
        })[];
        activeShipments: ({
            worker: {
                id: string;
                phone: string | null;
                fullName: string;
            } | null;
            pickups: {
                id: string;
                status: import("@prisma/client").$Enums.ShipmentPickupStatus;
                pickupAddress: string;
                pickupLatitude: number;
                pickupLongitude: number;
            }[];
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            status: import("@prisma/client").$Enums.ShipmentStatus;
            trackingNumber: string;
            originCityId: string | null;
            destinationCityId: string | null;
            originCityName: string | null;
            destinationCityName: string | null;
            originMarketId: string | null;
            destinationMarketId: string | null;
            requiredCategory: import("@prisma/client").$Enums.VehicleCategory;
            requiresColdChain: boolean;
            allocationStrategy: import("@prisma/client").$Enums.AllocationStrategy;
            totalCargoWeightKg: number;
            totalCargoVolumeM3: number;
            totalTransportCost: import("@prisma/client-runtime-utils").Decimal;
            scheduledPickupDate: Date | null;
            actualPickupDate: Date | null;
            estimatedArrivalDate: Date | null;
            actualDeliveryDate: Date | null;
            assignedWorkerId: string | null;
            notes: string | null;
        })[];
    }>;
}
export declare const locationService: LocationService;
export default locationService;
//# sourceMappingURL=location.service.d.ts.map