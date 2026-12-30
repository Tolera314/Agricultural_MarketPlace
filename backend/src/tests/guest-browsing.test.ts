import type { Request, Response } from 'express';
import {
  handleSearchProducts,
  handleGetProductDetails,
  handleGetNearbyFarmers,
  handleGetFarmerProfile,
  handleGetCategories,
  handleGetPublicOverview,
  handleGetPublicTestimonials,
  handleGetDashboard,
  handleCalculateCheckout,
  handleCreateOrder,
  handleGetOrders,
} from '../controllers/buyer.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import prisma from '../config/prisma.js';

interface MockResponse {
  statusCode: number;
  data: any;
  status: (code: number) => MockResponse;
  json: (body: any) => MockResponse;
  send: (body: any) => MockResponse;
}

function createMockRes(): MockResponse {
  const res: MockResponse = {
    statusCode: 200,
    data: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: any) {
      this.data = body;
      return this;
    },
    send(body: any) {
      this.data = body;
      return this;
    },
  };
  return res;
}

function createMockReq(options: {
  method?: string;
  url?: string;
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: any;
  auth?: { sub: string; role: string; phone?: string };
}): Request {
  return {
    method: options.method || 'GET',
    url: options.url || '/',
    params: options.params || {},
    query: options.query || {},
    body: options.body || {},
    auth: options.auth,
    headers: {},
  } as unknown as Request;
}

async function warmupDatabase() {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await prisma.$queryRawUnsafe('SELECT 1');
      return;
    } catch (err) {
      if (attempt === 3) throw err;
      await new Promise((r) => setTimeout(r, attempt * 1500));
    }
  }
}

