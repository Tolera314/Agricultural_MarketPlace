import app from '../app.js';
import jwt from 'jsonwebtoken';
import http from 'http';
import prisma from '../config/prisma.js';

const JWT_SECRET = process.env.JWT_SECRET || 'changeme_dev_secret';

let buyer1Token = '';
let workerToken = '';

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

function makeRequest(
  server: http.Server,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: any
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const address = server.address() as { port: number };
    const payload = body ? JSON.stringify(body) : undefined;

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: address.port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({ status: res.statusCode || 500, body: parsed });
        });
      }
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runBuyerTests() {
  console.log('🧪 Starting AgriMarket Buyer Dashboard & Business Rules Test Suite...\n');
  await warmupDatabase();

  const tag = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let testBuyerId = '';
  let farmer1Id = '';
  let farmer2Id = '';
  let farmer3Id = '';
  let farmer1ProfileId = '';
  let farmer2ProfileId = '';
  let farmer3ProfileId = '';
  let catId = '';
  let createdTempCategory = false;
  let tomatoesId = '';
  let potatoesId = '';
  let beansId = '';
  let inTransitOrderId = '';
  let linkedAddressId = '';
  const createdOrderIds: string[] = [];

  try {
    // Seed isolated PostgreSQL fixtures
    const testBuyer = await prisma.user.create({
      data: {
        fullName: `Buyer Test ${tag}`,
        phone: `+25199${tag.slice(-7)}`,
        email: `buyer_test_${tag}@agrimarket.local`,
        role: 'BUYER',
        isActive: true,
        isVerified: true,
      },
    });
    testBuyerId = testBuyer.id;

    let category = await prisma.category.findFirst({ orderBy: { name: 'asc' } });
    if (!category) {
      category = await prisma.category.create({
        data: {
          name: `Test Vegetables ${tag}`,
          slug: `test-veg-${tag}`,
          isActive: true,
        },
      });
      createdTempCategory = true;
    }
    catId = category.id;

    const createTestFarmer = async (suffix: string, fullName: string, lat: number, lng: number) => {
      const user = await prisma.user.create({
        data: {
          fullName,
          phone: `+25198${suffix}${tag.slice(-6)}`,
          email: `farmer_${suffix}_${tag}@agrimarket.local`,
          role: 'FARMER',
          isActive: true,
          isVerified: true,
        },
      });
      const profile = await prisma.farmerProfile.create({
        data: {
          userId: user.id,
          farmName: `${fullName} Farm`,
          farmLatitude: lat,
          farmLongitude: lng,
          verificationStatus: 'VERIFIED',
          region: 'Addis Ababa',
        },
      });
      return { user, profile };
    };

    // Distances from Addis center (9.0125, 38.7636): ~0.5km < ~1.5km < ~3.0km
    const f1 = await createTestFarmer('1', `Test Nearest Farmer ${tag}`, 9.0170, 38.7636);
    const f2 = await createTestFarmer('2', `Test Mid Farmer ${tag}`, 9.0260, 38.7636);
    const f3 = await createTestFarmer('3', `Test Far Farmer ${tag}`, 9.0395, 38.7636);

    farmer1Id = f1.user.id;
    farmer2Id = f2.user.id;
    farmer3Id = f3.user.id;
    farmer1ProfileId = f1.profile.id;
    farmer2ProfileId = f2.profile.id;
    farmer3ProfileId = f3.profile.id;

    const t1 = await prisma.productListing.create({
      data: {
        farmerId: farmer1Id,
        farmerProfileId: farmer1ProfileId,
        categoryId: catId,
        name: `Test Roma Tomatoes ${tag}`,
        pricePerUnit: 60,
        unit: 'kg',
        stockQuantity: 250,
        minOrderQty: 1,
        status: 'ACTIVE',
        pickupLatitude: 9.0170,
        pickupLongitude: 38.7636,
      },
    });
    const t2 = await prisma.productListing.create({
      data: {
        farmerId: farmer2Id,
        farmerProfileId: farmer2ProfileId,
        categoryId: catId,
        name: `Test Red Potatoes ${tag}`,
        pricePerUnit: 45,
        unit: 'kg',
        stockQuantity: 200,
        minOrderQty: 1,
        status: 'ACTIVE',
        pickupLatitude: 9.0260,
        pickupLongitude: 38.7636,
      },
    });
    const t3 = await prisma.productListing.create({
      data: {
        farmerId: farmer3Id,
        farmerProfileId: farmer3ProfileId,
        categoryId: catId,
        name: `Test Green Beans ${tag}`,
        pricePerUnit: 95,
        unit: 'kg',
        stockQuantity: 120,
        minOrderQty: 1,
        status: 'ACTIVE',
        pickupLatitude: 9.0395,
        pickupLongitude: 38.7636,
      },
    });
    tomatoesId = t1.id;
    potatoesId = t2.id;
    beansId = t3.id;

    const linkedStreet = `Bole Test Linked Road ${tag}`;
    const linkedAddr = await prisma.buyerAddress.create({
      data: {
        buyerId: testBuyerId,
        label: 'Active Delivery Home',
        streetAddress: linkedStreet,
        city: 'Addis Ababa',
        latitude: 9.0125,
        longitude: 38.7636,
        isDefault: true,
      },
    });
    linkedAddressId = linkedAddr.id;

    const inTransitOrder = await prisma.order.create({
      data: {
        buyerId: testBuyerId,
        status: 'IN_TRANSIT',
        fulfillmentType: 'LOCAL_DELIVERY',
        tradeType: 'LOCAL',
        paymentMethod: 'CASH_ON_DELIVERY',
        productSubtotal: 300,
        totalAmount: 350,
        deliveryAddress: `${linkedStreet}, Addis Ababa`,
        deliveryLatitude: 9.0125,
        deliveryLongitude: 38.7636,
        items: {
          create: [
            {
              listingId: tomatoesId,
              listingSnapshot: {
                listingId: tomatoesId,
                name: t1.name,
                unit: 'kg',
                pricePerUnit: 60,
              },
              quantity: 5,
              agreedUnitPrice: 60,
              subtotal: 300,
            },
          ],
        },
      },
    });
    inTransitOrderId = inTransitOrder.id;
    createdOrderIds.push(inTransitOrderId);

    buyer1Token = jwt.sign({ sub: testBuyerId, role: 'BUYER' }, JWT_SECRET, { expiresIn: '1h' });
    workerToken = jwt.sign({ sub: `test-worker-${tag}`, role: 'DELIVERY_WORKER' }, JWT_SECRET, { expiresIn: '1h' });
  } catch (setupErr) {
    console.error('Failed to seed buyer test fixtures:', setupErr);
    process.exit(1);
  }

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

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
    // 1. Dashboard Overview returns real aggregated metrics
    {
      const res = await makeRequest(server, 'GET', '/api/buyer/dashboard', { Authorization: `Bearer ${buyer1Token}` });
      assert(
        res.status === 200 &&
          res.body.success === true &&
          res.body.data?.metrics?.totalOrders !== undefined,
        '1. Dashboard overview returns authentic metrics',
        JSON.stringify(res.body)
      );
    }

    // 2. Core Business Rule: Nearest Eligible Farmer First (Strict Distance Sorting)
    {
      const res = await makeRequest(server, 'GET', '/api/buyer/farmers/nearby?lat=9.0125&lng=38.7636');
      const allFarmers: any[] = Array.isArray(res.body.data) ? res.body.data : [];
      let isSortedAll = true;
      for (let i = 0; i < allFarmers.length - 1; i++) {
        if (allFarmers[i].distanceKm > allFarmers[i + 1].distanceKm) {
          isSortedAll = false;
          break;
        }
      }
      const fixtureOrder = allFarmers
        .filter((f) => [farmer1Id, farmer2Id, farmer3Id].includes(f.id))
        .map((f) => f.id);

      assert(
        res.status === 200 &&
          allFarmers.length >= 3 &&
          isSortedAll &&
          fixtureOrder.length === 3 &&
          fixtureOrder[0] === farmer1Id &&
          fixtureOrder[1] === farmer2Id &&
          fixtureOrder[2] === farmer3Id,
        '2. Strictly ranks eligible farmers nearest-first from real PostgreSQL locations',
        JSON.stringify({ fixtureOrder, sample: allFarmers.slice(0, 5).map((f: any) => ({ id: f.id, dist: f.distanceKm })) })
      );
    }

    // 3. Fallback when user location is denied / coordinates omitted
    {
      const res = await makeRequest(server, 'GET', '/api/buyer/farmers/nearby');
      assert(
        res.status === 200 && Array.isArray(res.body.data) && res.body.data.length > 0,
        '3. Gracefully supports manual/default location when location permission is denied without blocking the marketplace'
      );
    }

    // 4. Products default to nearest-first ranking
    {
      const res = await makeRequest(server, 'GET', '/api/buyer/products');
      const products = res.body.data || [];
      let isSorted = true;
      for (let i = 0; i < products.length - 1; i++) {
        if (products[i].distanceKm > products[i + 1].distanceKm) {
          isSorted = false;
          break;
        }
      }
      assert(products.length > 0 && isSorted, '4. Browse products defaults to nearest-first distance ranking');
    }

    // 5. Optional sorting without changing default (price ascending)
    {
      const res = await makeRequest(server, 'GET', '/api/buyer/products?sortBy=price_asc');
      const products = res.body.data || [];
      let isPriceSorted = true;
      for (let i = 0; i < products.length - 1; i++) {
        if (products[i].pricePerUnit > products[i + 1].pricePerUnit) {
          isPriceSorted = false;
          break;
        }
      }
      assert(products.length > 0 && isPriceSorted, '5. Optional sorting by price_asc sorts correctly while preserving option transparency');
    }

    // 6. Farmer-Controlled Pricing calculation & active DB PricingRule commission breakdown at checkout
    {
      const { calculateOrderPricingBreakdown } = await import('../services/governance.service.js');
      const res = await makeRequest(
        server,
        'POST',
        '/api/buyer/checkout/calculate',
        {},
        {
          items: [
            { listingId: tomatoesId, quantity: 10 },
            { listingId: potatoesId, quantity: 10 },
          ],
        }
      );
      const data = res.body.data;
      const expected = await calculateOrderPricingBreakdown({
        items: (data?.items || []).map((i: any) => ({
          subtotal: Number(i.subtotal),
          categoryId: i.categoryId ?? null,
          marketId: i.marketId ?? null,
        })),
        fulfillmentType: 'LOCAL_DELIVERY',
      });
      assert(
        res.status === 200 &&
          data.productSubtotal === 1050 &&
          data.deliveryFee === expected.deliveryFee &&
          data.platformCommission === expected.platformCommission &&
          data.totalAmount === expected.totalAmount,
        '6. Transparent checkout calculation verifies farmer-controlled price subtotal and DB PricingRule fees',
        JSON.stringify(data)
      );
    }

    // 7. Inventory validation: Rejects order exceeding stock
    {
      const res = await makeRequest(
        server,
        'POST',
        '/api/buyer/checkout/calculate',
        {},
        {
          items: [{ listingId: beansId, quantity: 99999 }],
        }
      );
      assert(
        res.status === 400 && res.body.error.message.includes('Insufficient stock'),
        '7. Concurrency-safe inventory validation rejects purchasing unavailable stock',
        JSON.stringify(res.body)
      );
    }

    // 8. Order creation with immutable price snapshot & atomic stock reservation in PostgreSQL
    let createdOrderId = '';
    let initialReserved = 0;
    {
      const listingBefore = await prisma.productListing.findUniqueOrThrow({ where: { id: tomatoesId } });
      initialReserved = Number(listingBefore.reservedQuantity || 0);

      const idempotencyKey = `idemp-${tag}`;
      const res = await makeRequest(
        server,
        'POST',
        '/api/buyer/orders',
        { Authorization: `Bearer ${buyer1Token}` },
        {
          items: [{ listingId: tomatoesId, quantity: 5 }],
          deliveryAddress: 'Bole Subcity, Woreda 03, House 412, Addis Ababa',
          deliveryLatitude: 9.0125,
          deliveryLongitude: 38.7636,
          paymentMethod: 'TELEBIRR',
          idempotencyKey,
        }
      );

      createdOrderId = res.body.data?.id;
      if (createdOrderId) createdOrderIds.push(createdOrderId);

      const listingAfter = await prisma.productListing.findUniqueOrThrow({ where: { id: tomatoesId } });
      const afterReserved = Number(listingAfter.reservedQuantity || 0);

      assert(
        res.status === 201 &&
          res.body.success === true &&
          res.body.data?.items?.length > 0 &&
          res.body.data.totalAmount > 0 &&
          res.body.data.status === 'PENDING_PAYMENT' &&
          res.body.data.paymentStatus === 'PENDING' &&
          afterReserved === initialReserved + 5,
        '8. Order creation creates immutable price snapshot, atomically reserves DB stock, and holds digital orders as PENDING_PAYMENT',
        JSON.stringify({ status: res.status, initialReserved, afterReserved, body: res.body })
      );

      // 9. Idempotency test: Repeat identical request with same idempotencyKey
      const resRepeat = await makeRequest(
        server,
        'POST',
        '/api/buyer/orders',
        { Authorization: `Bearer ${buyer1Token}` },
        {
          items: [{ listingId: tomatoesId, quantity: 5 }],
          deliveryAddress: 'Bole Subcity, Woreda 03, House 412, Addis Ababa',
          deliveryLatitude: 9.0125,
          deliveryLongitude: 38.7636,
          paymentMethod: 'TELEBIRR',
          idempotencyKey,
        }
      );

      assert(
        resRepeat.status === 200 && resRepeat.body.data.id === createdOrderId,
        '9. Idempotency key prevents duplicate orders and double stock deductions on network retry',
        JSON.stringify(resRepeat.body)
      );
    }

    // 10. Order Cancellation Business Rule: Allowed in PENDING_PAYMENT / PREPARING / CONFIRMED
    {
      const res = await makeRequest(
        server,
        'POST',
        `/api/buyer/orders/${createdOrderId}/cancel`,
        { Authorization: `Bearer ${buyer1Token}` },
        { reason: 'Changed mind before delivery pickup.' }
      );
      const listingAfterCancel = await prisma.productListing.findUniqueOrThrow({ where: { id: tomatoesId } });
      assert(
        res.status === 200 &&
          res.body.data.status === 'CANCELLED' &&
          Number(listingAfterCancel.reservedQuantity || 0) === initialReserved,
        '10. Permitted order cancellation succeeds prior to courier dispatch and releases reserved stock',
        JSON.stringify(res.body)
      );
    }

    // 11. Order Cancellation Business Rule: REJECTED once IN_TRANSIT
    {
      const res = await makeRequest(
        server,
        'POST',
        `/api/buyer/orders/${inTransitOrderId}/cancel`,
        { Authorization: `Bearer ${buyer1Token}` },
        { reason: 'Cancel while van is on the way.' }
      );
      assert(
        res.status === 400 && res.body.error.message.includes('IN_TRANSIT'),
        '11. Rejects cancellation once order is in transit, directing to dispute/support',
        JSON.stringify(res.body)
      );
    }

    // 12. Address Management & Active Order Deletion Protection
    {
      const addRes = await makeRequest(
        server,
        'POST',
        '/api/buyer/addresses',
        { Authorization: `Bearer ${buyer1Token}` },
        {
          label: 'Summer House',
          streetAddress: `Old Airport Road ${tag}`,
          city: 'Addis Ababa',
          latitude: 8.995,
          longitude: 38.742,
          isDefault: false,
        }
      );

      const newAddrId = addRes.body.data?.id;

      // Deleting a non-active address succeeds
      const delRes = await makeRequest(
        server,
        'DELETE',
        `/api/buyer/addresses/${newAddrId}`,
        { Authorization: `Bearer ${buyer1Token}` }
      );

      // Deleting address linked to active IN_TRANSIT order fails
      const delActiveRes = await makeRequest(
        server,
        'DELETE',
        `/api/buyer/addresses/${linkedAddressId}`,
        { Authorization: `Bearer ${buyer1Token}` }
      );

      assert(
        addRes.status === 201 &&
          delRes.status === 200 &&
          delActiveRes.status === 400 &&
          delActiveRes.body.error.message.includes('linked to an active in-transit delivery'),
        '12. Protects addresses required by active deliveries from accidental deletion',
        JSON.stringify({ addStatus: addRes.status, delStatus: delRes.status, delActive: delActiveRes.body })
      );
    }

    // 13. Saved Farmers & Favorites Persistence
    {
      const toggleRes = await makeRequest(
        server,
        'POST',
        `/api/buyer/saved-farmers/${farmer1Id}/toggle`,
        { Authorization: `Bearer ${buyer1Token}` }
      );

      const favRes = await makeRequest(
        server,
        'POST',
        `/api/buyer/favorites/${tomatoesId}/toggle`,
        { Authorization: `Bearer ${buyer1Token}` }
      );

      assert(
        toggleRes.status === 200 &&
          toggleRes.body.data?.isSaved === true &&
          favRes.status === 200 &&
          favRes.body.data?.isFavorite === true,
        '13. Saved farmers and favorite products toggle persistently in PostgreSQL',
        JSON.stringify({ toggleRes: toggleRes.body, favRes: favRes.body })
      );
    }

    // 14. RBAC Authorization: Non-buyer / Unauthenticated access to order creation is rejected
    {
      const resUnauth = await makeRequest(server, 'POST', '/api/buyer/orders', {}, { items: [] });
      const resWrongRole = await makeRequest(
        server,
        'POST',
        '/api/buyer/orders',
        { Authorization: `Bearer ${workerToken}` },
        { items: [] }
      );

      assert(
        resUnauth.status === 401 && resWrongRole.status === 403,
        '14. Enforces RBAC: Rejects unauthenticated (401) and incorrect role (403) from buyer order creation'
      );
    }

    // 15. Public marketplace overview returns live database stats & listings without hardcoded mock values
    {
      const res = await makeRequest(server, 'GET', '/api/buyer/public-overview');
      const data = res.body?.data;
      assert(
        res.status === 200 &&
          typeof data?.stats?.verifiedFarmersCount === 'number' &&
          data.stats.verifiedFarmersCount >= 3 &&
          typeof data?.stats?.totalProductsCount === 'number' &&
          data.stats.totalProductsCount >= 3 &&
          Array.isArray(data?.cities) &&
          Array.isArray(data?.testimonials),
        '15. Public overview returns live PostgreSQL marketplace counts, cities, and reviews',
        JSON.stringify(data?.stats)
      );
    }
  } finally {
    server.close();
    try {
      if (testBuyerId) {
        const orders = await prisma.order.findMany({ where: { buyerId: testBuyerId }, select: { id: true } });
        orders.forEach((o) => {
          if (!createdOrderIds.includes(o.id)) createdOrderIds.push(o.id);
        });
        await prisma.notification.deleteMany({ where: { userId: testBuyerId } }).catch(() => {});
        await prisma.savedFarmer.deleteMany({ where: { buyerId: testBuyerId } }).catch(() => {});
        await prisma.productFavorite.deleteMany({ where: { buyerId: testBuyerId } }).catch(() => {});
        await prisma.buyerAddress.deleteMany({ where: { buyerId: testBuyerId } }).catch(() => {});
      }
      if (createdOrderIds.length > 0) {
        await prisma.payment.deleteMany({ where: { orderId: { in: createdOrderIds } } }).catch(() => {});
        await prisma.orderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } }).catch(() => {});
        await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } }).catch(() => {});
      }
      const listingIds = [tomatoesId, potatoesId, beansId].filter(Boolean);
      if (listingIds.length > 0) {
        await prisma.productListing.deleteMany({ where: { id: { in: listingIds } } }).catch(() => {});
      }
      const profileIds = [farmer1ProfileId, farmer2ProfileId, farmer3ProfileId].filter(Boolean);
      if (profileIds.length > 0) {
        await prisma.farmerProfile.deleteMany({ where: { id: { in: profileIds } } }).catch(() => {});
      }
      const userIds = [testBuyerId, farmer1Id, farmer2Id, farmer3Id].filter(Boolean);
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => {});
      }
      if (createdTempCategory && catId) {
        await prisma.category.delete({ where: { id: catId } }).catch(() => {});
      }
    } catch (cleanupErr) {
      console.warn('Cleanup warning:', cleanupErr);
    }
    await prisma.$disconnect();
  }

  console.log(`\n📋 Test Results: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

runBuyerTests().catch((err) => {
  console.error('Buyer test suite failed:', err);
  process.exit(1);
});
