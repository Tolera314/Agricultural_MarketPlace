/**
 * Agricultural Marketplace Platform - Production-Grade Database Seeder
 * ====================================================================
 * Security & Reliability Standards:
 *  - Environment Safety Guard: Blocks destructive runs in production unless explicitly opted in.
 *  - Secure Credential Management: Configurable passwords via environment variables;
 *    strong bcrypt cost factor (12) used for high cryptographic resilience.
 *  - 100% Idempotent: Every entity uses safe upserts/find-and-update patterns so the script
 *    can be run repeatedly at any time without duplicate key (P2002) or missing relation crashes.
 *  - Complete Relational Graph: Seeds Admins, Farmers, Couriers, Buyers, Cities, Markets,
 *    Delivery Zones, Intercity Routes, Categories, Products, Orders, and Pricing Rules.
 */
export {};
//# sourceMappingURL=seed.d.ts.map