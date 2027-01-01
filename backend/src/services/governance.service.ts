import { PricingRuleScope, PricingRuleType } from '@prisma/client';
import prisma from '../config/prisma.js';
import cacheService from '../config/redis.js';

// ─── About page content types ─────────────────────────────────────────────────

export interface AboutTeamMember {
  id: string;           // uuid, client-generated
  name: string;
  title: string;        // e.g. "CEO & Co-founder"
  imageUrl: string | null;
  bio?: string | null;
  order: number;        // display order
}

export interface AboutContent {
  headline: string;
  description: string;
  mission: string;
  vision: string;
  heroImageUrl?: string | null;
  teamMembers: AboutTeamMember[];
  updatedAt: string;    // ISO timestamp set by server on each save
}

export const DEFAULT_ABOUT_CONTENT: AboutContent = {
  headline: 'AgriMarket Ethiopia',
  description:
    "Ethiopia's trusted farm-direct marketplace — connecting verified growers with buyers across every region.",
  mission:
    'We eliminate the middleman between Ethiopian farmers and consumers, giving growers fair prices and buyers direct access to the freshest seasonal produce.',
  vision:
    'A future where every Ethiopian family can easily access affordable, farm-fresh food and every farmer has a fair digital marketplace.',
  heroImageUrl: null,
  teamMembers: [],
  updatedAt: new Date().toISOString(),
};

const ABOUT_REDIS_KEY = 'about_content:v1';
const ABOUT_REDIS_TTL = 300; // 5 min

export async function getAboutContent(): Promise<AboutContent> {
  try {
    const cached = await cacheService.get<AboutContent>(ABOUT_REDIS_KEY);
    if (cached) return cached;
  } catch {
    // Redis miss — fall through to DB
  }
  const row = await prisma.platformSettings.findUnique({ where: { id: 'default' } });
  const content =
    row?.aboutContent && typeof row.aboutContent === 'object'
      ? (row.aboutContent as unknown as AboutContent)
      : DEFAULT_ABOUT_CONTENT;
  void cacheService.set(ABOUT_REDIS_KEY, content, ABOUT_REDIS_TTL).catch(() => {});
  return content;
}

export async function updateAboutContent(
  patch: Partial<AboutContent>,
  actorId: string
): Promise<AboutContent> {
  const current = await getAboutContent();
  const next: AboutContent = {
    ...current,
    ...patch,
    teamMembers: patch.teamMembers ?? current.teamMembers,
    updatedAt: new Date().toISOString(),
  };
  await prisma.platformSettings.upsert({
    where: { id: 'default' },
    update: { aboutContent: next as object, updatedById: actorId },
    create: { id: 'default', aboutContent: next as object, updatedById: actorId },
  });
  void cacheService.del(ABOUT_REDIS_KEY).catch(() => {});
  return next;
}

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

export const DEFAULT_SETTINGS: SystemSettingsConfig = {
  platform: {
    name: 'AgriMarket Ethiopia',
    tagline: 'Farmers · Buyers · Better Tomorrow',
    currency: 'ETB',
    supportedLanguages: ['English', 'Amharic', 'Oromiffa'],
    supportContact: '+251 911 22 33 44',
    supportEmail: 'support@agrimarket.et',
    maintenanceMode: false,
  },
  policies: {
    requireFarmerVerification: true,
    requireDriverInspection: true,
    autoCancelUnpaidOrdersMinutes: 120,
    defaultServiceRadiusKm: 35,
  },
  notifications: {
    smsEnabled: true,
    inAppEnabled: true,
    emailEnabled: true,
  },
  limits: {
    localMaxOrderValue: 50000,
    intercityMaxOrderValue: 500000,
    adminApprovalThreshold: 25000,
    dailyCodLimitPerWorker: 15000,
    maxListingsPerUnverifiedFarmer: 5,
  },
};

