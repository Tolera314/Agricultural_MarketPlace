import '../config/env.js';
import crypto from 'crypto';
import http from 'http';
import jwt from 'jsonwebtoken';
import app from '../app.js';
import prisma from '../config/prisma.js';
import { signQuotationToken } from '../services/logistics/pricing.service.js';

const JWT_SECRET = process.env.JWT_SECRET || 'changeme_dev_secret';

function makeRequest(
  server: http.Server,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: any
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const address = server.address() as { port: number };
    const payload = body !== undefined ? JSON.stringify(body) : undefined;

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
          let parsed: any = null;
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

async function runIntercityE2ETests() {
  console.log('\n🚛 =======================================================');
  console.log('   AgriMarket Inter-City Logistics Real DB + HTTP E2E Suite');
  console.log('   =======================================================\n');

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, label: string, detail?: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${label}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${label}`);
      if (detail) console.error(`     Detail: ${detail}`);
      failed++;
    }
  }

  const tag = `e2e_${Date.now()}`;
  const createdOrderIds: string[] = [];
  const createdShipmentIds: string[] = [];
  const createdUserIds: string[] = [];
  let createdListingIntercityId = '';
  let createdListingColdId = '';
  let createdListingLocalOnlyId = '';
  let createdRateId = '';

  try {
    // Wake serverless PostgreSQL compute cleanly if suspended
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await prisma.$queryRaw`SELECT 1`;
        break;
      } catch (warmErr) {
        if (attempt === 3) throw warmErr;
        await new Promise((r) => setTimeout(r, 1500));
      }
    }

    // Clean up any leftover synthetic E2E fixtures from previously interrupted test runs
    const orphanUsers = await prisma.user.findMany({
      where: { email: { contains: '_e2e_' } },
      select: { id: true },
    });
    if (orphanUsers.length > 0) {
      const orphanIds = orphanUsers.map((u) => u.id);
      const orphanOrders = await prisma.order.findMany({
        where: { buyerId: { in: orphanIds } },
        select: { id: true },
      });
      if (orphanOrders.length > 0) {
        const orphanOrdIds = orphanOrders.map((o) => o.id);
        const orphanShips = await prisma.shipment.findMany({
          where: { shipmentOrders: { some: { orderId: { in: orphanOrdIds } } } },
          select: { id: true },
        });
        await prisma.transportSettlement.deleteMany({ where: { orderId: { in: orphanOrdIds } } });
        await prisma.dispute.deleteMany({ where: { orderId: { in: orphanOrdIds } } });
        await prisma.order.deleteMany({ where: { id: { in: orphanOrdIds } } });
        if (orphanShips.length > 0) {
          await prisma.shipment.deleteMany({ where: { id: { in: orphanShips.map((s) => s.id) } } });
        }
      }
      await prisma.productListing.deleteMany({ where: { farmerId: { in: orphanIds } } });
      await prisma.notification.deleteMany({ where: { userId: { in: orphanIds } } });
      await prisma.auditLog.deleteMany({ where: { actorId: { in: orphanIds } } });
      await prisma.user.deleteMany({ where: { id: { in: orphanIds } } });
    }
    await prisma.transportRate.deleteMany({
      where: { name: { startsWith: 'Corridor Hawassa-DireDawa e2e_' } },
    });

    // Seed isolated synthetic users + category + listings for this E2E run
    const category = await prisma.category.findFirst();
    if (!category) throw new Error('Database has no Category rows; run npm run seed first.');

    const adminUser = await prisma.user.create({
      data: { fullName: `Admin ${tag}`, email: `admin_${tag}@test.et`, phone: `+251990${crypto.randomInt(100000, 999999)}`, role: 'ADMIN', isActive: true, isVerified: true, onboardingStatus: 'COMPLETED' },
    });
    const farmerUser = await prisma.user.create({
      data: { fullName: `Farmer ${tag}`, email: `farmer_${tag}@test.et`, phone: `+251991${crypto.randomInt(100000, 999999)}`, role: 'FARMER', isActive: true, isVerified: true, onboardingStatus: 'COMPLETED' },
    });
    const buyer1User = await prisma.user.create({
      data: { fullName: `Buyer1 ${tag}`, email: `buyer1_${tag}@test.et`, phone: `+251992${crypto.randomInt(100000, 999999)}`, role: 'BUYER', isActive: true, isVerified: true, onboardingStatus: 'COMPLETED' },
    });
    const buyer2User = await prisma.user.create({
      data: { fullName: `Buyer2 ${tag}`, email: `buyer2_${tag}@test.et`, phone: `+251993${crypto.randomInt(100000, 999999)}`, role: 'BUYER', isActive: true, isVerified: true, onboardingStatus: 'COMPLETED' },
    });
    const truckWorkerUser = await prisma.user.create({
      data: { fullName: `Carrier1 ${tag}`, email: `carrier1_${tag}@test.et`, phone: `+251994${crypto.randomInt(100000, 999999)}`, role: 'DELIVERY_WORKER', isActive: true, isVerified: true, onboardingStatus: 'COMPLETED' },
    });
    const unverifiedWorkerUser = await prisma.user.create({
      data: { fullName: `Unverified ${tag}`, email: `unv_${tag}@test.et`, phone: `+251995${crypto.randomInt(100000, 999999)}`, role: 'DELIVERY_WORKER', isActive: true, isVerified: true, onboardingStatus: 'PENDING_VERIFICATION' },
    });
    const bikeWorkerUser = await prisma.user.create({
      data: { fullName: `BikeCourier ${tag}`, email: `bike_${tag}@test.et`, phone: `+251996${crypto.randomInt(100000, 999999)}`, role: 'DELIVERY_WORKER', isActive: true, isVerified: true, onboardingStatus: 'COMPLETED' },
    });

    createdUserIds.push(adminUser.id, farmerUser.id, buyer1User.id, buyer2User.id, truckWorkerUser.id, unverifiedWorkerUser.id, bikeWorkerUser.id);

    const hawassaCity = await prisma.city.findFirst({ where: { name: { contains: 'Hawassa', mode: 'insensitive' } } });
    const hawassaMarket = hawassaCity
      ? await prisma.market.findFirst({ where: { cityId: hawassaCity.id } })
      : null;

    const farmerProfile = await prisma.farmerProfile.create({
      data: {
        userId: farmerUser.id,
        farmName: `Sidama Cooperative ${tag}`,
        farmLatitude: 7.0621,
        farmLongitude: 38.4764,
        marketId: hawassaMarket?.id || null,
        verificationStatus: 'VERIFIED',
      },
    });

    const listingBulk = await prisma.productListing.create({
      data: {
        farmerId: farmerUser.id,
        farmerProfileId: farmerProfile.id,
        categoryId: category.id,
        name: `E2E Sidama Maize ${tag}`,
        pricePerUnit: 35,
        unit: 'kg',
        stockQuantity: 15000,
        minOrderQty: 1,
        minBulkOrderQty: 100,
        intercityEligible: true,
        cargoVolumePerUnitM3: 0.002,
        handlingRequirement: 'BULK_GRAIN_SACK',
        status: 'ACTIVE',
        pickupLatitude: 7.0621,
        pickupLongitude: 38.4764,
      },
    });
    const listingCold = await prisma.productListing.create({
      data: {
        farmerId: farmerUser.id,
        farmerProfileId: farmerProfile.id,
        categoryId: category.id,
        name: `E2E Fresh Dairy/Greens ${tag}`,
        pricePerUnit: 120,
        unit: 'kg',
        stockQuantity: 3000,
        minOrderQty: 1,
        minBulkOrderQty: 50,
        intercityEligible: true,
        cargoVolumePerUnitM3: 0.003,
        handlingRequirement: 'COLD_CHAIN_REFRIGERATED',
        status: 'ACTIVE',
        pickupLatitude: 7.0621,
        pickupLongitude: 38.4764,
      },
    });
    const listingLocalOnly = await prisma.productListing.create({
      data: {
        farmerId: farmerUser.id,
        farmerProfileId: farmerProfile.id,
        categoryId: category.id,
        name: `E2E Local Only Tomatoes ${tag}`,
        pricePerUnit: 40,
        unit: 'kg',
        stockQuantity: 500,
        minOrderQty: 1,
        intercityEligible: false,
        handlingRequirement: 'STANDARD_DRY',
        status: 'ACTIVE',
        pickupLatitude: 7.0621,
        pickupLongitude: 38.4764,
      },
    });

    createdListingIntercityId = listingBulk.id;
    createdListingColdId = listingCold.id;
    createdListingLocalOnlyId = listingLocalOnly.id;

    // Unified DeliveryWorkerProfiles (verified dry truck, unverified truck, verified motorcycle)
    await prisma.deliveryWorkerProfile.create({
      data: {
        userId: truckWorkerUser.id,
        vehicleType: 'TRUCK',
        vehiclePlate: `E2E-${crypto.randomInt(1000, 9999)}-AA`,
        vehicleCapacityKg: 5000,
        usableCargoVolumeM3: 30,
        hasRefrigeration: false,
        operatingCities: ['Hawassa', 'Addis Ababa'],
        availability: 'ONLINE',
        verificationStatus: 'VERIFIED',
      },
    });
    await prisma.deliveryWorkerProfile.create({
      data: {
        userId: unverifiedWorkerUser.id,
        vehicleType: 'TRUCK',
        vehiclePlate: `E2E-UNV-${crypto.randomInt(1000, 9999)}`,
        vehicleCapacityKg: 5000,
        usableCargoVolumeM3: 30,
        hasRefrigeration: true,
        operatingCities: ['Hawassa', 'Addis Ababa'],
        verificationStatus: 'PENDING',
      },
    });
    await prisma.deliveryWorkerProfile.create({
      data: {
        userId: bikeWorkerUser.id,
        vehicleType: 'MOTORCYCLE',
        vehiclePlate: `E2E-MK-${crypto.randomInt(1000, 9999)}`,
        vehicleCapacityKg: 50,
        availability: 'ONLINE',
        verificationStatus: 'VERIFIED',
      },
    });

    process.env.PAYMENT_SANDBOX_MODE = process.env.PAYMENT_SANDBOX_MODE || 'true';
    process.env.PAYMENT_SIMULATION_ENABLED = process.env.PAYMENT_SIMULATION_ENABLED || 'true';
    process.env.CHAPA_WEBHOOK_SECRET = process.env.CHAPA_WEBHOOK_SECRET || 'test_chapa_webhook_secret_phase0';

    const adminToken = jwt.sign({ sub: adminUser.id, role: 'ADMIN' }, JWT_SECRET, { expiresIn: '1h' });
    const farmerToken = jwt.sign({ sub: farmerUser.id, role: 'FARMER' }, JWT_SECRET, { expiresIn: '1h' });
    const buyer1Token = jwt.sign({ sub: buyer1User.id, role: 'BUYER' }, JWT_SECRET, { expiresIn: '1h' });
    const buyer2Token = jwt.sign({ sub: buyer2User.id, role: 'BUYER' }, JWT_SECRET, { expiresIn: '1h' });
    const carrier1Token = jwt.sign({ sub: truckWorkerUser.id, role: 'DELIVERY_WORKER' }, JWT_SECRET, { expiresIn: '1h' });
    const unverifiedCarrierToken = jwt.sign({ sub: unverifiedWorkerUser.id, role: 'DELIVERY_WORKER' }, JWT_SECRET, { expiresIn: '1h' });
    const bikeWorkerToken = jwt.sign({ sub: bikeWorkerUser.id, role: 'DELIVERY_WORKER' }, JWT_SECRET, { expiresIn: '1h' });

    const authHeader = (tok: string) => ({ Authorization: `Bearer ${tok}` });

    // ─── TEST A: Fulfillment Classification & Unfulfillable Enforcement ─────
    console.log('\n--- Test A: Fulfillment Classification & Checkout Rules ---');

    const { calculateOrderPricingBreakdown } = await import('../services/governance.service.js');
    const localCalc = await makeRequest(server, 'POST', '/api/buyer/checkout/calculate', authHeader(buyer1Token), {
      items: [{ listingId: listingLocalOnly.id, quantity: 20 }],
      destinationCity: 'Hawassa',
      destinationLat: 7.065,
      destinationLng: 38.48,
    });
    const expectedLocalPricing = await calculateOrderPricingBreakdown({
      items: (localCalc.body.data?.items || []).map((i: any) => ({
        subtotal: Number(i.subtotal),
        categoryId: i.categoryId ?? null,
        marketId: i.marketId ?? null,
      })),
      fulfillmentType: 'LOCAL_DELIVERY',
    });
    assert(
      localCalc.status === 200 &&
        localCalc.body.data?.fulfillmentType === 'LOCAL_DELIVERY' &&
        localCalc.body.data?.deliveryFee === expectedLocalPricing.deliveryFee &&
        localCalc.body.data?.platformCommission === expectedLocalPricing.platformCommission,
      'Local same-city order routes cleanly to LOCAL_DELIVERY without intercity coercion'
    );

    const crossCityLocalOnly = await makeRequest(server, 'POST', '/api/buyer/checkout/calculate', authHeader(buyer1Token), {
      items: [{ listingId: listingLocalOnly.id, quantity: 20 }],
      destinationCity: 'Addis Ababa',
      destinationLat: 9.0108,
      destinationLng: 38.7613,
    });
    assert(
      crossCityLocalOnly.status === 200 &&
        crossCityLocalOnly.body.data?.fulfillmentType === 'UNFULFILLABLE' &&
        crossCityLocalOnly.body.data?.isFulfillable === false,
      'Cross-city local-only item is flagged UNFULFILLABLE with farmer guidance'
    );

    const belowBulkCalc = await makeRequest(server, 'POST', '/api/buyer/checkout/calculate', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 30 }],
      destinationCity: 'Addis Ababa',
      destinationLat: 9.0108,
      destinationLng: 38.7613,
    });
    assert(
      belowBulkCalc.status === 200 && belowBulkCalc.body.data?.fulfillmentType === 'UNFULFILLABLE',
      'Inter-city order below minBulkOrderQty (30 < 100 kg) is rejected cleanly'
    );

    const validQuoteRes = await makeRequest(server, 'POST', '/api/buyer/checkout/calculate', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 500 }],
      destinationCity: 'Addis Ababa',
      destinationLat: 9.0108,
      destinationLng: 38.7613,
    });
    assert(
      validQuoteRes.status === 200 &&
        validQuoteRes.body.data?.fulfillmentType === 'INTERCITY_BULK' &&
        validQuoteRes.body.data?.transportBreakdown?.quotationToken &&
        validQuoteRes.body.data?.transportFee > 0,
      'Valid 500 kg Hawassa -> Addis Ababa checkout returns itemized V1 Fixed quote & signed token'
    );

    // ─── TEST B: Admin Rate CRUD, Versioning, Overlap & Quote Immutability ───
    console.log('\n--- Test B: Rate Governance, Tampered/Expired Quote & Snapshot Immutability ---');

    const badRateCreate = await makeRequest(server, 'POST', '/api/logistics/admin/rates', authHeader(adminToken), {
      name: `Overlap Corridor ${tag}`,
      vehicleCategory: 'MEDIUM_TRUCK_ISUZU_5T',
      minDistanceKm: 100,
      maxDistanceKm: 500,
      basePickupFee: 1500,
      ratePerKm: 50,
    });
    assert(
      badRateCreate.status === 409,
      'Overlapping distance band against active seeded National Medium Truck rule returns 409 conflict'
    );

    const customRateRes = await makeRequest(server, 'POST', '/api/logistics/admin/rates', authHeader(adminToken), {
      name: `Corridor Hawassa-DireDawa ${tag}`,
      originCityName: 'Hawassa',
      destinationCityName: 'Dire Dawa',
      vehicleCategory: 'MEDIUM_TRUCK_ISUZU_5T',
      minDistanceKm: 0,
      maxDistanceKm: 900,
      basePickupFee: 1900,
      ratePerKm: 44,
      ratePerKg: 1.1,
      additionalPickupFee: 300,
      loadingUnloadingFee: 450,
    });
    createdRateId = customRateRes.body?.data?.id || '';
    assert(
      customRateRes.status === 201 && Boolean(createdRateId),
      'POST /api/logistics/admin/rates validates and creates corridor-specific fixed tariff cleanly'
    );

    // Tampered quotationToken rejected
    const tamperedOrderRes = await makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 500 }],
      deliveryAddress: 'Bole Cargo Terminal, Addis Ababa',
      destinationCity: 'Addis Ababa',
      deliveryLatitude: 9.0108,
      deliveryLongitude: 38.7613,
      paymentMethod: 'CHAPA',
      quotationToken: `${validQuoteRes.body.data.transportBreakdown.quotationToken}tamper`,
    });
    assert(
      tamperedOrderRes.status === 400,
      'Tampered quotationToken is strictly rejected (400 QUOTATION_TAMPERED)'
    );

    // Expired quotationToken rejected
    const expiredToken = signQuotationToken({
      originCity: 'Hawassa',
      destCity: 'Addis Ababa',
      totalCost: validQuoteRes.body.data.transportFee,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const expiredOrderRes = await makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 500 }],
      deliveryAddress: 'Bole Cargo Terminal, Addis Ababa',
      destinationCity: 'Addis Ababa',
      deliveryLatitude: 9.0108,
      deliveryLongitude: 38.7613,
      paymentMethod: 'CHAPA',
      quotationToken: expiredToken,
    });
    assert(
      expiredOrderRes.status === 409,
      'Expired quotationToken returns 409 conflict requiring recalculation'
    );

    // ─── TEST C: Stock Reservation, Failed Payment Release, & Webhook Idempotency ───
    console.log('\n--- Test C: Inventory Reservation, Failed Payment Release & Idempotent Webhook ---');

    // Order with Chapa and immediate failed webhook test
    const failOrderRes = await makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 500 }],
      deliveryAddress: 'Mercato Depot, Addis Ababa',
      destinationCity: 'Addis Ababa',
      deliveryLatitude: 9.0108,
      deliveryLongitude: 38.7613,
      paymentMethod: 'CHAPA',
      quotationToken: validQuoteRes.body.data.transportBreakdown.quotationToken,
      idempotencyKey: `${tag}-fail-ord`,
    });
    const failOrderId = failOrderRes.body?.data?.id;
    createdOrderIds.push(failOrderId);

    const afterReserveListing = await prisma.productListing.findUnique({ where: { id: listingBulk.id } });
    assert(
      failOrderRes.status === 201 && Number(afterReserveListing?.reservedQuantity) === 500 && Number(afterReserveListing?.stockQuantity) === 15000,
      'Creating CHAPA inter-city order atomically reserves 500 kg (stockQuantity stays 15,000 until payment verified)'
    );

    if (failOrderRes.body?.data?.adminApproval?.id) {
      await makeRequest(
        server,
        'PATCH',
        `/api/admin/intercity/approvals/${failOrderRes.body.data.adminApproval.id}`,
        authHeader(adminToken),
        { decision: 'APPROVED', notes: 'E2E route approval' }
      );
    }

    const chapaInitFail = await makeRequest(server, 'POST', '/api/payment/chapa/initialize', authHeader(buyer1Token), {
      orderId: failOrderId,
    });
    const failTxRef = chapaInitFail.body?.data?.txRef;

    // Simulate Chapa failure webhook
    const rawWebhookSecret = (process.env.CHAPA_WEBHOOK_SECRET || process.env.CHAPA_SECRET_KEY || '').split('#')[0]!.trim();
    const failPayload = { tx_ref: failTxRef, status: 'failed', event: 'charge.failed' };
    const failSig = crypto.createHmac('sha256', rawWebhookSecret).update(JSON.stringify(failPayload)).digest('hex');
    await makeRequest(server, 'POST', '/api/payment/chapa/webhook', { 'x-chapa-signature': failSig }, failPayload);

    const afterFailListing = await prisma.productListing.findUnique({ where: { id: listingBulk.id } });
    const failShipmentsCount = await prisma.shipmentOrder.count({ where: { orderId: failOrderId } });
    assert(
      Number(afterFailListing?.reservedQuantity) === 0 && failShipmentsCount === 0,
      'Failed payment webhook releases reserved inventory to 0 and creates ZERO shipments'
    );

    // Concurrent overselling check: create 2 parallel orders requesting 10,000 kg each against 15,000 kg
    // Missing quotationToken rejected on inter-city checkout
    const missingTokenOrderRes = await makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer1Token), {
      items: [{ listingId: listingCold.id, quantity: 2000 }],
      deliveryAddress: 'Addis Ababa Cold Hub',
      destinationCity: 'Addis Ababa',
      deliveryLatitude: 9.0108,
      deliveryLongitude: 38.7613,
      paymentMethod: 'CHAPA',
    });
    assert(
      missingTokenOrderRes.status === 400 && missingTokenOrderRes.body?.error?.code === 'QUOTATION_REQUIRED',
      'Inter-city checkout without quotationToken is rejected (400 QUOTATION_REQUIRED)'
    );

    const coldQuoteRes = await makeRequest(server, 'POST', '/api/buyer/checkout/calculate', authHeader(buyer1Token), {
      items: [{ listingId: listingCold.id, quantity: 2000 }],
      destinationCity: 'Addis Ababa',
      destinationLat: 9.0108,
      destinationLng: 38.7613,
    });
    const coldToken = coldQuoteRes.body?.data?.transportBreakdown?.quotationToken;

    const oversellRes = await Promise.all([
      makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer1Token), {
        items: [{ listingId: listingCold.id, quantity: 2000 }], // stock = 3000
        deliveryAddress: 'Addis Ababa Cold Hub',
        destinationCity: 'Addis Ababa',
        deliveryLatitude: 9.0108,
        deliveryLongitude: 38.7613,
        quotationToken: coldToken,
        paymentMethod: 'CHAPA',
      }),
      makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer2Token), {
        items: [{ listingId: listingCold.id, quantity: 2000 }],
        deliveryAddress: 'Addis Ababa Cold Hub 2',
        destinationCity: 'Addis Ababa',
        deliveryLatitude: 9.0108,
        deliveryLongitude: 38.7613,
        quotationToken: coldToken,
        paymentMethod: 'CHAPA',
      }),
    ]);
    for (const r of oversellRes) {
      if (r.body?.data?.id) createdOrderIds.push(r.body.data.id);
    }
    const succeededParallel = oversellRes.filter((r) => r.status === 201);
    const rejectedParallel = oversellRes.filter((r) => r.status === 400);
    assert(
      succeededParallel.length === 1 && rejectedParallel.length === 1,
      'Concurrent orders exceeding available stock allow exactly 1 winner and atomically reject 1 loser (400 INSUFFICIENT_STOCK)'
    );

    // ─── TEST D: Full End-to-End Lifecycle + IDOR Security + Driver/Carrier Rules ───
    console.log('\n--- Test D: End-to-End Inter-City Trade, Duplicate Webhooks & IDOR Security ---');

    const ordRes = await makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 500 }],
      deliveryAddress: 'Addis Ababa Merkato Terminal',
      destinationCity: 'Addis Ababa',
      deliveryLatitude: 9.0108,
      deliveryLongitude: 38.7613,
      paymentMethod: 'CHAPA',
      quotationToken: validQuoteRes.body.data.transportBreakdown.quotationToken,
      idempotencyKey: `${tag}-main-ord`,
    });
    const mainOrderId = ordRes.body?.data?.id;
    createdOrderIds.push(mainOrderId);
    const originalSnapTotal = Number(ordRes.body?.data?.quotationSnapshot?.totalTransportCost || 0);

    // Admin updates rate AFTER order was confirmed -> old snapshot MUST stay unchanged
    await makeRequest(server, 'PATCH', `/api/logistics/admin/rates/${createdRateId}`, authHeader(adminToken), {
      ratePerKm: 99,
      changeReason: 'E2E check quote snapshot immutability',
    });
    const snapInDb = await prisma.quotationSnapshot.findUnique({ where: { orderId: mainOrderId } });
    assert(
      Number(snapInDb?.totalTransportCost) === originalSnapTotal,
      'Confirmed QuotationSnapshot stays 100% immutable when admin updates tariffs later'
    );

    if (ordRes.body?.data?.adminApproval?.id) {
      await makeRequest(
        server,
        'PATCH',
        `/api/admin/intercity/approvals/${ordRes.body.data.adminApproval.id}`,
        authHeader(adminToken),
        { decision: 'APPROVED', notes: 'E2E approve before Chapa' }
      );
    }

    // Initialize + payment auth/IDOR checks + simulate payment twice (duplicate webhook idempotency)
    const chapaInit = await makeRequest(server, 'POST', '/api/payment/chapa/initialize', authHeader(buyer1Token), {
      orderId: mainOrderId,
    });
    const txRef = chapaInit.body?.data?.txRef;

    const anonVerifyRes = await makeRequest(server, 'GET', `/api/payment/chapa/verify/${txRef}`, {});
    const idorVerifyRes = await makeRequest(server, 'GET', `/api/payment/chapa/verify/${txRef}`, authHeader(buyer2Token));
    const buyer1SimRes = await makeRequest(server, 'POST', '/api/payment/simulate-success', authHeader(buyer1Token), { txRef });
    const idorSimRes = await makeRequest(server, 'POST', '/api/payment/simulate-success', authHeader(buyer2Token), { txRef });
    assert(
      anonVerifyRes.status === 401 && idorVerifyRes.status === 403 && buyer1SimRes.status === 403 && idorSimRes.status === 403,
      'Payment verification/simulation enforces authentication (401), buyer ownership (403), and admin-only simulation (403)'
    );

    const sim1 = await makeRequest(server, 'POST', '/api/payment/simulate-success', authHeader(adminToken), { txRef });
    const sim2 = await makeRequest(server, 'POST', '/api/payment/simulate-success', authHeader(adminToken), { txRef });
    const shipmentLinks = await prisma.shipmentOrder.findMany({ where: { orderId: mainOrderId } });
    const mainShipmentId = shipmentLinks[0]?.shipmentId || '';
    const mainShipmentOrderId = shipmentLinks[0]?.id || '';
    if (mainShipmentId) createdShipmentIds.push(mainShipmentId);

    assert(
      sim1.status === 200 && sim2.status === 200 && sim2.body.data?.alreadyProcessed === true && shipmentLinks.length === 1,
      'Duplicate payment confirmation executes idempotently and creates exactly 1 physical Shipment'
    );

    // Security IDOR checks
    const idorBuyer2 = await makeRequest(server, 'GET', `/api/logistics/buyer/shipment/${mainOrderId}`, authHeader(buyer2Token));
    assert(idorBuyer2.status === 403, 'IDOR Check: Buyer 2 cannot read Buyer 1 shipment or delivery OTP (403)');

    const idorCarrier = await makeRequest(server, 'GET', `/api/logistics/shipments/${mainShipmentId}`, authHeader(unverifiedCarrierToken));
    assert(idorCarrier.status === 403, 'IDOR Check: Unassigned/unrelated carrier cannot inspect shipment details (403)');

    // Unverified delivery worker blocked from claiming
    const unverifiedClaim = await makeRequest(server, 'POST', `/api/logistics/shipments/${mainShipmentId}/accept`, authHeader(unverifiedCarrierToken), {});
    assert(
      unverifiedClaim.status === 403,
      'Security Check: Unverified delivery worker blocked from claiming open shipments (403)'
    );

    // Verified motorcycle courier blocked from inter-city bulk freight (wrong vehicle / max kg)
    const bikeClaim = await makeRequest(server, 'POST', `/api/logistics/shipments/${mainShipmentId}/accept`, authHeader(bikeWorkerToken), {});
    assert(
      bikeClaim.status === 403,
      'Capability Check: Motorcycle courier blocked from claiming inter-city bulk freight (403)'
    );

    // Valid claim by verified truck delivery worker
    const acceptRes = await makeRequest(server, 'POST', `/api/logistics/shipments/${mainShipmentId}/accept`, authHeader(carrier1Token), {});
    assert(
      acceptRes.status === 200 && acceptRes.body?.data?.status === 'SCHEDULED',
      'Verified truck delivery worker accepts open shipment -> SCHEDULED'
    );

    // Cold-chain vehicle compatibility check: assign dry truck to cold-chain order -> rejected!
    const coldWinnerOrderId = succeededParallel[0]!.body.data.id;
    const coldWinnerApprovalId = succeededParallel[0]!.body.data.adminApproval?.id;
    if (coldWinnerApprovalId) {
      await makeRequest(
        server,
        'PATCH',
        `/api/admin/intercity/approvals/${coldWinnerApprovalId}`,
        authHeader(adminToken),
        { decision: 'APPROVED', notes: 'E2E cold winner approval' }
      );
    }
    const coldWinnerBuyerTok = succeededParallel[0] === oversellRes[0] ? buyer1Token : buyer2Token;
    const coldPay = await makeRequest(server, 'POST', '/api/payment/chapa/initialize', authHeader(coldWinnerBuyerTok), {
      orderId: coldWinnerOrderId,
    });
    if (coldPay.body?.data?.txRef) {
      await makeRequest(server, 'POST', '/api/payment/simulate-success', authHeader(adminToken), {
        txRef: coldPay.body.data.txRef,
      });
    }
    const coldShipLink = await prisma.shipmentOrder.findFirst({ where: { orderId: coldWinnerOrderId } });
    if (coldShipLink) createdShipmentIds.push(coldShipLink.shipmentId);

    if (coldShipLink) {
      // Dry truck worker (hasRefrigeration=false) rejected from cold-chain freight
      const badColdAssign = await makeRequest(server, 'POST', `/api/logistics/shipments/${coldShipLink.shipmentId}/accept`, authHeader(carrier1Token), {});
      assert(
        badColdAssign.status === 400,
        'Cold-chain freight rejects assignment of non-refrigerated truck (400 COLD_CHAIN_REQUIRED)'
      );
    }

    // Farmer confirms availability
    const availConfirm = await makeRequest(server, 'PATCH', `/api/logistics/farmer/orders/${mainOrderId}/confirm-availability`, authHeader(farmerToken));
    assert(availConfirm.status === 200, 'Farmer confirms produce harvest availability');

    // Pickup handover confirmation
    const pickups = await prisma.shipmentPickup.findMany({ where: { shipmentId: mainShipmentId } });
    const confirmPickupRes = await makeRequest(
      server,
      'POST',
      `/api/logistics/shipments/${mainShipmentId}/pickups/${pickups[0]!.id}/confirm`,
      authHeader(carrier1Token),
      { collectedQuantityKg: 500, packageCount: 10, cargoCondition: 'GOOD', notes: 'E2E loaded scale checked' }
    );
    assert(confirmPickupRes.status === 200, 'Carrier/Farmer pickup handover transitions shipment to READY_FOR_DISPATCH');

    // Carrier tries to set DELIVERED directly without Buyer OTP -> 403 FORBIDDEN!
    await makeRequest(server, 'POST', `/api/logistics/shipments/${mainShipmentId}/milestone`, authHeader(carrier1Token), { status: 'IN_TRANSIT' });
    await makeRequest(server, 'POST', `/api/logistics/shipments/${mainShipmentId}/milestone`, authHeader(carrier1Token), { status: 'ARRIVED' });
    await makeRequest(server, 'POST', `/api/logistics/shipments/${mainShipmentId}/milestone`, authHeader(carrier1Token), { status: 'UNLOADING' });

    const illegalDriverDeliver = await makeRequest(server, 'POST', `/api/logistics/shipments/${mainShipmentId}/milestone`, authHeader(carrier1Token), { status: 'DELIVERED' });
    assert(
      illegalDriverDeliver.status === 403,
      'Security Check: Driver/Provider CANNOT manually mark shipment DELIVERED without Buyer OTP (403)'
    );

    // Buyer reads private tracking + OTP, tests wrong OTP once, then verifies full weight cleanly
    const buyerTrackRes = await makeRequest(server, 'GET', `/api/logistics/buyer/shipment/${mainOrderId}`, authHeader(buyer1Token));
    const validOtp = buyerTrackRes.body?.data?.deliveryOtp;

    const wrongOtpRes = await makeRequest(server, 'POST', '/api/logistics/shipments/deliver', authHeader(buyer1Token), {
      shipmentOrderId: mainShipmentOrderId,
      otpCode: '000000',
      receivedQuantityKg: 500,
    });
    const mainOrdCheck = await prisma.order.findUnique({ where: { id: mainOrderId } });
    assert(
      wrongOtpRes.status === 400 && mainOrdCheck?.deliveryOtpAttempts === 1,
      'Wrong OTP increments brute-force attempt counter and rejects delivery'
    );

    const goodDeliverRes = await makeRequest(server, 'POST', '/api/logistics/shipments/deliver', authHeader(buyer1Token), {
      shipmentOrderId: mainShipmentOrderId,
      otpCode: validOtp,
      receivedQuantityKg: 500,
      cargoCondition: 'SATISFACTORY',
    });
    const completedOrder = await prisma.order.findUnique({ where: { id: mainOrderId } });
    const completedShipment = await prisma.shipment.findUnique({ where: { id: mainShipmentId } });
    const completedSettlement = await prisma.transportSettlement.findFirst({ where: { orderId: mainOrderId } });

    assert(
      goodDeliverRes.status === 200 &&
        completedOrder?.status === 'DELIVERED' &&
        completedShipment?.status === 'DELIVERED' &&
        completedSettlement?.status === 'ELIGIBLE_FOR_PAYOUT' &&
        completedOrder?.deliveryOtp === null,
      'Valid Buyer OTP + full scale weight completes Order/Shipment as DELIVERED, clears OTP, and unlocks payout'
    );

    // ─── TEST E & H: Consolidation + Roadside Incident Reporting ──────────
    console.log('\n--- Test E & H: Corridor Consolidation + Roadside Incident Handling ---');

    // Verify digital non-Chapa payment methods (e.g. TELEBIRR) remain PENDING_PAYMENT until verified
    const telebirrHoldQuote = await makeRequest(server, 'POST', '/api/buyer/checkout/calculate', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 400 }],
      destinationCity: 'Addis Ababa',
      destinationLat: 9.0108,
      destinationLng: 38.7613,
    });
    const telebirrHoldToken = telebirrHoldQuote.body?.data?.transportBreakdown?.quotationToken;
    const telebirrHoldRes = await makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 400 }],
      deliveryAddress: 'Addis Ababa Unpaid Hold',
      destinationCity: 'Addis Ababa',
      deliveryLatitude: 9.0108,
      deliveryLongitude: 38.7613,
      quotationToken: telebirrHoldToken,
      paymentMethod: 'TELEBIRR',
      idempotencyKey: `${tag}-telebirr-hold`,
    });
    if (telebirrHoldRes.body?.data?.id) createdOrderIds.push(telebirrHoldRes.body.data.id);
    assert(
      telebirrHoldRes.status === 201 &&
        (telebirrHoldRes.body?.data?.status === 'PENDING_PAYMENT' || telebirrHoldRes.body?.data?.status === 'PENDING_APPROVAL') &&
        telebirrHoldRes.body?.data?.paymentStatus === 'PENDING',
      'Digital TELEBIRR checkout remains PENDING_PAYMENT / unpaid until verified'
    );

    // Create 2 direct CONFIRMED (CASH_ON_DELIVERY) orders on Hawassa -> Addis Ababa cleanly for consolidation queue
    const quote1Res = await makeRequest(server, 'POST', '/api/buyer/checkout/calculate', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 400 }],
      destinationCity: 'Addis Ababa',
      destinationLat: 9.0108,
      destinationLng: 38.7613,
    });
    const quote2Res = await makeRequest(server, 'POST', '/api/buyer/checkout/calculate', authHeader(buyer2Token), {
      items: [{ listingId: listingBulk.id, quantity: 600 }],
      destinationCity: 'Addis Ababa',
      destinationLat: 9.0108,
      destinationLng: 38.7613,
    });

    const consOrd1Res = await makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 400 }],
      deliveryAddress: 'Addis Ababa Terminal A',
      destinationCity: 'Addis Ababa',
      deliveryLatitude: 9.0108,
      deliveryLongitude: 38.7613,
      quotationToken: quote1Res.body?.data?.transportBreakdown?.quotationToken,
      paymentMethod: 'CASH_ON_DELIVERY',
      idempotencyKey: `${tag}-con1`,
    });
    const consOrd2Res = await makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer2Token), {
      items: [{ listingId: listingBulk.id, quantity: 600 }],
      deliveryAddress: 'Addis Ababa Terminal B',
      destinationCity: 'Addis Ababa',
      deliveryLatitude: 9.0108,
      deliveryLongitude: 38.7613,
      quotationToken: quote2Res.body?.data?.transportBreakdown?.quotationToken,
      paymentMethod: 'CASH_ON_DELIVERY',
      idempotencyKey: `${tag}-con2`,
    });
    const co1 = consOrd1Res.body?.data?.id;
    const co2 = consOrd2Res.body?.data?.id;
    if (co1) createdOrderIds.push(co1);
    if (co2) createdOrderIds.push(co2);
    assert(Boolean(co1 && co2), 'Consolidation test orders co1 & co2 created in PostgreSQL');

    if (consOrd1Res.body?.data?.adminApproval?.id) {
      await makeRequest(server, 'PATCH', `/api/admin/intercity/approvals/${consOrd1Res.body.data.adminApproval.id}`, authHeader(adminToken), { decision: 'APPROVED', notes: 'Approve co1' });
    }
    if (consOrd2Res.body?.data?.adminApproval?.id) {
      await makeRequest(server, 'PATCH', `/api/admin/intercity/approvals/${consOrd2Res.body.data.adminApproval.id}`, authHeader(adminToken), { decision: 'APPROVED', notes: 'Approve co2' });
    }

    // Cancel initial unallocated auto-shipments on co1 & co2 cleanly so they appear in admin consolidation candidates
    const validCoIds = [co1, co2].filter(Boolean);
    const autoShipments = validCoIds.length > 0
      ? await prisma.shipment.findMany({
          where: { shipmentOrders: { some: { orderId: { in: validCoIds } } } },
          select: { id: true },
        })
      : [];
    for (const s of autoShipments) createdShipmentIds.push(s.id);
    await prisma.shipment.updateMany({
      where: { id: { in: autoShipments.map((s) => s.id) } },
      data: { status: 'CANCELLED' },
    });

    const candRes = await makeRequest(server, 'GET', '/api/logistics/admin/consolidation/candidates?destinationCity=Addis%20Ababa', authHeader(adminToken));
    const candIds = (candRes.body?.data?.orders || []).map((o: any) => o.id);
    assert(
      candIds.includes(co1) && candIds.includes(co2),
      'Consolidation candidates endpoint surfaces eligible unassigned Hawassa -> Addis Ababa orders'
    );

    const execConsRes = await makeRequest(server, 'POST', '/api/logistics/admin/consolidate', authHeader(adminToken), {
      orderIds: [co1, co2],
      strategy: 'WEIGHT_PROPORTIONAL',
    });
    const consolShipmentId = execConsRes.body?.data?.id;
    if (consolShipmentId) createdShipmentIds.push(consolShipmentId);

    const consolOrdersInDb = await prisma.shipmentOrder.findMany({ where: { shipmentId: consolShipmentId } });
    const allocTotal = consolOrdersInDb.reduce((s, o) => s + Number(o.allocatedTransportCost), 0);
    const consolTotal = Number(execConsRes.body?.data?.totalTransportCost || 0);
    assert(
      execConsRes.status === 201 &&
        consolOrdersInDb.length === 2 &&
        Math.abs(allocTotal - consolTotal) < 0.02,
      'Consolidated truckload allocates cost proportionally across orders with zero drift'
    );

    // Assign & test Roadside Incident report + resolution
    await prisma.deliveryWorkerProfile.update({
      where: { userId: truckWorkerUser.id },
      data: { hasRefrigeration: true, vehicleCapacityKg: 5000, usableCargoVolumeM3: 30 },
    });
    await makeRequest(server, 'POST', `/api/logistics/admin/shipments/${consolShipmentId}/assign`, authHeader(adminToken), {
      workerId: truckWorkerUser.id,
    });
    const incRes = await makeRequest(server, 'POST', `/api/logistics/shipments/${consolShipmentId}/incidents`, authHeader(carrier1Token), {
      type: 'DELAY',
      severity: 'HIGH',
      title: 'E2E Highway Checkpoint Delay',
      estimatedDelayHours: 3,
    });
    assert(incRes.status === 201 && incRes.body?.data?.id, 'Carrier can report operational highway incident');

    const incResolve = await makeRequest(
      server,
      'PATCH',
      `/api/logistics/admin/incidents/${incRes.body.data.id}/resolve`,
      authHeader(adminToken),
      { status: 'RESOLVED', resolutionNotes: 'Cleared checkpoint and resumed transit' }
    );
    assert(incResolve.status === 200 && incResolve.body?.data?.status === 'RESOLVED', 'Admin resolves incident cleanly');

    // ─── TEST F: Partial Delivery Shortage, Dispute Auto-Creation & Payout Hold ───
    console.log('\n--- Test F: Partial Shortage Delivery, Dispute Auto-Hold & Resolution ---');

    const co1ShipOrder = consolOrdersInDb.find((o) => o.orderId === co1)!;
    const co1OrdRecord = await prisma.order.findUnique({ where: { id: co1 } });
    const shortDeliverRes = await makeRequest(server, 'POST', '/api/logistics/shipments/deliver', authHeader(buyer1Token), {
      shipmentOrderId: co1ShipOrder.id,
      otpCode: co1OrdRecord!.deliveryOtp!,
      receivedQuantityKg: 340, // 60 kg missing out of 400 kg!
      cargoCondition: 'DAMAGED',
      buyerNotes: 'Two sacks torn during unloading; 60 kg lost',
    });

    const disputedOrderAfter = await prisma.order.findUnique({ where: { id: co1 } });
    const disputedSettlementAfter = await prisma.transportSettlement.findFirst({
      where: { shipmentId: consolShipmentId, orderId: co1 },
    });
    const autoDispute = await prisma.dispute.findFirst({ where: { orderId: co1 } });

    assert(
      shortDeliverRes.status === 200 &&
        disputedOrderAfter?.status === 'PARTIALLY_DELIVERED' &&
        disputedSettlementAfter?.status === 'ON_HOLD_DISPUTE' &&
        Boolean(autoDispute),
      'Partial shortage marks Order PARTIALLY_DELIVERED (NOT DELIVERED), creates Dispute, and holds settlement ON_HOLD_DISPUTE'
    );

    const blockedSettle = await makeRequest(
      server,
      'PATCH',
      `/api/logistics/admin/settlements/${disputedSettlementAfter!.id}/settle`,
      authHeader(adminToken),
      {}
    );
    assert(blockedSettle.status === 400, 'Admin cannot release payout while settlement is ON_HOLD_DISPUTE (400)');

    const resolveDisputeRes = await makeRequest(
      server,
      'PATCH',
      `/api/logistics/admin/disputes/${autoDispute!.id}/resolve`,
      authHeader(adminToken),
      { decision: 'PARTIAL_REFUND', refundAmount: 250, resolutionNotes: 'Compensated buyer ETB 250 from freight margin' }
    );
    const settledAfterResolve = await prisma.transportSettlement.findUnique({ where: { id: disputedSettlementAfter!.id } });
    assert(
      resolveDisputeRes.status === 200 && settledAfterResolve?.status === 'ELIGIBLE_FOR_PAYOUT',
      'Admin resolves partial shortage dispute cleanly and unlocks adjusted settlement'
    );

    // ─── TEST G: High-Volume Admin Approval Gate & Rejection Stock Release ───
    console.log('\n--- Test G: High-Weight Order Admin Approval Gate & Rejection ---');

    const heavyQuoteRes = await makeRequest(server, 'POST', '/api/buyer/checkout/calculate', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 11000 }],
      destinationCity: 'Addis Ababa',
      destinationLat: 9.0108,
      destinationLng: 38.7613,
    });

    const heavyOrdRes = await makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 11000 }], // > 10,000 kg threshold!
      deliveryAddress: 'Addis Wholesale Yard',
      destinationCity: 'Addis Ababa',
      deliveryLatitude: 9.0108,
      deliveryLongitude: 38.7613,
      quotationToken: heavyQuoteRes.body?.data?.transportBreakdown?.quotationToken,
      paymentMethod: 'CHAPA',
    });
    const heavyOrderId = heavyOrdRes.body?.data?.id;
    createdOrderIds.push(heavyOrderId);
    const heavyApprovalId = heavyOrdRes.body?.data?.adminApproval?.id;

    assert(
      heavyOrdRes.status === 201 && heavyOrdRes.body?.data?.status === 'PENDING_APPROVAL' && Boolean(heavyApprovalId),
      'Heavy inter-city order (>10,000 kg) enters PENDING_APPROVAL and creates AdminApproval gate'
    );

    const blockedChapaInit = await makeRequest(server, 'POST', '/api/payment/chapa/initialize', authHeader(buyer1Token), {
      orderId: heavyOrderId,
    });
    assert(
      blockedChapaInit.status === 400,
      'Chapa payment initialization is blocked until PENDING_APPROVAL order is reviewed by Admin'
    );

    const beforeRejectListing = await prisma.productListing.findUnique({ where: { id: listingBulk.id } });
    const rejectApprovalRes = await makeRequest(
      server,
      'PATCH',
      `/api/admin/intercity/approvals/${heavyApprovalId}`,
      authHeader(adminToken),
      { decision: 'REJECTED', notes: 'E2E capacity hold rejection' }
    );
    const afterRejectListing = await prisma.productListing.findUnique({ where: { id: listingBulk.id } });
    assert(
      rejectApprovalRes.status === 200 &&
        Number(afterRejectListing?.reservedQuantity) === Number(beforeRejectListing?.reservedQuantity) - 11000,
      'Rejecting PENDING_APPROVAL inter-city order atomically releases all 11,000 kg reserved inventory'
    );

    await prisma.productListing.update({ where: { id: listingBulk.id }, data: { stockQuantity: 25000 } });
    const exceedQuoteRes = await makeRequest(server, 'POST', '/api/buyer/checkout/calculate', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 14500 }],
      destinationCity: 'Addis Ababa',
      destinationLat: 9.0108,
      destinationLng: 38.7613,
    });
    const exceedOrdRes = await makeRequest(server, 'POST', '/api/buyer/orders', authHeader(buyer1Token), {
      items: [{ listingId: listingBulk.id, quantity: 14500 }],
      deliveryAddress: 'Addis Wholesale Yard',
      destinationCity: 'Addis Ababa',
      deliveryLatitude: 9.0108,
      deliveryLongitude: 38.7613,
      quotationToken: exceedQuoteRes.body?.data?.transportBreakdown?.quotationToken,
      paymentMethod: 'CHAPA',
    });
    assert(
      exceedOrdRes.status === 400 && exceedOrdRes.body?.error?.code === 'ORDER_LIMIT_EXCEEDED',
      'Orders exceeding SuperAdmin intercityMaxOrderValue limit are blocked server-side (400 ORDER_LIMIT_EXCEEDED)'
    );
  } finally {
    // Teardown all synthetic E2E test records cleanly without affecting seeded data
    try {
      const validOrderIds = createdOrderIds.filter(Boolean);
      if (validOrderIds.length > 0) {
        await prisma.transportSettlement.deleteMany({ where: { orderId: { in: validOrderIds } } });
        await prisma.dispute.deleteMany({ where: { orderId: { in: validOrderIds } } });
        await prisma.order.deleteMany({ where: { id: { in: validOrderIds } } });
      }
      const validShipmentIds = createdShipmentIds.filter(Boolean);
      if (validShipmentIds.length > 0) {
        await prisma.shipment.deleteMany({ where: { id: { in: validShipmentIds } } });
      }
      const listingsToDelete = [createdListingIntercityId, createdListingColdId, createdListingLocalOnlyId].filter(Boolean);
      if (listingsToDelete.length > 0) {
        await prisma.productListing.deleteMany({ where: { id: { in: listingsToDelete } } });
      }
      if (createdRateId) {
        await prisma.transportRate.deleteMany({ where: { id: createdRateId } });
      }
      if (createdUserIds.length > 0) {
        await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.auditLog.deleteMany({ where: { actorId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    } catch (cleanErr: any) {
      console.warn('[Teardown warning]:', cleanErr?.message);
    }

    server.close();
    await prisma.$disconnect();
  }

  console.log('\n================================================================');
  console.log(`📊 Inter-City E2E Test Results: ${passed} Passed, ${failed} Failed`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

runIntercityE2ETests().catch((err) => {
  console.error('Fatal error in intercity-e2e test suite:', err);
  process.exit(1);
});