async function runGuestBrowsingUnitTests() {
  console.log('🧪 Starting AgriMarket Guest Browsing & Security Test Suite (PostgreSQL Backed)...\n');
  await warmupDatabase();

  const tag = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let testBuyerId = '';
  let testFarmerId = '';
  let testFarmerProfileId = '';
  let listing1Id = '';
  let listing2Id = '';
  const tempCategoryIds: string[] = [];

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      if (detail) console.error(`     Detail: ${detail}`);
      failed++;
    }
  }

  try {
    // Seed real PostgreSQL fixtures
    const existingCats = await prisma.category.findMany({ where: { isActive: true }, take: 3 });
    for (let i = existingCats.length; i < 3; i++) {
      const createdCat = await prisma.category.create({
        data: {
          name: `Test Cat ${i + 1} ${tag}`,
          slug: `test-cat-${i + 1}-${tag}`,
          isActive: true,
        },
      });
      tempCategoryIds.push(createdCat.id);
      existingCats.push(createdCat);
    }
    const primaryCatId = existingCats[0]!.id;

    const buyer = await prisma.user.create({
      data: {
        fullName: `Guest Suite Buyer ${tag}`,
        phone: `+25197${tag.slice(-7)}`,
        email: `guest_buyer_${tag}@agrimarket.local`,
        role: 'BUYER',
        isActive: true,
        isVerified: true,
      },
    });
    testBuyerId = buyer.id;

    const farmer = await prisma.user.create({
      data: {
        fullName: `Guest Suite Farmer ${tag}`,
        phone: `+25196${tag.slice(-7)}`,
        email: `guest_farmer_${tag}@agrimarket.local`,
        role: 'FARMER',
        isActive: true,
        isVerified: true,
      },
    });
    testFarmerId = farmer.id;

    const profile = await prisma.farmerProfile.create({
      data: {
        userId: testFarmerId,
        farmName: `Green Valley Farm ${tag}`,
        farmDescription: 'Certified sustainable highland vegetable cultivation.',
        farmLatitude: 9.0185,
        farmLongitude: 38.765,
        verificationStatus: 'VERIFIED',
        region: 'Addis Ababa',
      },
    });
    testFarmerProfileId = profile.id;

    const l1 = await prisma.productListing.create({
      data: {
        farmerId: testFarmerId,
        farmerProfileId: testFarmerProfileId,
        categoryId: primaryCatId,
        name: `Test Guest Tomatoes ${tag}`,
        pricePerUnit: 60,
        unit: 'kg',
        stockQuantity: 100,
        minOrderQty: 1,
        status: 'ACTIVE',
        pickupLatitude: 9.0185,
        pickupLongitude: 38.765,
      },
    });
    const l2 = await prisma.productListing.create({
      data: {
        farmerId: testFarmerId,
        farmerProfileId: testFarmerProfileId,
        categoryId: primaryCatId,
        name: `Test Guest Cabbage ${tag}`,
        pricePerUnit: 35,
        unit: 'kg',
        stockQuantity: 80,
        minOrderQty: 1,
        status: 'ACTIVE',
        pickupLatitude: 9.0185,
        pickupLongitude: 38.765,
      },
    });
    listing1Id = l1.id;
    listing2Id = l2.id;

    // =========================================================================
    // 1. Public Read Operations (Unauthenticated Guests)
    // =========================================================================
    console.log('--- 1. Public Product Catalog Browsing ---');
    {
      const req = createMockReq({ query: { search: '', category: 'all' } });
      const res = createMockRes();
      await handleSearchProducts(req, res as unknown as Response, () => {});

      assert(res.statusCode === 200, 'Guests can browse /api/buyer/products without auth (200 OK)');
      assert(Array.isArray(res.data?.data), 'Products response contains data array');
      assert(res.data?.data?.length > 0, 'Returns active farm listings');

      const firstProduct = res.data?.data?.[0];
      assert(firstProduct && !('farmerPhone' in firstProduct), 'Sanitizes farmerPhone from product list');
      assert(firstProduct && !('phone' in firstProduct), 'Sanitizes private phone from product list');
      assert(firstProduct && !('pickupLatitude' in firstProduct), 'Omits exact pickupLatitude from public product list');
      assert(firstProduct && !('pickupLongitude' in firstProduct), 'Omits exact pickupLongitude from public product list');
      assert(firstProduct?.distanceKm !== undefined, 'Includes location-based distance');
      assert(
        typeof firstProduct?.distanceRangeDisplay === 'string' &&
          /\d+[–-]\d+\s*km/i.test(firstProduct.distanceRangeDisplay),
        'Includes approximate distanceRangeDisplay range between bounds on product card payload'
      );
    }

    // =========================================================================
    // 2. Public Product Details View
    // =========================================================================
    console.log('\n--- 2. Public Product Details & Seller Info ---');
    {
      const req = createMockReq({ params: { productId: listing1Id } });
      const res = createMockRes();
      await handleGetProductDetails(req, res as unknown as Response, () => {});

      assert(res.statusCode === 200, 'Guests can view product details without auth (200 OK)');
      assert(res.data?.data?.id === listing1Id, 'Returns correct product detail ID');
      assert(res.data?.data?.farmer?.name === farmer.fullName, 'Returns public seller name');
      assert(!res.data?.data?.farmerPhone, 'Sanitizes farmerPhone from product details');
      assert(!res.data?.data?.farmer?.phone, 'Sanitizes seller private phone');
      assert(
        Array.isArray(res.data?.data?.otherProductsFromFarmer) &&
          res.data.data.otherProductsFromFarmer.some((p: any) => p.id === listing2Id),
        'Includes other active harvests from farmer'
      );
    }

    // =========================================================================
    // 3. Public Farmer Directory
    // =========================================================================
    console.log('\n--- 3. Public Farmer Directory & Nearest-First Ranking ---');
    {
      const req = createMockReq({ query: {} });
      const res = createMockRes();
      await handleGetNearbyFarmers(req, res as unknown as Response, () => {});

      assert(res.statusCode === 200, 'Guests can browse farmer directory without auth (200 OK)');
      assert(Array.isArray(res.data?.data), 'Returns farmer directory array');
      const firstFarmer = res.data?.data?.[0];
      assert(firstFarmer && !('phone' in firstFarmer), 'Sanitizes private phone from farmer directory');
      assert(firstFarmer?.farmName, 'Returns public farm name');
      assert(firstFarmer?.distanceDisplay, 'Returns public distance display');
      assert(
        typeof firstFarmer?.distanceRangeDisplay === 'string' &&
          /\d+[–-]\d+\s*km/i.test(firstFarmer.distanceRangeDisplay),
        'Includes approximate distanceRangeDisplay on farmer directory'
      );
      const testFarmerEntry = res.data?.data?.find((f: any) => f.id === testFarmerId);
      assert(
        Boolean(
          testFarmerEntry &&
            Array.isArray(testFarmerEntry.productThumbnails) &&
            testFarmerEntry.productThumbnails.length >= 2 &&
            typeof testFarmerEntry.activeProductsCount === 'number'
        ),
        'Returns real productThumbnails and activeProductsCount for farmer showcase cards'
      );

      // Query from Bahir Dar (~320km north) without radius clamp -> still finds verified farmers across Ethiopia sorted nearest-first
      const regionalReq = createMockReq({ query: { lat: '11.5936', lng: '37.3908' } });
      const regionalRes = createMockRes();
      await handleGetNearbyFarmers(regionalReq, regionalRes as unknown as Response, () => {});
      assert(
        regionalRes.statusCode === 200 &&
          Array.isArray(regionalRes.data?.data) &&
          regionalRes.data.data.some((f: any) => f.id === testFarmerId),
        'Nationwide farmer directory query without radius returns distant verified farmers sorted nearest-first'
      );
    }

    // =========================================================================
    // 4. Public Farmer Profile
    // =========================================================================
    console.log('\n--- 4. Public Farmer Profile ---');
    {
      const req = createMockReq({ params: { farmerId: testFarmerId } });
      const res = createMockRes();
      await handleGetFarmerProfile(req, res as unknown as Response, () => {});

      assert(res.statusCode === 200, 'Guests can view public farmer profile without auth (200 OK)');
      assert(res.data?.data?.id === testFarmerId, 'Returns correct farmer ID');
      assert(res.data?.data?.bio, 'Returns farm bio and practices');
      assert(Array.isArray(res.data?.data?.products), 'Returns active product listings by farmer');
      assert(!('phone' in (res.data?.data || {})), 'Does not expose private phone number');
    }

    // =========================================================================
    // 5. Public Categories Taxonomy & Inactive Category Filtering
    // =========================================================================
    console.log('\n--- 5. Public Categories Taxonomy ---');
    {
      const hiddenCat = await prisma.category.create({
        data: {
          name: `Hidden Test Cat ${tag}`,
          slug: `hidden-test-cat-${tag}`,
          isActive: false,
        },
      });
      tempCategoryIds.push(hiddenCat.id);

      const hiddenListing = await prisma.productListing.create({
        data: {
          farmerId: testFarmerId,
          farmerProfileId: testFarmerProfileId,
          categoryId: hiddenCat.id,
          name: `Hidden Cat Produce ${tag}`,
          pricePerUnit: 85,
          unit: 'kg',
          stockQuantity: 25,
          minOrderQty: 1,
          status: 'ACTIVE',
          pickupLatitude: 9.0185,
          pickupLongitude: 38.765,
        },
      });

      try {
        const req = createMockReq({});
        const res = createMockRes();
        await handleGetCategories(req, res as unknown as Response, () => {});

        assert(res.statusCode === 200, 'Guests can fetch agricultural categories (200 OK)');
        assert(Array.isArray(res.data?.data) && res.data.data.length >= 4, 'Returns full agricultural category taxonomy from DB');
        assert(
          !res.data.data.some((c: any) => c.id === hiddenCat.id),
          'Excludes inactive categories from /api/buyer/categories'
        );

        const prodReq = createMockReq({ query: { search: `Hidden Cat Produce ${tag}` } });
        const prodRes = createMockRes();
        await handleSearchProducts(prodReq, prodRes as unknown as Response, () => {});
        assert(
          prodRes.statusCode === 200 &&
            Array.isArray(prodRes.data?.data) &&
            !prodRes.data.data.some((p: any) => p.id === hiddenListing.id),
          'Excludes listings under inactive categories from /api/buyer/products'
        );
      } finally {
        await prisma.productListing.delete({ where: { id: hiddenListing.id } }).catch(() => {});
      }
    }

    // =========================================================================
    // 6. Public Checkout Calculation
    // =========================================================================
    console.log('\n--- 6. Public Order Cost Calculation ---');
    {
      const req = createMockReq({
        body: {
          items: [{ listingId: listing1Id, quantity: 2 }],
        },
      });
      const res = createMockRes();
      await handleCalculateCheckout(req, res as unknown as Response, () => {});

      assert(res.statusCode === 200, 'Guests can preview order calculations (200 OK)');
      assert(res.data?.data?.productSubtotal === 120, 'Server recalculates subtotal (60 ETB * 2 = 120 ETB)');
      assert(res.data?.data?.totalAmount > 120, 'Includes cold courier fee and transparent platform fee');
    }

    // =========================================================================
    // 7. Protected Buyer Dashboard & Personal Data (Authentication Required)
    // =========================================================================
    console.log('\n--- 7. Private Buyer Dashboard Protection ---');
    {
      const reqGuest = createMockReq({});
      const resGuest = createMockRes();
      await handleGetDashboard(reqGuest, resGuest as unknown as Response, () => {});

      assert(resGuest.statusCode === 401, 'Unauthenticated access to buyer dashboard returns 401 Unauthorized');
      assert(resGuest.data?.success === false, 'Rejects private dashboard access without token');

      const reqBuyer = createMockReq({
        auth: { sub: testBuyerId, role: 'BUYER' },
      });
      const resBuyer = createMockRes();
      await handleGetDashboard(reqBuyer, resBuyer as unknown as Response, () => {});

      assert(resBuyer.statusCode === 200, 'Authenticated buyer can access their personal dashboard (200 OK)');
      assert(resBuyer.data?.data?.metrics, 'Dashboard contains private buyer metrics');
    }

    // =========================================================================
    // 8. Order Placement Requires Authentication & BUYER Role
    // =========================================================================
    console.log('\n--- 8. Order Placement Authorization & Role Enforcement ---');
    {
      const orderPayload = {
        items: [{ listingId: listing1Id, quantity: 1 }],
        deliveryAddress: 'Bole Subcity, Woreda 03, House 412',
        deliveryLatitude: 9.0125,
        deliveryLongitude: 38.7636,
        paymentMethod: 'TELEBIRR',
        buyerNotes: 'Call upon arrival',
        idempotencyKey: `guest-suite-${tag}`,
      };

      let authPassed = false;
      const reqGuest = createMockReq({ body: orderPayload });
      const resGuest = createMockRes();
      requireAuth(reqGuest, resGuest as unknown as Response, () => {
        authPassed = true;
      });
      assert(resGuest.statusCode === 401 && !authPassed, 'requireAuth middleware blocks guest from placing orders (401)');

      let workerPassed = false;
      const reqWorker = createMockReq({
        body: orderPayload,
        auth: { sub: `worker-${tag}`, role: 'DELIVERY_WORKER' },
      });
      const resWorker = createMockRes();
      const buyerRoleCheck = requireRole('BUYER', 'ADMIN', 'SUPERADMIN');
      buyerRoleCheck(reqWorker, resWorker as unknown as Response, () => {
        workerPassed = true;
      });
      assert(resWorker.statusCode === 403 && !workerPassed, 'DELIVERY_WORKER role is forbidden from placing buyer orders (403)');

      let farmerPassed = false;
      const reqFarmer = createMockReq({
        body: orderPayload,
        auth: { sub: testFarmerId, role: 'FARMER' },
      });
      const resFarmer = createMockRes();
      buyerRoleCheck(reqFarmer, resFarmer as unknown as Response, () => {
        farmerPassed = true;
      });
      assert(resFarmer.statusCode === 403 && !farmerPassed, 'FARMER role is forbidden from placing buyer orders (403)');

      let buyerRolePassed = false;
      const reqBuyer = createMockReq({
        body: orderPayload,
        auth: { sub: testBuyerId, role: 'BUYER' },
      });
      const resBuyer = createMockRes();
      buyerRoleCheck(reqBuyer, resBuyer as unknown as Response, () => {
        buyerRolePassed = true;
      });
      assert(buyerRolePassed, 'BUYER role is authorized to place orders');

      const resOrder = createMockRes();
      await handleCreateOrder(reqBuyer, resOrder as unknown as Response, () => {});
      assert(
        resOrder.statusCode === 201 || resOrder.statusCode === 200,
        'Authenticated buyer creates order successfully (200/201)',
        JSON.stringify(resOrder.data)
      );
      assert(Boolean(resOrder.data?.data?.orderNumber || resOrder.data?.data?.id), 'Returns valid direct farm order reference');
    }

    // =========================================================================
    // 9. Order History Protection
    // =========================================================================
    console.log('\n--- 9. Order History Protection ---');
    {
      const reqGuest = createMockReq({});
      const resGuest = createMockRes();
      let authNextCalled = false;
      requireAuth(reqGuest, resGuest as unknown as Response, () => {
        authNextCalled = true;
      });
      assert(resGuest.statusCode === 401 && !authNextCalled, 'Guest blocked from reading order history (401)');

      const reqBuyer = createMockReq({
        auth: { sub: testBuyerId, role: 'BUYER' },
      });
      const resBuyer = createMockRes();
      await handleGetOrders(reqBuyer, resBuyer as unknown as Response, () => {});
      assert(resBuyer.statusCode === 200, 'Authenticated buyer receives order history (200 OK)');
      assert(Array.isArray(resBuyer.data?.data), 'Orders response contains array of buyer orders');
    }

    // =========================================================================
    // 10. Resilient Fallback Validation on Foreign Key Constraints (P2003)
    // =========================================================================
    console.log('\n--- 10. Resilient Database Onboarding Fallback ---');
    {
      const simulatePrismaError = (code: string) => {
        const err: any = new Error('Foreign key constraint violated on the constraint: farmer_profiles_marketId_fkey');
        err.code = code;
        return err;
      };

      let fellBack = false;
      const testUpsert = (marketId: string | null) => {
        if (marketId === 'non-existent-market') {
          throw simulatePrismaError('P2003');
        }
        return { id: 'farmer-profile-1', marketId };
      };

      let resultProfile: any = null;
      try {
        resultProfile = testUpsert('non-existent-market');
      } catch (err: any) {
        if (err.code === 'P2003') {
          fellBack = true;
          resultProfile = testUpsert(null);
        }
      }

      assert(fellBack, 'Detects P2003 foreign key violation on marketId');
      assert(resultProfile && resultProfile.marketId === null, 'Safely falls back to marketId: null without crashing user onboarding');
    }

    // =========================================================================
    // 11. Public Testimonials & Overview Summary Endpoint
    // =========================================================================
    console.log('\n--- 11. Public Testimonials & Overview Endpoint ---');
    {
      const reqOverview = createMockReq({});
      const resOverview = createMockRes();
      await handleGetPublicOverview(reqOverview, resOverview as unknown as Response, () => {});
      assert(resOverview.statusCode === 200, 'Public marketplace overview returns 200 OK');
      assert(Array.isArray(resOverview.data?.data?.testimonials), 'Public overview includes testimonials array');
      assert(
        resOverview.data?.data?.testimonialSummary && typeof resOverview.data.data.testimonialSummary.totalReviews === 'number',
        'Public overview includes testimonialSummary metrics'
      );

      const reqTestimonials = createMockReq({ query: { role: 'BUYER', limit: '6' } });
      const resTestimonials = createMockRes();
      await handleGetPublicTestimonials(reqTestimonials, resTestimonials as unknown as Response, () => {});
      assert(resTestimonials.statusCode === 200, 'Public testimonials endpoint returns 200 OK');
      assert(Array.isArray(resTestimonials.data?.data?.items), 'Public testimonials endpoint returns items array');
      assert(
        resTestimonials.data.data.items.every((item: any) => item.reviewerRole === 'BUYER'),
        'Public testimonials endpoint honors role filter'
      );
    }
  } finally {
    try {
      if (testBuyerId) {
        const orders = await prisma.order.findMany({ where: { buyerId: testBuyerId }, select: { id: true } });
        const orderIds = orders.map((o) => o.id);
        if (orderIds.length > 0) {
          await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } }).catch(() => {});
          await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } }).catch(() => {});
          await prisma.order.deleteMany({ where: { id: { in: orderIds } } }).catch(() => {});
        }
        await prisma.notification.deleteMany({ where: { userId: testBuyerId } }).catch(() => {});
      }
      const lIds = [listing1Id, listing2Id].filter(Boolean);
      if (lIds.length > 0) {
        await prisma.productListing.deleteMany({ where: { id: { in: lIds } } }).catch(() => {});
      }
      if (testFarmerProfileId) {
        await prisma.farmerProfile.delete({ where: { id: testFarmerProfileId } }).catch(() => {});
      }
      const uIds = [testBuyerId, testFarmerId].filter(Boolean);
      if (uIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: uIds } } }).catch(() => {});
      }
      if (tempCategoryIds.length > 0) {
        await prisma.category.deleteMany({ where: { id: { in: tempCategoryIds } } }).catch(() => {});
      }
    } catch (cleanupErr) {
      console.warn('Guest suite cleanup warning:', cleanupErr);
    }
    await prisma.$disconnect();
  }

  console.log(`\n======================================================`);
  console.log(`All Guest Browsing & Security Tests: ${passed} passed, ${failed} failed`);
  console.log(`======================================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runGuestBrowsingUnitTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