export function mapDbSettingsToConfig(row: {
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
}): SystemSettingsConfig {
  return {
    platform: {
      name: row.platformName,
      tagline: row.tagline,
      currency: row.currency,
      supportedLanguages: row.supportedLanguages,
      supportContact: row.supportContact,
      supportEmail: row.supportEmail,
      maintenanceMode: row.maintenanceMode,
    },
    policies: {
      requireFarmerVerification: row.requireFarmerVerification,
      requireDriverInspection: row.requireDriverInspection,
      autoCancelUnpaidOrdersMinutes: row.autoCancelUnpaidOrdersMinutes,
      defaultServiceRadiusKm: row.defaultServiceRadiusKm,
    },
    notifications: {
      smsEnabled: row.smsEnabled,
      inAppEnabled: row.inAppEnabled,
      emailEnabled: row.emailEnabled,
    },
    limits: {
      localMaxOrderValue: Number(row.localMaxOrderValue),
      intercityMaxOrderValue: Number(row.intercityMaxOrderValue),
      adminApprovalThreshold: Number(row.adminApprovalThreshold),
      dailyCodLimitPerWorker: Number(row.dailyCodLimitPerWorker),
      maxListingsPerUnverifiedFarmer: row.maxListingsPerUnverifiedFarmer,
    },
  };
}

let cachedSettings: { value: SystemSettingsConfig; expiresAt: number } | null = null;
const SETTINGS_CACHE_TTL_MS = 5000;
const SETTINGS_REDIS_KEY = 'platform_settings:v1';
const SETTINGS_REDIS_TTL_SECONDS = 60;

export function invalidateSettingsCache() {
  cachedSettings = null;
  void cacheService.del(SETTINGS_REDIS_KEY).catch(() => {});
}

