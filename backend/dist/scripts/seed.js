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
import bcrypt from 'bcryptjs';
import prisma from '../config/prisma.js';
// ============================================================================
// 1. SECURITY & CONFIGURATION GUARDS
// ============================================================================
const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PROD = NODE_ENV === 'production';
const ALLOW_PROD_SEED = process.env.ALLOW_PRODUCTION_SEED === 'true';
if (IS_PROD && !ALLOW_PROD_SEED) {
    console.error('\n🛑 SECURITY ABORT: Seeding is blocked in production environments.');
    console.error('To override for a verified bootstrap, set ALLOW_PRODUCTION_SEED=true.\n');
    process.exit(1);
}
// Credentials must be explicitly provided via environment (never hardcoded or printed)
const ADMIN_PASSWORD = (process.env.SEED_ADMIN_PASSWORD || '').trim();
const USER_PASSWORD = (process.env.SEED_USER_PASSWORD || '').trim();
const BCRYPT_ROUNDS = 12;
if (ADMIN_PASSWORD.length < 10 || USER_PASSWORD.length < 10) {
    console.error('\n🛑 SEED CONFIG ERROR: SEED_ADMIN_PASSWORD and SEED_USER_PASSWORD env vars (>= 10 chars) are required.');
    console.error('Example: SEED_ADMIN_PASSWORD=... SEED_USER_PASSWORD=... npm run seed\n');
    process.exit(1);
}
async function seed() {
    console.log('\n🌱 =======================================================');
    console.log('   AgriMarket Platform - Database Seeding Pipeline');
    console.log(`   Environment: ${NODE_ENV.toUpperCase()} | Bcrypt Rounds: ${BCRYPT_ROUNDS}`);
    console.log('   =======================================================\n');
    const startTime = Date.now();
    console.log('🔐 Generating cryptographically secure credential hashes...');
    const [adminPasswordHash, userPasswordHash] = await Promise.all([
        bcrypt.hash(ADMIN_PASSWORD, BCRYPT_ROUNDS),
        bcrypt.hash(USER_PASSWORD, BCRYPT_ROUNDS),
    ]);
    // ============================================================================
    // 2. GEOGRAPHIC FOUNDATION: CITIES & REGIONS
    // ============================================================================
    console.log('\n📍 [1/9] Initializing Ethiopian Cities & Regional Centers...');
    const citiesData = [
        { name: 'Addis Ababa', regionName: 'Addis Ababa', countryCode: 'ET', latitude: 9.0108, longitude: 38.7613 },
        { name: 'Bahir Dar', regionName: 'Amhara', countryCode: 'ET', latitude: 11.5936, longitude: 37.3908 },
        { name: 'Jimma', regionName: 'Oromia', countryCode: 'ET', latitude: 7.6734, longitude: 36.8344 },
        { name: 'Hawassa', regionName: 'Sidama', countryCode: 'ET', latitude: 7.0621, longitude: 38.4764 },
        { name: 'Adama', regionName: 'Oromia', countryCode: 'ET', latitude: 8.5414, longitude: 39.2689 },
        { name: 'Mekelle', regionName: 'Tigray', countryCode: 'ET', latitude: 13.4967, longitude: 39.4753 },
        { name: 'Dire Dawa', regionName: 'Dire Dawa', countryCode: 'ET', latitude: 9.6009, longitude: 41.8501 },
    ];
    const cityMap = new Map();
    for (const c of citiesData) {
        const city = await prisma.city.upsert({
            where: { name: c.name },
            update: {
                regionName: c.regionName,
                latitude: c.latitude,
                longitude: c.longitude,
                countryCode: c.countryCode,
                isActive: true,
            },
            create: c,
        });
        cityMap.set(c.name, city.id);
    }
    console.log(`   ✅ ${citiesData.length} Cities verified.`);
    // ============================================================================
    // 3. PHYSICAL HUBS & REGIONAL MARKETS
    // ============================================================================
    console.log('\n🏬 [2/9] Initializing Agricultural Markets & Trading Hubs...');
    const marketsData = [
        { name: 'Addis Ababa Merkato Grain Market', cityName: 'Addis Ababa', latitude: 9.0305, longitude: 38.7400, radius: 40 },
        { name: 'Addis Ababa Kera Livestock & Produce Depot', cityName: 'Addis Ababa', latitude: 8.9880, longitude: 38.7490, radius: 30 },
        { name: 'Bahir Dar Central Produce Market', cityName: 'Bahir Dar', latitude: 11.5950, longitude: 37.3880, radius: 35 },
        { name: 'Jimma Coffee & Agricultural Depot', cityName: 'Jimma', latitude: 7.6750, longitude: 36.8360, radius: 45 },
        { name: 'Hawassa Lake Basin Produce Hub', cityName: 'Hawassa', latitude: 7.0600, longitude: 38.4800, radius: 30 },
        { name: 'Adama Express Logistics Market', cityName: 'Adama', latitude: 8.5400, longitude: 39.2700, radius: 35 },
    ];
    const marketMap = new Map();
    for (const m of marketsData) {
        const cityId = cityMap.get(m.cityName);
        const existing = await prisma.market.findFirst({ where: { name: m.name, cityId } });
        if (existing) {
            await prisma.market.update({
                where: { id: existing.id },
                data: { latitude: m.latitude, longitude: m.longitude, serviceRadiusKm: m.radius, isActive: true },
            });
            marketMap.set(m.name, existing.id);
        }
        else {
            const created = await prisma.market.create({
                data: {
                    name: m.name,
                    cityId,
                    latitude: m.latitude,
                    longitude: m.longitude,
                    serviceRadiusKm: m.radius,
                    isActive: true,
                },
            });
            marketMap.set(m.name, created.id);
        }
    }
    console.log(`   ✅ ${marketsData.length} Agricultural Markets verified.`);
    // ============================================================================
    // 4. DELIVERY ZONES (Solving foreign key constraints for delivery couriers)
    // ============================================================================
    console.log('\n🚚 [3/9] Initializing Last-Mile Delivery Zones...');
    const addisCityId = cityMap.get('Addis Ababa');
    const hawassaCityId = cityMap.get('Hawassa');
    const bahirDarCityId = cityMap.get('Bahir Dar');
    const deliveryZonesData = [
        {
            name: 'Addis Ababa Central & Merkato Zone',
            cityId: addisCityId,
            marketId: marketMap.get('Addis Ababa Merkato Grain Market'),
            description: 'Central commercial and wholesale agricultural distribution sector',
            latitude: 9.0305,
            longitude: 38.7400,
            radiusKm: 15.0,
        },
        {
            name: 'Bole & Beshale Residential Express Zone',
            cityId: addisCityId,
            marketId: marketMap.get('Addis Ababa Kera Livestock & Produce Depot'),
            description: 'High-density urban residential consumer delivery zone',
            latitude: 9.0020,
            longitude: 38.7880,
            radiusKm: 18.0,
        },
        {
            name: 'Hawassa Urban & Lake Basin Hub',
            cityId: hawassaCityId,
            marketId: marketMap.get('Hawassa Lake Basin Produce Hub'),
            description: 'Southern region fruit, vegetable, and fish logistics sector',
            latitude: 7.0600,
            longitude: 38.4800,
            radiusKm: 20.0,
        },
        {
            name: 'Bahir Dar Lakeside Trade Sector',
            cityId: bahirDarCityId,
            marketId: marketMap.get('Bahir Dar Central Produce Market'),
            description: 'Northern agricultural produce trading zone',
            latitude: 11.5950,
            longitude: 37.3880,
            radiusKm: 20.0,
        },
    ];
    const zoneMap = new Map();
    for (const z of deliveryZonesData) {
        const existing = await prisma.deliveryZone.findFirst({ where: { name: z.name, cityId: z.cityId } });
        const marketId = z.marketId ?? null;
        if (existing) {
            await prisma.deliveryZone.update({
                where: { id: existing.id },
                data: {
                    marketId,
                    description: z.description,
                    latitude: z.latitude,
                    longitude: z.longitude,
                    radiusKm: z.radiusKm,
                    isActive: true,
                },
            });
            zoneMap.set(z.name, existing.id);
        }
        else {
            const created = await prisma.deliveryZone.create({
                data: {
                    name: z.name,
                    cityId: z.cityId,
                    marketId,
                    description: z.description,
                    latitude: z.latitude,
                    longitude: z.longitude,
                    radiusKm: z.radiusKm,
                    isActive: true,
                },
            });
            zoneMap.set(z.name, created.id);
        }
    }
    console.log(`   ✅ ${deliveryZonesData.length} Delivery Zones verified.`);
    // ============================================================================
    // 5. INTERCITY TRADE CORRIDORS & LOGISTICS ROUTES
    // ============================================================================
    console.log('\n🛣️  [4/9] Initializing Intercity Logistics Corridors...');
    const addisMarketId = marketMap.get('Addis Ababa Merkato Grain Market');
    const bahirDarMarketId = marketMap.get('Bahir Dar Central Produce Market');
    const jimmaMarketId = marketMap.get('Jimma Coffee & Agricultural Depot');
    const hawassaMarketId = marketMap.get('Hawassa Lake Basin Produce Hub');
    const adamaMarketId = marketMap.get('Adama Express Logistics Market');
    const routesConfig = [
        {
            originCityId: cityMap.get('Bahir Dar'),
            destCityId: cityMap.get('Addis Ababa'),
            originMarketId: bahirDarMarketId,
            destMarketId: addisMarketId,
            transitDays: 2,
            requiresApproval: true,
            minTransaction: 2000,
        },
        {
            originCityId: cityMap.get('Jimma'),
            destCityId: cityMap.get('Addis Ababa'),
            originMarketId: jimmaMarketId,
            destMarketId: addisMarketId,
            transitDays: 2,
            requiresApproval: true,
            minTransaction: 3000,
        },
        {
            originCityId: cityMap.get('Hawassa'),
            destCityId: cityMap.get('Addis Ababa'),
            originMarketId: hawassaMarketId,
            destMarketId: addisMarketId,
            transitDays: 1,
            requiresApproval: true,
            minTransaction: 1500,
        },
        {
            originCityId: cityMap.get('Adama'),
            destCityId: cityMap.get('Addis Ababa'),
            originMarketId: adamaMarketId,
            destMarketId: addisMarketId,
            transitDays: 1,
            requiresApproval: false,
            minTransaction: 500,
        },
    ];
    const routeMap = new Map();
    for (const rc of routesConfig) {
        const route = await prisma.intercityRoute.upsert({
            where: {
                originMarketId_destinationMarketId: {
                    originMarketId: rc.originMarketId,
                    destinationMarketId: rc.destMarketId,
                },
            },
            update: {
                originCityId: rc.originCityId,
                destinationCityId: rc.destCityId,
                requiresApproval: rc.requiresApproval,
                estimatedTransitDays: rc.transitDays,
                minTransactionLimit: rc.minTransaction,
                status: 'ACTIVE',
            },
            create: {
                originCityId: rc.originCityId,
                destinationCityId: rc.destCityId,
                originMarketId: rc.originMarketId,
                destinationMarketId: rc.destMarketId,
                requiresApproval: rc.requiresApproval,
                estimatedTransitDays: rc.transitDays,
                minTransactionLimit: rc.minTransaction,
                status: 'ACTIVE',
            },
        });
        routeMap.set(`${rc.originMarketId}->${rc.destMarketId}`, route.id);
    }
    console.log(`   ✅ ${routesConfig.length} Intercity Logistics Routes verified.`);
    // ============================================================================
    // 6. PRODUCT CATEGORIES & TAXONOMY
    // ============================================================================
    console.log('\n🌾 [5/9] Initializing Agricultural Categories...');
    const categoriesData = [
        {
            name: 'Vegetables',
            slug: 'vegetables',
            description: 'Fresh farm-grown highland and lowland vegetables',
            iconUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530997/agrimarket/categories/seed_vegetables.jpg',
        },
        {
            name: 'Fruits',
            slug: 'fruits',
            description: 'Sun-ripened orchard and citrus fruits',
            iconUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530992/agrimarket/categories/seed_fruits.jpg',
        },
        {
            name: 'Grains & Cereals',
            slug: 'grains-cereals',
            description: 'Ethiopian teff, wheat, barley, maize, and pulses',
            iconUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530993/agrimarket/categories/seed_grains_cereals.jpg',
        },
        {
            name: 'Coffee & Spices',
            slug: 'coffee-spices',
            description: 'Ethiopian specialty coffees, berbere, ginger, and cardamom',
            iconUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530992/agrimarket/categories/seed_coffee_spices.jpg',
        },
        {
            name: 'Livestock & Dairy',
            slug: 'livestock-dairy',
            description: 'Livestock, poultry, honey, and fresh farm dairy',
            iconUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530995/agrimarket/categories/seed_livestock_dairy.jpg',
        },
        {
            name: 'Seeds & Farm Inputs',
            slug: 'seeds-inputs',
            description: 'Certified hybrid and organic agricultural seeds and organic fertilizers',
            iconUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530996/agrimarket/categories/seed_seeds_inputs.jpg',
        },
    ];
    const catMap = new Map();
    for (const cat of categoriesData) {
        const category = await prisma.category.upsert({
            where: { slug: cat.slug },
            update: { name: cat.name, description: cat.description, iconUrl: cat.iconUrl },
            create: cat,
        });
        catMap.set(cat.slug, category.id);
    }
    console.log(`   ✅ ${categoriesData.length} Product Categories verified.`);
    // ============================================================================
    // 7. PLATFORM ACTORS & ROLE ACCOUNTS
    // ============================================================================
    console.log('\n👥 [6/9] Initializing Platform Users & Authoritative Roles...');
    // Helper for idempotent user + profile upsert
    async function upsertUserWithProfile(config) {
        let user = await prisma.user.findFirst({
            where: {
                OR: [{ phone: config.phone }, { email: config.email }],
            },
        });
        if (!user) {
            user = await prisma.user.create({
                data: {
                    fullName: config.fullName,
                    phone: config.phone,
                    email: config.email,
                    passwordHash: config.passwordHash,
                    role: config.role,
                    isActive: true,
                    isVerified: config.isVerified,
                    onboardingStatus: config.onboardingStatus,
                },
            });
        }
        else {
            user = await prisma.user.update({
                where: { id: user.id },
                data: {
                    fullName: config.fullName,
                    role: config.role,
                    isVerified: config.isVerified,
                    onboardingStatus: config.onboardingStatus,
                    isActive: true,
                },
            });
        }
        // Upsert UserProfile
        if (config.userProfile) {
            await prisma.userProfile.upsert({
                where: { userId: user.id },
                update: config.userProfile,
                create: { userId: user.id, ...config.userProfile },
            });
        }
        // Upsert FarmerProfile
        let farmerProfileRecord = null;
        if (config.farmerProfile) {
            farmerProfileRecord = await prisma.farmerProfile.upsert({
                where: { userId: user.id },
                update: config.farmerProfile,
                create: { userId: user.id, ...config.farmerProfile },
            });
        }
        // Upsert DeliveryProfile
        let deliveryProfileRecord = null;
        if (config.deliveryProfile) {
            deliveryProfileRecord = await prisma.deliveryWorkerProfile.upsert({
                where: { userId: user.id },
                update: config.deliveryProfile,
                create: { userId: user.id, ...config.deliveryProfile },
            });
        }
        // Upsert BuyerProfile
        let buyerProfileRecord = null;
        if (config.buyerProfile) {
            buyerProfileRecord = await prisma.buyerProfile.upsert({
                where: { userId: user.id },
                update: config.buyerProfile,
                create: { userId: user.id, ...config.buyerProfile },
            });
        }
        return { user, farmerProfile: farmerProfileRecord, deliveryProfile: deliveryProfileRecord, buyerProfile: buyerProfileRecord };
    }
    // --- SuperAdmin ---
    const { user: superAdmin } = await upsertUserWithProfile({
        fullName: 'Selamawit Assefa',
        phone: '+251911223344',
        email: 'admin@agrimarket.et',
        role: 'SUPERADMIN',
        isVerified: true,
        onboardingStatus: 'COMPLETED',
        passwordHash: adminPasswordHash,
        userProfile: {
            avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798531001/agrimarket/avatars/seed_avatar_selamawit_hd.jpg',
            bio: 'Chief Agricultural Marketplace Administrator',
        },
    });
    console.log('   ✅ SuperAdmin: Selamawit Assefa (+251911223344)');
    // --- Operational Admin ---
    const { user: opsAdmin } = await upsertUserWithProfile({
        fullName: 'Bereket Tilahun',
        phone: '+251911334455',
        email: 'ops@agrimarket.et',
        role: 'ADMIN',
        isVerified: true,
        onboardingStatus: 'COMPLETED',
        passwordHash: adminPasswordHash,
        userProfile: {
            avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798575210/agrimarket/avatars/wup8i6q6zu5z8r4q1p8i.png',
            bio: 'Marketplace Operations & Verification Lead',
        },
    });
    console.log('   ✅ Operations Admin: Bereket Tilahun (+251911334455)');
    // --- Verified Farmers ---
    const centralZoneId = zoneMap.get('Addis Ababa Central & Merkato Zone');
    const { user: abebeUser, farmerProfile: abebeProfile } = await upsertUserWithProfile({
        fullName: 'Abebe Tadesse',
        phone: '+251911445566',
        email: 'abebe.farm@agrimarket.et',
        role: 'FARMER',
        isVerified: true,
        onboardingStatus: 'COMPLETED',
        passwordHash: userPasswordHash,
        userProfile: {
            avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798531002/agrimarket/avatars/seed_avatar_abebe_hd.jpg',
            bio: 'Third generation organic highland vegetable and cereal farmer',
        },
        farmerProfile: {
            farmName: 'Sheger Fresh Valley Farm',
            farmDescription: 'Premium organic red tomatoes, highland potatoes, and seasonal onions',
            region: 'Bishoftu, Oromia',
            farmLatitude: 9.0200,
            farmLongitude: 38.7500,
            isOrganic: true,
            verificationStatus: 'VERIFIED',
            verificationNote: 'Land certificate and Fayda National ID verified by Ministry of Agriculture depot.',
            marketId: addisMarketId,
            verificationDocuments: {
                identityType: 'National Fayda ID',
                identityNumber: 'FIN-1029384756',
                preferredMarket: 'addis-central-hub',
            },
        },
    });
    const { user: mekonnenUser, farmerProfile: mekonnenProfile } = await upsertUserWithProfile({
        fullName: 'Mekonnen Birhanu',
        phone: '+251911889900',
        email: 'mekonnen.coffee@agrimarket.et',
        role: 'FARMER',
        isVerified: true,
        onboardingStatus: 'COMPLETED',
        passwordHash: userPasswordHash,
        userProfile: {
            avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798531003/agrimarket/avatars/seed_avatar_mekonnen_hd.jpg',
            bio: 'Jimma Highland Rainforest Certified Specialty Arabica Coffee Grower',
        },
        farmerProfile: {
            farmName: 'Kaffa Forest Specialty Coffee Estate',
            farmDescription: 'Single-origin organic washed and natural shade-grown Arabica coffees',
            region: 'Jimma, Oromia',
            farmLatitude: 7.6700,
            farmLongitude: 36.8300,
            isOrganic: true,
            verificationStatus: 'VERIFIED',
            marketId: jimmaMarketId,
        },
    });
    const { user: almazUser, farmerProfile: almazProfile } = await upsertUserWithProfile({
        fullName: 'Almaz Ayana',
        phone: '+251912345678',
        email: 'almaz.sidama@agrimarket.et',
        role: 'FARMER',
        isVerified: true,
        onboardingStatus: 'COMPLETED',
        passwordHash: userPasswordHash,
        userProfile: {
            avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798635480/agrimarket/avatars/seed_avatar_almaz_hd.jpg',
            bio: 'Sidama Basin fresh fruit orchardist and sweet bell pepper producer',
        },
        farmerProfile: {
            farmName: 'Lake Hawassa Green Oasis',
            farmDescription: 'Irrigated horticultural produce, sweet peppers, papayas, and avocado orchards',
            region: 'Hawassa, Sidama',
            farmLatitude: 7.0580,
            farmLongitude: 38.4750,
            isOrganic: true,
            verificationStatus: 'VERIFIED',
            marketId: hawassaMarketId,
        },
    });
    // --- Pending Farmer (For verification workflow testing in admin panel) ---
    const { user: dawitUser } = await upsertUserWithProfile({
        fullName: 'Dawit Kebede',
        phone: '+251911778899',
        email: 'dawit.kebede@agrimarket.et',
        role: 'FARMER',
        isVerified: false,
        onboardingStatus: 'PENDING_VERIFICATION',
        passwordHash: userPasswordHash,
        userProfile: {
            bio: 'Highland seed potato and garlic producer in Amhara Lake Tana Basin',
        },
        farmerProfile: {
            farmName: 'Kebede Highland Farms',
            farmDescription: 'Specialty organic seed potatoes and legumes',
            farmLatitude: 11.5900,
            farmLongitude: 37.3800,
            isOrganic: true,
            verificationStatus: 'PENDING',
            verificationNote: 'National ID and Agricultural Cooperative License submitted for administrator review.',
            marketId: bahirDarMarketId,
            verificationDocuments: {
                identityType: 'Kebele ID',
                identityNumber: 'KB-AMH-882190',
                submittedAt: new Date().toISOString(),
            },
        },
    });
    console.log('   ✅ Farmers verified (Abebe, Mekonnen, Almaz) + Pending Farmer (Dawit).');
    // --- Verified Delivery Workers (Couriers) ---
    const { user: haileUser } = await upsertUserWithProfile({
        fullName: 'Haile Gebre',
        phone: '+251911667788',
        email: 'haile.delivery@agrimarket.et',
        role: 'DELIVERY_WORKER',
        isVerified: true,
        onboardingStatus: 'COMPLETED',
        passwordHash: userPasswordHash,
        userProfile: {
            avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798635482/agrimarket/avatars/seed_avatar_haile_hd.jpg',
            bio: 'Verified Addis Ababa & regional rapid produce delivery partner',
        },
        deliveryProfile: {
            vehicleType: 'MOTORCYCLE',
            vehiclePlate: 'AA-3-54921',
            vehicleCapacityKg: 80,
            availability: 'ONLINE',
            verificationStatus: 'VERIFIED',
            lastLatitude: 9.0150,
            lastLongitude: 38.7600,
            deliveryZoneId: centralZoneId,
            verificationDocuments: {
                driverLicense: 'DL-ET-992100',
                licensePlate: 'AA-3-54921',
                preferredZone: 'zone-addis-central',
            },
        },
    });
    const { user: tarikuUser } = await upsertUserWithProfile({
        fullName: 'Tariku Desta',
        phone: '+251911556677',
        email: 'tariku.transit@agrimarket.et',
        role: 'DELIVERY_WORKER',
        isVerified: true,
        onboardingStatus: 'COMPLETED',
        passwordHash: userPasswordHash,
        deliveryProfile: {
            vehicleType: 'PICKUP_TRUCK',
            vehiclePlate: 'ET-4-88231',
            vehicleCapacityKg: 1500,
            availability: 'ONLINE',
            verificationStatus: 'VERIFIED',
            lastLatitude: 9.0250,
            lastLongitude: 38.7450,
            deliveryZoneId: centralZoneId,
        },
    });
    const { user: martaUser } = await upsertUserWithProfile({
        fullName: 'Marta Worku',
        phone: '+251911998877',
        email: 'marta.courier@agrimarket.et',
        role: 'DELIVERY_WORKER',
        isVerified: true,
        onboardingStatus: 'COMPLETED',
        passwordHash: userPasswordHash,
        deliveryProfile: {
            vehicleType: 'THREE_WHEELER',
            vehiclePlate: 'AA-2-12345',
            vehicleCapacityKg: 250,
            availability: 'ONLINE',
            verificationStatus: 'VERIFIED',
            lastLatitude: 9.0050,
            lastLongitude: 38.7750,
            deliveryZoneId: zoneMap.get('Bole & Beshale Residential Express Zone'),
        },
    });
    // --- Pending Delivery Courier (For admin review dashboard) ---
    const { user: chalaUser } = await upsertUserWithProfile({
        fullName: 'Chala Gutu',
        phone: '+251913456789',
        email: 'chala.gutu@agrimarket.et',
        role: 'DELIVERY_WORKER',
        isVerified: false,
        onboardingStatus: 'PENDING_VERIFICATION',
        passwordHash: userPasswordHash,
        deliveryProfile: {
            vehicleType: 'BICYCLE',
            vehicleCapacityKg: 30,
            availability: 'OFFLINE',
            verificationStatus: 'PENDING',
            lastLatitude: 9.0200,
            lastLongitude: 38.7500,
            deliveryZoneId: centralZoneId,
            verificationDocuments: {
                identityType: 'Kebele ID',
                identityNumber: 'KB-ET-771122',
                submittedAt: new Date().toISOString(),
            },
        },
    });
    console.log('   ✅ Couriers verified (Haile, Tariku, Marta) + Pending Courier (Chala).');
    // --- Verified Buyers ---
    const { user: buyer1 } = await upsertUserWithProfile({
        fullName: 'Kidist Haile',
        phone: '+251922334455',
        email: 'kidist.buyer@gmail.com',
        role: 'BUYER',
        isVerified: true,
        onboardingStatus: 'COMPLETED',
        passwordHash: userPasswordHash,
        userProfile: {
            avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798635479/agrimarket/avatars/seed_avatar_kidist_hd.jpg',
            bio: 'Addis Ababa fresh family & retail kitchen produce buyer',
        },
        buyerProfile: {
            preferredDeliveryAddress: 'Bole Medhanealem, Addis Ababa',
            preferredLatitude: 8.9954,
            preferredLongitude: 38.7892,
        },
    });
    const { user: buyer2 } = await upsertUserWithProfile({
        fullName: 'Solomon Bekele',
        phone: '+251933445566',
        email: 'solomon.bekele@outlook.com',
        role: 'BUYER',
        isVerified: true,
        onboardingStatus: 'COMPLETED',
        passwordHash: userPasswordHash,
        userProfile: {
            avatarUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798635480/agrimarket/avatars/seed_avatar_solomon_hd.jpg',
            bio: 'Commercial hospitality & wholesale produce procurement lead',
        },
        buyerProfile: {
            preferredDeliveryAddress: 'Kazanchis Commercial District, Addis Ababa',
            preferredLatitude: 9.0190,
            preferredLongitude: 38.7680,
        },
    });
    console.log('   ✅ Buyers verified (Kidist Haile, Solomon Bekele).');
    // ============================================================================
    // 8. PRODUCT LISTINGS (Catalog with realistic inventory)
    // ============================================================================
    console.log('\n📦 [7/9] Initializing Product Catalog & Farm Listings...');
    const productsConfig = [
        {
            name: 'Fresh Red Tomatoes',
            farmerId: abebeUser.id,
            farmerProfileId: abebeProfile.id,
            categoryId: catMap.get('vegetables'),
            pricePerUnit: 60,
            unit: 'kg',
            stockQuantity: 450,
            qualityGrade: 'A',
            intercityEligible: true,
            images: ['https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530998/agrimarket/products/seed_tomatoes.jpg'],
            description: 'Vine-ripened organic red tomatoes harvested fresh daily in Bishoftu highland valley.',
        },
        {
            name: 'Highland Potatoes',
            farmerId: abebeUser.id,
            farmerProfileId: abebeProfile.id,
            categoryId: catMap.get('vegetables'),
            pricePerUnit: 56,
            unit: 'kg',
            stockQuantity: 800,
            qualityGrade: 'A',
            intercityEligible: true,
            images: ['https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530999/agrimarket/products/seed_potatoes.jpg'],
            description: 'Clean, firm highland grade-A potatoes ideal for commercial kitchens, chips, and home cooking.',
        },
        {
            name: 'Red Onions',
            farmerId: abebeUser.id,
            farmerProfileId: abebeProfile.id,
            categoryId: catMap.get('vegetables'),
            pricePerUnit: 35,
            unit: 'kg',
            stockQuantity: 5, // Low stock triggers reorder alert in admin/farmer dashboard
            qualityGrade: 'B',
            intercityEligible: false,
            images: [],
            description: 'Cured red onions from Meki-Ziway basin with intense aromatic flavor and long shelf-life.',
        },
        {
            name: 'Jimma Grade 1 Arabica Coffee',
            farmerId: mekonnenUser.id,
            farmerProfileId: mekonnenProfile.id,
            categoryId: catMap.get('coffee-spices'),
            pricePerUnit: 210,
            unit: 'kg',
            stockQuantity: 1200,
            qualityGrade: 'A',
            intercityEligible: true,
            images: ['https://res.cloudinary.com/vz7jwzu6/image/upload/v1798531000/agrimarket/products/seed_coffee.jpg'],
            description: 'Specialty green unroasted coffee beans with vibrant citrus notes and rich body from Kaffa rainforest.',
        },
        {
            name: 'Organic Sweet Maize',
            farmerId: abebeUser.id,
            farmerProfileId: abebeProfile.id,
            categoryId: catMap.get('grains-cereals'),
            pricePerUnit: 40,
            unit: 'kg',
            stockQuantity: 950,
            qualityGrade: 'A',
            intercityEligible: true,
            images: ['https://res.cloudinary.com/vz7jwzu6/image/upload/v1798531001/agrimarket/products/seed_maize.jpg'],
            description: 'Non-GMO sweet yellow corn freshly shucked and naturally dried for milling or livestock feed.',
        },
        {
            name: 'Fresh Sweet Bell Peppers',
            farmerId: almazUser.id,
            farmerProfileId: almazProfile.id,
            categoryId: catMap.get('vegetables'),
            pricePerUnit: 75,
            unit: 'kg',
            stockQuantity: 320,
            qualityGrade: 'A',
            intercityEligible: true,
            images: [],
            description: 'Crisp green and red bell peppers irrigated from Lake Hawassa basin.',
        },
    ];
    const productMap = new Map();
    for (const p of productsConfig) {
        const existing = await prisma.productListing.findFirst({
            where: { name: p.name, farmerId: p.farmerId },
        });
        if (existing) {
            await prisma.productListing.update({
                where: { id: existing.id },
                data: {
                    pricePerUnit: p.pricePerUnit,
                    stockQuantity: p.stockQuantity,
                    qualityGrade: p.qualityGrade,
                    intercityEligible: p.intercityEligible,
                    description: p.description,
                    status: 'ACTIVE',
                },
            });
            productMap.set(p.name, existing.id);
        }
        else {
            const created = await prisma.productListing.create({
                data: {
                    name: p.name,
                    farmerId: p.farmerId,
                    farmerProfileId: p.farmerProfileId,
                    categoryId: p.categoryId,
                    pricePerUnit: p.pricePerUnit,
                    unit: p.unit,
                    stockQuantity: p.stockQuantity,
                    qualityGrade: p.qualityGrade,
                    intercityEligible: p.intercityEligible,
                    pickupLatitude: 9.0200,
                    pickupLongitude: 38.7500,
                    description: p.description,
                    status: 'ACTIVE',
                    images: {
                        create: p.images.map((url, idx) => ({
                            url,
                            isPrimary: idx === 0,
                            sortOrder: idx,
                        })),
                    },
                },
            });
            productMap.set(p.name, created.id);
        }
    }
    console.log(`   ✅ ${productsConfig.length} Product Listings verified.`);
    // ============================================================================
    // 9. PLATFORM PRICING RULES & GOVERNANCE
    // ============================================================================
    console.log('\n📊 [8/9] Initializing Platform Pricing & Logistics Governance Rules...');
    const pricingRulesData = [
        {
            name: 'Platform Standard Commission',
            description: 'Standard 5% platform commission on agricultural gross product sales',
            type: 'COMMISSION_PERCENTAGE',
            scope: 'GLOBAL',
            value: 5.0,
            isActive: true,
        },
        {
            name: 'Local Delivery Base Rate',
            description: 'Base logistics charge for intracity deliveries within local zones',
            type: 'DELIVERY_BASE_FEE',
            scope: 'GLOBAL',
            value: 150.0,
            isActive: true,
        },
        {
            name: 'Intercity Long-Haul Logistics Base Fee',
            description: 'Standard cross-regional transport surcharge for long-distance routes',
            type: 'INTERCITY_FEE',
            scope: 'GLOBAL',
            value: 450.0,
            isActive: true,
        },
    ];
    for (const rule of pricingRulesData) {
        const existing = await prisma.pricingRule.findFirst({ where: { name: rule.name } });
        if (existing) {
            await prisma.pricingRule.update({
                where: { id: existing.id },
                data: { value: rule.value, description: rule.description, isActive: true },
            });
        }
        else {
            await prisma.pricingRule.create({ data: rule });
        }
    }
    console.log(`   ✅ ${pricingRulesData.length} Pricing Rules verified.`);
    // ============================================================================
    // 9B. INTER-CITY FIXED LOGISTICS POLICIES, RATES & VERIFIED FLEET
    // ============================================================================
    console.log('\n🚛 [8B/9] Initializing Inter-City Logistics Policies, Fixed Rates & Fleet...');
    await prisma.logisticsPolicy.upsert({
        where: { name: 'DEFAULT' },
        update: {
            intercityDistanceThresholdKm: 100,
            adminApprovalWeightThresholdKg: 10000,
            adminApprovalOrderValueThreshold: 250000,
            platformLogisticsCommissionPct: 5,
            quotationExpiryMinutes: 30,
            reservationExpiryMinutes: 30,
            otpMaxAttempts: 5,
            defaultAllocationStrategy: 'WEIGHT_PROPORTIONAL',
            enableConsolidatedIntercity: true,
            isActive: true,
            updatedById: superAdmin.id,
        },
        create: {
            name: 'DEFAULT',
            intercityDistanceThresholdKm: 100,
            adminApprovalWeightThresholdKg: 10000,
            adminApprovalOrderValueThreshold: 250000,
            platformLogisticsCommissionPct: 5,
            quotationExpiryMinutes: 30,
            reservationExpiryMinutes: 30,
            otpMaxAttempts: 5,
            defaultAllocationStrategy: 'WEIGHT_PROPORTIONAL',
            enableConsolidatedIntercity: true,
            isActive: true,
            updatedById: superAdmin.id,
        },
    });
    const defaultTransportRates = [
        {
            name: 'National V1 Fixed Rate — Light Pickup (1T)',
            description: 'Default V1 fixed freight policy for 100–1,000 kg short/medium corridor haulage',
            vehicleCategory: 'LIGHT_PICKUP_1T',
            minDistanceKm: 0,
            basePickupFee: 600,
            ratePerKm: 28,
            ratePerKg: 1.5,
            ratePerM3: 90,
            additionalPickupFee: 250,
            loadingUnloadingFee: 200,
            coldChainMultiplier: 1.0,
        },
        {
            name: 'National V1 Fixed Rate — Isuzu Medium Truck (5T)',
            description: 'Default V1 fixed freight policy for 1,001–5,000 kg regional agricultural freight',
            vehicleCategory: 'MEDIUM_TRUCK_ISUZU_5T',
            minDistanceKm: 0,
            basePickupFee: 1400,
            ratePerKm: 42,
            ratePerKg: 1.2,
            ratePerM3: 110,
            additionalPickupFee: 450,
            loadingUnloadingFee: 500,
            coldChainMultiplier: 1.0,
        },
        {
            name: 'National V1 Fixed Rate — Heavy Truck (15T)',
            description: 'Default V1 fixed freight policy for 5,001–15,000 kg inter-regional bulk grain/produce',
            vehicleCategory: 'HEAVY_TRUCK_15T',
            minDistanceKm: 0,
            basePickupFee: 2800,
            ratePerKm: 65,
            ratePerKg: 0.9,
            ratePerM3: 140,
            additionalPickupFee: 750,
            loadingUnloadingFee: 900,
            coldChainMultiplier: 1.0,
        },
        {
            name: 'National V1 Fixed Rate — Heavy Truck (30T)',
            description: 'Default V1 fixed freight policy for 15,001–30,000 kg national commercial trunk haulage',
            vehicleCategory: 'HEAVY_TRUCK_30T',
            minDistanceKm: 0,
            basePickupFee: 4500,
            ratePerKm: 88,
            ratePerKg: 0.75,
            ratePerM3: 160,
            additionalPickupFee: 1200,
            loadingUnloadingFee: 1500,
            coldChainMultiplier: 1.0,
        },
        {
            name: 'National V1 Fixed Rate — Refrigerated Van Cold-Chain',
            description: 'Temperature-controlled van tariff for perishable horticultural cargo up to 1,500 kg',
            vehicleCategory: 'REEFER_VAN_COLD_CHAIN',
            minDistanceKm: 0,
            basePickupFee: 1200,
            ratePerKm: 45,
            ratePerKg: 2.2,
            ratePerM3: 150,
            additionalPickupFee: 400,
            loadingUnloadingFee: 350,
            coldChainMultiplier: 1.25,
        },
        {
            name: 'National V1 Fixed Rate — Refrigerated Heavy Truck',
            description: 'Long-haul cold-chain heavy truck tariff for perishable corridor freight > 1,500 kg',
            vehicleCategory: 'REEFER_TRUCK_COLD_CHAIN',
            minDistanceKm: 0,
            basePickupFee: 3200,
            ratePerKm: 78,
            ratePerKg: 1.6,
            ratePerM3: 180,
            additionalPickupFee: 900,
            loadingUnloadingFee: 1000,
            coldChainMultiplier: 1.3,
        },
    ];
    for (const rateData of defaultTransportRates) {
        const existingRate = await prisma.transportRate.findFirst({
            where: {
                vehicleCategory: rateData.vehicleCategory,
                originCityId: null,
                destinationCityId: null,
                originCityName: null,
                destinationCityName: null,
            },
        });
        if (existingRate) {
            await prisma.transportRate.update({
                where: { id: existingRate.id },
                data: {
                    ...rateData,
                    pricingPolicyVersion: 'V1-FIXED',
                    isActive: true,
                },
            });
        }
        else {
            const createdRate = await prisma.transportRate.create({
                data: {
                    ...rateData,
                    pricingPolicyVersion: 'V1-FIXED',
                    isActive: true,
                    version: 1,
                },
            });
            await prisma.transportRateVersion.create({
                data: {
                    rateId: createdRate.id,
                    version: 1,
                    snapshot: rateData,
                    changedById: superAdmin.id,
                    changeReason: 'Initial V1 Fixed-Price policy seed',
                },
            });
        }
    }
    console.log(`   ✅ ${defaultTransportRates.length} V1 Transport Rate policies verified.`);
    // Seed verified Heavy Truck Delivery Worker (eligible for both local heavy & inter-city bulk corridors)
    let truckWorker = await prisma.user.findFirst({
        where: { OR: [{ email: 'truck.worker@agrimarket.et' }, { phone: '+251911889900' }] },
    });
    if (!truckWorker) {
        truckWorker = await prisma.user.create({
            data: {
                fullName: 'Tadesse Alemu (Abay Heavy Truck)',
                phone: '+251911889900',
                email: 'truck.worker@agrimarket.et',
                passwordHash: userPasswordHash,
                role: 'DELIVERY_WORKER',
                isActive: true,
                isVerified: true,
                onboardingStatus: 'COMPLETED',
            },
        });
    }
    else {
        truckWorker = await prisma.user.update({
            where: { id: truckWorker.id },
            data: { role: 'DELIVERY_WORKER', isVerified: true, isActive: true, onboardingStatus: 'COMPLETED' },
        });
    }
    await prisma.deliveryWorkerProfile.upsert({
        where: { userId: truckWorker.id },
        update: {
            vehicleType: 'TRUCK',
            vehiclePlate: 'ET-3-91045-OR',
            vehicleCapacityKg: 10000,
            usableCargoVolumeM3: 40,
            hasRefrigeration: true,
            operatingCities: ['Addis Ababa', 'Adama', 'Hawassa', 'Jimma', 'Bahir Dar', 'Mekelle', 'Dire Dawa'],
            availability: 'ONLINE',
            verificationStatus: 'VERIFIED',
            verificationNote: 'Heavy refrigerated commercial truck license & cargo compliance verified.',
            lastLatitude: 9.0108,
            lastLongitude: 38.7613,
            lastLocationAt: new Date(),
            locationConsentGranted: true,
        },
        create: {
            userId: truckWorker.id,
            vehicleType: 'TRUCK',
            vehiclePlate: 'ET-3-91045-OR',
            vehicleCapacityKg: 10000,
            usableCargoVolumeM3: 40,
            hasRefrigeration: true,
            operatingCities: ['Addis Ababa', 'Adama', 'Hawassa', 'Jimma', 'Bahir Dar', 'Mekelle', 'Dire Dawa'],
            availability: 'ONLINE',
            verificationStatus: 'VERIFIED',
            verificationNote: 'Heavy refrigerated commercial truck license & cargo compliance verified.',
            lastLatitude: 9.0108,
            lastLongitude: 38.7613,
            lastLocationAt: new Date(),
            locationConsentGranted: true,
        },
    });
    console.log('   ✅ Verified Inter-City Reefer Truck Delivery Worker initialized.');
    // ============================================================================
    // 10. REALISTIC HISTORICAL ORDERS & ANALYTICS DATA
    // ============================================================================
    console.log('\n📈 [9/9] Verifying Platform Orders & Audit Logging...');
    const bahirDarRouteId = routeMap.get(`${bahirDarMarketId}->${addisMarketId}`);
    const daysAgo = [1, 2, 3, 4, 5, 6, 7];
    for (const d of daysAgo) {
        const pastDate = new Date(Date.now() - d * 24 * 3600 * 1000);
        const localOrderId = `ord-history-local-${d}`;
        const intercityOrderId = `ord-history-intercity-${d}`;
        const existingLocal = await prisma.order.findUnique({ where: { id: localOrderId } });
        if (!existingLocal) {
            await prisma.order.create({
                data: {
                    id: localOrderId,
                    buyerId: buyer1.id,
                    tradeType: 'LOCAL',
                    status: 'DELIVERED',
                    deliveryAddress: 'Addis Ababa Central Local Zone',
                    deliveryLatitude: 9.0200,
                    deliveryLongitude: 38.7500,
                    productSubtotal: 1200 + d * 150,
                    deliveryFee: 150,
                    platformCommission: 60,
                    totalAmount: 1410 + d * 150,
                    paymentMethod: 'CASH_ON_DELIVERY',
                    paymentStatus: 'COMPLETED',
                    createdAt: pastDate,
                    items: {
                        create: {
                            listingId: productMap.get('Fresh Red Tomatoes'),
                            quantity: 20 + d * 2,
                            agreedUnitPrice: 60,
                            subtotal: 1200 + d * 150,
                            listingSnapshot: { name: 'Fresh Red Tomatoes', pricePerUnit: 60 },
                        },
                    },
                },
            });
        }
        const existingIntercity = await prisma.order.findUnique({ where: { id: intercityOrderId } });
        if (!existingIntercity) {
            await prisma.order.create({
                data: {
                    id: intercityOrderId,
                    buyerId: buyer2.id,
                    tradeType: 'INTERCITY',
                    intercityRouteId: bahirDarRouteId || null,
                    status: 'DELIVERED',
                    deliveryAddress: 'Bahir Dar -> Addis Ababa Wholesale Terminal',
                    deliveryLatitude: 9.0200,
                    deliveryLongitude: 38.7500,
                    productSubtotal: 2240 + d * 200,
                    deliveryFee: 400,
                    platformCommission: 112,
                    totalAmount: 2752 + d * 200,
                    paymentMethod: 'TELEBIRR',
                    paymentStatus: 'COMPLETED',
                    createdAt: pastDate,
                    items: {
                        create: {
                            listingId: productMap.get('Highland Potatoes'),
                            quantity: 40 + d * 3,
                            agreedUnitPrice: 56,
                            subtotal: 2240 + d * 200,
                            listingSnapshot: { name: 'Highland Potatoes', pricePerUnit: 56 },
                        },
                    },
                },
            });
        }
    }
    // Additional recent multi-crop orders so market trends cover Coffee, Maize & Bell Peppers
    const extraTrendSeeds = [
        {
            id: 'ord-history-trend-coffee-1',
            buyerId: buyer1.id,
            listingName: 'Jimma Grade 1 Arabica Coffee',
            qty: 12,
            unitPrice: 210,
            daysAgo: 2,
            address: 'Addis Ababa Bole Commercial Hub',
        },
        {
            id: 'ord-history-trend-coffee-2',
            buyerId: buyer2.id,
            listingName: 'Jimma Grade 1 Arabica Coffee',
            qty: 18,
            unitPrice: 210,
            daysAgo: 4,
            address: 'Addis Ababa Mercato Trading Depot',
        },
        {
            id: 'ord-history-trend-peppers-1',
            buyerId: buyer1.id,
            listingName: 'Fresh Sweet Bell Peppers',
            qty: 25,
            unitPrice: 75,
            daysAgo: 1,
            address: 'Hawassa City Center',
        },
        {
            id: 'ord-history-trend-maize-1',
            buyerId: buyer2.id,
            listingName: 'Organic Sweet Maize',
            qty: 50,
            unitPrice: 40,
            daysAgo: 3,
            address: 'Adama Wholesale Market',
        },
    ];
    for (const t of extraTrendSeeds) {
        const listingId = productMap.get(t.listingName);
        if (!listingId)
            continue;
        const exists = await prisma.order.findUnique({ where: { id: t.id } });
        if (!exists) {
            const subtotal = t.qty * t.unitPrice;
            const commission = Math.round(subtotal * 0.05);
            await prisma.order.create({
                data: {
                    id: t.id,
                    buyerId: t.buyerId,
                    tradeType: 'LOCAL',
                    status: 'DELIVERED',
                    deliveryAddress: t.address,
                    deliveryLatitude: 9.02,
                    deliveryLongitude: 38.75,
                    productSubtotal: subtotal,
                    deliveryFee: 150,
                    platformCommission: commission,
                    totalAmount: subtotal + 150 + commission,
                    paymentMethod: 'CHAPA',
                    paymentStatus: 'COMPLETED',
                    createdAt: new Date(Date.now() - t.daysAgo * 24 * 3600 * 1000),
                    items: {
                        create: {
                            listingId,
                            quantity: t.qty,
                            agreedUnitPrice: t.unitPrice,
                            subtotal,
                            listingSnapshot: { name: t.listingName, pricePerUnit: t.unitPrice },
                        },
                    },
                },
            });
        }
    }
    // ============================================================================
    // 10B. VERIFIED COMMUNITY REVIEWS & TESTIMONIALS (100% Real Cloudinary Avatars)
    // ============================================================================
    console.log('\n⭐ [9B/9] Seeding Verified Community Reviews & Testimonials...');
    const tomatoesListingId = productMap.get('Fresh Red Tomatoes') ?? null;
    const coffeeListingId = productMap.get('Jimma Grade 1 Arabica Coffee') ?? null;
    const peppersListingId = productMap.get('Fresh Sweet Bell Peppers') ?? null;
    const seededReviews = [
        {
            id: 'rev-seed-testimonial-1',
            reviewerId: buyer1.id,
            orderId: 'ord-history-local-1',
            listingId: tomatoesListingId,
            targetUserId: abebeUser.id,
            targetRole: 'FARMER',
            rating: 5,
            comment: 'Every crate of Bishoftu red tomatoes arrived crisp, evenly graded, and weighed on the spot. Paying via Chapa and verifying the 6-digit handover OTP made restocking our kitchen effortless.',
            reply: 'Thank you Kidist! We harvest every morning before sunrise so your produce stays fresh all week.',
            repliedAt: new Date(Date.now() - 2 * 24 * 3600 * 1000),
            daysAgo: 3,
        },
        {
            id: 'rev-seed-testimonial-2',
            reviewerId: buyer2.id,
            orderId: 'ord-history-trend-coffee-2',
            listingId: coffeeListingId,
            targetUserId: mekonnenUser.id,
            targetRole: 'FARMER',
            rating: 5,
            comment: 'Direct ordering from Kaffa Forest Coffee Estate gave our hospitality group full origin traceability and better green-bean pricing without middleman markups. Intercity delivery arrived ahead of schedule.',
            reply: null,
            repliedAt: null,
            daysAgo: 5,
        },
        {
            id: 'rev-seed-testimonial-3',
            reviewerId: abebeUser.id,
            orderId: null,
            listingId: tomatoesListingId,
            targetUserId: haileUser.id,
            targetRole: 'DELIVERY_WORKER',
            rating: 5,
            comment: 'Since moving our highland vegetable harvests onto AgriMarket, city buyers claim listings before noon and payouts reconcile cleanly without waiting weeks on brokers.',
            reply: null,
            repliedAt: null,
            daysAgo: 7,
        },
        {
            id: 'rev-seed-testimonial-4',
            reviewerId: mekonnenUser.id,
            orderId: null,
            listingId: coffeeListingId,
            targetUserId: truckWorker.id,
            targetRole: 'DELIVERY_WORKER',
            rating: 5,
            comment: 'Consolidated intercity logistics connects our Jimma specialty Arabica lots directly with Addis Ababa roasters using transparent transport quotes and digital scale verification.',
            reply: null,
            repliedAt: null,
            daysAgo: 9,
        },
        {
            id: 'rev-seed-testimonial-5',
            reviewerId: almazUser.id,
            orderId: null,
            listingId: peppersListingId,
            targetUserId: martaUser.id,
            targetRole: 'DELIVERY_WORKER',
            rating: 5,
            comment: 'Our irrigated Sidama bell peppers reach buyers fresh the same day. Direct farmer-set prices and verified delivery confirmations build real lasting trust with repeat customers.',
            reply: null,
            repliedAt: null,
            daysAgo: 11,
        },
        {
            id: 'rev-seed-testimonial-6',
            reviewerId: haileUser.id,
            orderId: null,
            listingId: tomatoesListingId,
            targetUserId: abebeUser.id,
            targetRole: 'FARMER',
            rating: 4,
            comment: 'Accurate farm pickup pins, sealed crate weights, and instant customer OTP confirmation keep every morning delivery corridor fast, transparent, and dispute-free.',
            reply: null,
            repliedAt: null,
            daysAgo: 14,
        },
    ];
    for (const rev of seededReviews) {
        await prisma.review.upsert({
            where: { id: rev.id },
            update: {
                reviewerId: rev.reviewerId,
                orderId: rev.orderId,
                listingId: rev.listingId,
                targetUserId: rev.targetUserId,
                targetRole: rev.targetRole,
                rating: rev.rating,
                comment: rev.comment,
                reply: rev.reply,
                repliedAt: rev.repliedAt,
                isVerified: true,
                status: 'PUBLISHED',
            },
            create: {
                id: rev.id,
                reviewerId: rev.reviewerId,
                orderId: rev.orderId,
                listingId: rev.listingId,
                targetUserId: rev.targetUserId,
                targetRole: rev.targetRole,
                rating: rev.rating,
                comment: rev.comment,
                reply: rev.reply,
                repliedAt: rev.repliedAt,
                isVerified: true,
                status: 'PUBLISHED',
                createdAt: new Date(Date.now() - rev.daysAgo * 24 * 3600 * 1000),
            },
        });
    }
    console.log(`   ✅ ${seededReviews.length} Verified Community Testimonials seeded with Cloudinary avatars.`);
    // Seed default About CMS content cleanly if not yet customized by Superadmin
    const existingSettings = await prisma.platformSettings.findUnique({
        where: { id: 'default' },
        select: { aboutContent: true },
    });
    if (!existingSettings?.aboutContent) {
        const defaultAbout = {
            headline: 'Meet the Team Powering Farm-Direct Trade',
            description: "Ethiopia's trusted digital agricultural marketplace — uniting verified growers, regional logistics partners, and households under fair transparent pricing.",
            mission: 'We empower Ethiopian farmers through direct digital market access while providing buyers with verified quality, fair prices, and traceable delivery across regions.',
            vision: 'A connected agricultural economy where every Ethiopian grower earns fair value and every household enjoys fresh, traceable farm produce.',
            heroImageUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798635482/agrimarket/about/seed_about_hero_hd.jpg',
            teamMembers: [
                {
                    id: 'seed-team-selamawit',
                    name: 'Selamawit Assefa',
                    title: 'Platform Director & SuperAdmin',
                    imageUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798531001/agrimarket/avatars/seed_avatar_selamawit_hd.jpg',
                    bio: 'Leads national agricultural marketplace governance, pricing policies, and multi-region hub expansion.',
                    order: 0,
                },
                {
                    id: 'seed-team-bereket',
                    name: 'Bereket Tilahun',
                    title: 'Operations & Verification Lead',
                    imageUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798575210/agrimarket/avatars/wup8i6q6zu5z8r4q1p8i.png',
                    bio: 'Oversees farmer KYC credential verification, delivery fleet onboarding, and quality compliance.',
                    order: 1,
                },
                {
                    id: 'seed-team-abebe',
                    name: 'Abebe Tadesse',
                    title: 'Grower Advisory Representative',
                    imageUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798531002/agrimarket/avatars/seed_avatar_abebe_hd.jpg',
                    bio: 'Represents highland vegetable cooperatives in shaping farmer listing tools and harvest scheduling.',
                    order: 2,
                },
            ],
            updatedAt: new Date().toISOString(),
        };
        await prisma.platformSettings.upsert({
            where: { id: 'default' },
            update: { aboutContent: defaultAbout, updatedById: superAdmin.id },
            create: { id: 'default', aboutContent: defaultAbout, updatedById: superAdmin.id },
        });
        console.log('   ✅ Default About CMS content seeded with Cloudinary hero banner & team portraits.');
    }
    // Create an initial audit log record for platform seeding
    await prisma.auditLog.create({
        data: {
            actorId: superAdmin.id,
            action: 'ADMIN_OVERRIDE',
            entityType: 'PLATFORM_SEED',
            entityId: 'seed-bootstrap',
            newValue: {
                timestamp: new Date().toISOString(),
                environment: NODE_ENV,
                status: 'BOOTSTRAP_COMPLETE',
            },
        },
    });
    const durationSec = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log('\n🎉 =======================================================');
    console.log(`   Seeding Pipeline Completed Successfully in ${durationSec}s!`);
    console.log('   =======================================================');
    console.log('   Seeded Accounts (passwords sourced cleanly from env, never printed):');
    console.log('   • SuperAdmin : +251911223344 / admin@agrimarket.et');
    console.log('   • Farmer     : +251911445566 / abebe.farm@agrimarket.et');
    console.log('   • Courier    : +251911667788 / haile.delivery@agrimarket.et');
    console.log('   • Truck Work : +251911889900 / truck.worker@agrimarket.et');
    console.log('   • Buyer      : +251922334455 / kidist.buyer@gmail.com');
    console.log('   =======================================================\n');
}
seed()
    .catch((err) => {
    console.error('\n❌ SEEDING FAILED WITH ERROR:', err);
    process.exit(1);
})
    .finally(async () => {
    await prisma.$disconnect();
});
//# sourceMappingURL=seed.js.map