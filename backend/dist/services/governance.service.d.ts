export interface AboutTeamMember {
    id: string;
    name: string;
    title: string;
    imageUrl: string | null;
    bio?: string | null;
    order: number;
}
export interface AboutContent {
    headline: string;
    description: string;
    mission: string;
    vision: string;
    heroImageUrl?: string | null;
    teamMembers: AboutTeamMember[];
    updatedAt: string;
}
export declare const DEFAULT_ABOUT_CONTENT: AboutContent;
export declare function getAboutContent(): Promise<AboutContent>;
export declare function updateAboutContent(patch: Partial<AboutContent>, actorId: string): Promise<AboutContent>;
export interface SystemSettingsConfig {
    platform: {
        name: string;
        tagline: string;
        currency: string;
        supportedLanguages: string[];
        supportContact: string;
        supportEmail: string;
        maintenanceMode: boolean;
    };
    policies: {
        requireFarmerVerification: boolean;
        requireDriverInspection: boolean;
        autoCancelUnpaidOrdersMinutes: number;
        defaultServiceRadiusKm: number;
    };
    notifications: {
        smsEnabled: boolean;
        inAppEnabled: boolean;
        emailEnabled: boolean;
    };
    limits: {
        localMaxOrderValue: number;
        intercityMaxOrderValue: number;
        adminApprovalThreshold: number;
        dailyCodLimitPerWorker: number;
        maxListingsPerUnverifiedFarmer: number;
    };
}
export declare const DEFAULT_SETTINGS: SystemSettingsConfig;
export declare function mapDbSettingsToConfig(row: {
    platformName: string;
    tagline: string;
    currency: string;
    supportedLanguages: string[];
    supportContact: string;
    supportEmail: string;
    maintenanceMode: boolean;
    requireFarmerVerification: boolean;
    requireDriverInspection: boolean;
    autoCancelUnpaidOrdersMinutes: number;
    defaultServiceRadiusKm: number;
    smsEnabled: boolean;
    inAppEnabled: boolean;
    emailEnabled: boolean;
    localMaxOrderValue: any;
    intercityMaxOrderValue: any;
    adminApprovalThreshold: any;
    dailyCodLimitPerWorker: any;
    maxListingsPerUnverifiedFarmer: number;
}): SystemSettingsConfig;
export declare function invalidateSettingsCache(): void;
export declare function getPlatformSettings(): Promise<SystemSettingsConfig>;
export interface PricedLineInput {
    subtotal: number;
    categoryId?: string | null | undefined;
    marketId?: string | null | undefined;
}
export interface OrderPricingBreakdown {
    productSubtotal: number;
    deliveryFee: number;
    platformCommission: number;
    taxAmount: number;
    discountAmount: number;
    totalAmount: number;
    commissionRatePct: number;
    appliedRuleIds: string[];
}
/**
 * Evaluates active SuperAdmin-configured PricingRules against an order without ever
 * altering the farmer's product selling prices. Enforces single-precedence resolution per scope/item
 * to prevent duplicate commission application.
 */
export declare function calculateOrderPricingBreakdown(params: {
    items: PricedLineInput[];
    fulfillmentType: 'LOCAL_DELIVERY' | 'INTERCITY_BULK';
    intercityRouteId?: string | null | undefined;
    intercityTransportFee?: number | undefined;
}): Promise<OrderPricingBreakdown>;
//# sourceMappingURL=governance.service.d.ts.map