export async function getPlatformSettings(): Promise<SystemSettingsConfig> {
  const now = Date.now();
  if (cachedSettings && cachedSettings.expiresAt > now) {
    return cachedSettings.value;
  }

  try {
    const distributedCached = await cacheService.get<SystemSettingsConfig>(SETTINGS_REDIS_KEY);
    if (distributedCached && distributedCached.platform && distributedCached.limits) {
      cachedSettings = { value: distributedCached, expiresAt: now + SETTINGS_CACHE_TTL_MS };
      return distributedCached;
    }

    let row = await prisma.platformSettings.findUnique({ where: { id: 'default' } });
    if (!row) {
      row = await prisma.platformSettings.upsert({
        where: { id: 'default' },
        update: {},
        create: { id: 'default' },
      });
    }
    const config = mapDbSettingsToConfig(row);
    cachedSettings = { value: config, expiresAt: now + SETTINGS_CACHE_TTL_MS };
    await cacheService.set(SETTINGS_REDIS_KEY, config, SETTINGS_REDIS_TTL_SECONDS).catch(() => {});
    return config;
  } catch (err: any) {
    console.warn('[GovernanceService.getPlatformSettings fallback]:', err?.message);
    return DEFAULT_SETTINGS;
  }
}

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
export async function calculateOrderPricingBreakdown(params: {
  items: PricedLineInput[];
  fulfillmentType: 'LOCAL_DELIVERY' | 'INTERCITY_BULK';
  requiresDelivery?: boolean | undefined;
  intercityRouteId?: string | null | undefined;
  intercityTransportFee?: number | undefined;
}): Promise<OrderPricingBreakdown> {
  const {
    items,
    fulfillmentType,
    requiresDelivery = true,
    intercityRouteId,
    intercityTransportFee = 0,
  } = params;
  const productSubtotal = Number(items.reduce((sum, item) => sum + Number(item.subtotal || 0), 0).toFixed(2));

  let activeRules: Array<{
    id: string;
    type: PricingRuleType;
    scope: PricingRuleScope;
    value: any;
    categoryId: string | null;
    marketId: string | null;
    intercityRouteId: string | null;
  }> = [];

  try {
    const now = new Date();
    activeRules = await prisma.pricingRule.findMany({
      where: {
        isActive: true,
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
      },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        type: true,
        scope: true,
        value: true,
        categoryId: true,
        marketId: true,
        intercityRouteId: true,
      },
    });
  } catch (err: any) {
    console.warn('[calculateOrderPricingBreakdown fallback]:', err?.message);
  }

  const appliedRuleIds = new Set<string>();
  const marketIds = new Set(items.map((i) => i.marketId).filter((v): v is string => Boolean(v)));

  const pickBestScopedRule = (
    type: PricingRuleType,
    itemCategoryId?: string | null,
    itemMarketId?: string | null
  ) => {
    const candidates = activeRules.filter((r) => r.type === type);
    if (candidates.length === 0) return null;

    if (intercityRouteId) {
      const routeRule = candidates.find((r) => r.intercityRouteId === intercityRouteId);
      if (routeRule) return routeRule;
    }

    if (itemMarketId) {
      const marketRule = candidates.find((r) => r.scope === 'MARKET' && r.marketId === itemMarketId);
      if (marketRule) return marketRule;
    } else if (marketIds.size > 0) {
      const anyMarketRule = candidates.find((r) => r.scope === 'MARKET' && r.marketId && marketIds.has(r.marketId));
      if (anyMarketRule) return anyMarketRule;
    }

    if (itemCategoryId) {
      const catRule = candidates.find((r) => r.scope === 'CATEGORY' && r.categoryId === itemCategoryId);
      if (catRule) return catRule;
    }

    return candidates.find((r) => r.scope === 'GLOBAL') || null;
  };

  // 1. Platform Commission: precedence per line item (no duplicate commission stacking)
  let platformCommission = 0;
  let effectiveCommissionPct = 5.0;

  const hasPctRule = activeRules.some((r) => r.type === 'COMMISSION_PERCENTAGE');
  if (hasPctRule && items.length > 0) {
    let exactCommission = 0;
    let firstAppliedPct: number | null = null;
    for (const item of items) {
      const rule = pickBestScopedRule('COMMISSION_PERCENTAGE', item.categoryId, item.marketId);
      const pct = rule ? Math.max(0, Math.min(50, Number(rule.value))) : 5.0;
      if (rule) appliedRuleIds.add(rule.id);
      if (firstAppliedPct === null) firstAppliedPct = pct;
      exactCommission += Number(item.subtotal || 0) * (pct / 100);
    }
    platformCommission = Math.round(exactCommission);
    effectiveCommissionPct = firstAppliedPct ?? 5.0;
  } else {
    const flatRule = pickBestScopedRule('FLAT_COMMISSION');
    if (flatRule) {
      appliedRuleIds.add(flatRule.id);
      platformCommission = Number(Number(flatRule.value).toFixed(2));
      effectiveCommissionPct =
        productSubtotal > 0 ? Number(((platformCommission / productSubtotal) * 100).toFixed(2)) : 0;
    } else {
      platformCommission = Math.round(productSubtotal * 0.05);
      effectiveCommissionPct = 5.0;
    }
  }

  // 2. Delivery Fee (0 ETB when buyer selects farm self-pickup / delivery not required)
  let deliveryFee = 0;
  if (requiresDelivery === false) {
    deliveryFee = 0;
  } else if (fulfillmentType === 'INTERCITY_BULK') {
    deliveryFee = Number(intercityTransportFee.toFixed(2));
    if (deliveryFee === 0) {
      const intercityRule = pickBestScopedRule('INTERCITY_FEE');
      if (intercityRule) {
        appliedRuleIds.add(intercityRule.id);
        deliveryFee = Number(Number(intercityRule.value).toFixed(2));
      }
    }
  } else if (items.length > 0) {
    const localBaseRule = pickBestScopedRule('DELIVERY_BASE_FEE');
    if (localBaseRule) {
      appliedRuleIds.add(localBaseRule.id);
      deliveryFee = Number(Number(localBaseRule.value).toFixed(2));
    } else {
      deliveryFee = 50;
    }
  }

  // 3. Optional Tax & Discount Percentages
  const taxRule = pickBestScopedRule('TAX_PERCENTAGE');
  let taxAmount = 0;
  if (taxRule) {
    appliedRuleIds.add(taxRule.id);
    const taxPct = Math.max(0, Math.min(50, Number(taxRule.value)));
    taxAmount = Number(((productSubtotal * taxPct) / 100).toFixed(2));
  }

  const discountRule = pickBestScopedRule('DISCOUNT_PERCENTAGE');
  let discountAmount = 0;
  if (discountRule) {
    appliedRuleIds.add(discountRule.id);
    const discPct = Math.max(0, Math.min(100, Number(discountRule.value)));
    discountAmount = Number(((productSubtotal * discPct) / 100).toFixed(2));
  }

  const totalAmount = Math.max(
    0,
    Number((productSubtotal + deliveryFee + platformCommission + taxAmount - discountAmount).toFixed(2))
  );

  return {
    productSubtotal,
    deliveryFee,
    platformCommission,
    taxAmount,
    discountAmount,
    totalAmount,
    commissionRatePct: effectiveCommissionPct,
    appliedRuleIds: Array.from(appliedRuleIds),
  };
}
