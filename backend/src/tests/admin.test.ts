import app from '../app.js';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';

const JWT_SECRET = process.env.JWT_SECRET || 'changeme_dev_secret';

async function runTests() {
  console.log('--- Starting Admin API Automated Tests ---');

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as any;
  const baseUrl = `http://localhost:${address.port}`;

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}`);
      failed++;
    }
  }

  let tempBuyerId: string | null = null;
  try {
    // 1. Fetch Superadmin user
    const adminUser = await prisma.user.findUnique({
      where: { phone: '+251911223344' },
    });
    assert(!!adminUser, 'SuperAdmin Selamawit Assefa exists in DB');
    assert(adminUser?.role === 'SUPERADMIN', 'SuperAdmin role is SUPERADMIN');

    // 2. Generate valid admin token & real DB buyer user for RBAC check
    const adminToken = jwt.sign(
      { sub: adminUser!.id, role: adminUser!.role, tokenVersion: adminUser!.tokenVersion },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    const tempBuyer = await prisma.user.create({
      data: {
        fullName: 'Admin Test RBAC Buyer',
        phone: `+251991${Math.floor(100000 + Math.random() * 900000)}`,
        email: `admin.rbac.buyer.${Date.now()}@agrimarket.local`,
        role: 'BUYER',
        isActive: true,
        isVerified: true,
      },
    });
    tempBuyerId = tempBuyer.id;

    // 3. Test Unauthorized request (no token) -> 401
    const unauthRes = await fetch(`${baseUrl}/api/admin/dashboard`);
    assert(unauthRes.status === 401, 'Request without token returns 401 Unauthorized');

    // 4. Test Forbidden request (real DB buyer role) -> 403
    const buyerToken = jwt.sign(
      { sub: tempBuyer.id, role: 'BUYER', tokenVersion: tempBuyer.tokenVersion },
      JWT_SECRET,
      { expiresIn: '1h' }
    );
    const forbiddenRes = await fetch(`${baseUrl}/api/admin/dashboard`, {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    assert(forbiddenRes.status === 403, 'Request with non-admin role returns 403 Forbidden');

    // 5. Test Admin Dashboard Overview -> 200
    const dashRes = await fetch(`${baseUrl}/api/admin/dashboard?period=7d`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(dashRes.status === 200, 'Admin Dashboard endpoint returns 200 OK');
    const dashJson = (await dashRes.json()) as {
      success: boolean;
      data: {
        metrics: { totalFarmers: number; totalBuyers: number; totalOrders: number };
        chartData: unknown[];
        topProducts: unknown[];
        recentOrders: unknown[];
        systemAlerts: unknown[];
      };
    };
    assert(dashJson.success === true, 'Dashboard returns success: true');
    assert(dashJson.data.metrics.totalFarmers > 0, 'Total Farmers count is positive');
    assert(dashJson.data.metrics.totalBuyers > 0, 'Total Buyers count is positive');
    assert(dashJson.data.metrics.totalOrders > 0, 'Total Orders count is positive');
    assert(dashJson.data.chartData.length === 7, 'Chart data contains 7 day points');
    assert(Array.isArray(dashJson.data.topProducts), 'Top products list is an array');
    assert(Array.isArray(dashJson.data.recentOrders), 'Recent orders list is an array');
    assert(Array.isArray(dashJson.data.systemAlerts), 'System alerts list is an array');

    // 6. Test Products list -> 200
    const prodRes = await fetch(`${baseUrl}/api/admin/products`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(prodRes.status === 200, 'Admin Products endpoint returns 200');
    const prodJson = (await prodRes.json()) as {
      data: unknown[];
      meta?: { page: number; limit: number; total: number; totalPages: number };
    };
    assert(Array.isArray(prodJson.data), 'Products data is an array');
    assert(typeof prodJson.meta?.total === 'number', 'Products response returns meta total');

    // 7. Test Farmers list -> 200 (farmer name only, no farmName)
    const farmerRes = await fetch(`${baseUrl}/api/admin/farmers`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(farmerRes.status === 200, 'Admin Farmers endpoint returns 200');
    const farmerJson = (await farmerRes.json()) as {
      data: Array<Record<string, unknown>>;
    };
    assert(Array.isArray(farmerJson.data), 'Farmers data is an array');
    const firstFarmer = farmerJson.data[0];
    if (firstFarmer) {
      assert(typeof firstFarmer.farmerName === 'string', 'Farmer item includes farmerName');
      assert(!('farmName' in firstFarmer), 'Admin Farmers response omits farmName');
      assert(!('description' in firstFarmer), 'Admin Farmers response omits farm description');
    }

    // 8. Test Intercity Approvals list -> 200
    const apprRes = await fetch(`${baseUrl}/api/admin/intercity/approvals`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(apprRes.status === 200, 'Admin Intercity Approvals endpoint returns 200');

    // 9. Test Markets & Cities -> 200
    const marketRes = await fetch(`${baseUrl}/api/admin/markets`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(marketRes.status === 200, 'Admin Markets endpoint returns 200');

    // 10. Test Split Transactions Endpoints & Paginated Audit Logs -> 200
    const txnRes = await fetch(`${baseUrl}/api/admin/transactions`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(txnRes.status === 200, 'Admin Transactions endpoint returns 200');

    const paymentsTxnRes = await fetch(`${baseUrl}/api/admin/transactions/payments?page=1&limit=10`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(paymentsTxnRes.status === 200, 'Admin Payment Transactions endpoint returns 200');
    const paymentsTxnJson = (await paymentsTxnRes.json()) as {
      success: boolean;
      data: unknown[];
      meta?: { page: number; limit: number; total: number; totalPages: number };
    };
    assert(Array.isArray(paymentsTxnJson.data), 'Admin Payment Transactions data is an array');
    assert(typeof paymentsTxnJson.meta?.totalPages === 'number', 'Admin Payment Transactions includes meta pagination');

    // Regression: COD alias and CASH_ON_DELIVERY filter must both map cleanly without Prisma enum error
    const paymentsCodAliasRes = await fetch(`${baseUrl}/api/admin/transactions/payments?method=COD&page=1&limit=10`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(paymentsCodAliasRes.status === 200, 'Admin Payment Transactions with method=COD alias returns 200');
    const paymentsCodEnumRes = await fetch(`${baseUrl}/api/admin/transactions/payments?method=CASH_ON_DELIVERY&page=1&limit=10`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(paymentsCodEnumRes.status === 200, 'Admin Payment Transactions with method=CASH_ON_DELIVERY returns 200');
    const paymentsInvalidMethodRes = await fetch(`${baseUrl}/api/admin/transactions/payments?method=NOT_A_METHOD`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(paymentsInvalidMethodRes.status === 400, 'Admin Payment Transactions with invalid method returns 400');

    const codTxnRes = await fetch(`${baseUrl}/api/admin/transactions/reconciliations?page=1&limit=10`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(codTxnRes.status === 200, 'Admin COD Reconciliations endpoint returns 200');
    const codTxnJson = (await codTxnRes.json()) as {
      success: boolean;
      data: unknown[];
      meta?: { page: number; limit: number; total: number; totalPages: number };
    };
    assert(Array.isArray(codTxnJson.data), 'Admin COD Reconciliations data is an array');
    assert(typeof codTxnJson.meta?.totalPages === 'number', 'Admin COD Reconciliations includes meta pagination');

    const auditLogsRes = await fetch(`${baseUrl}/api/admin/audit-logs?page=1&limit=10`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(auditLogsRes.status === 200, 'Admin Audit Logs endpoint returns 200');
    const auditLogsJson = (await auditLogsRes.json()) as {
      data: unknown[];
      meta?: { page: number; limit: number; total: number; totalPages: number };
    };
    assert(Array.isArray(auditLogsJson.data), 'Admin Audit Logs data is an array');
    assert(typeof auditLogsJson.meta?.total === 'number', 'Admin Audit Logs includes pagination meta');

    // =========================================================================
    // 11. Admin Order Status Transition Enforcement (C4 regression suite)
    // =========================================================================
    let c4Buyer = await prisma.user.findFirst({ where: { role: 'BUYER' } });
    if (!c4Buyer) {
      c4Buyer = await prisma.user.create({
        data: {
          fullName: 'C4 Transition Test Buyer',
          phone: `+251915${Math.floor(100000 + Math.random() * 900000)}`,
          passwordHash: 'dummy_hash',
          role: 'BUYER',
        },
      });
    }

    const c4OrderBase = {
      buyerId: c4Buyer.id,
      deliveryAddress: 'Bole, Addis Ababa',
      deliveryLatitude: 9.0,
      deliveryLongitude: 38.7,
      productSubtotal: 100,
      totalAmount: 100,
    };

    const patchOrderStatus = (orderId: string, status: string) =>
      fetch(`${baseUrl}/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status, reason: 'C4 transition matrix test' }),
      });

    // 11a. Invalid enum value rejected with 400
    const invalidEnumOrder = await prisma.order.create({
      data: { ...c4OrderBase, status: 'CONFIRMED', paymentMethod: 'CHAPA', paymentStatus: 'COMPLETED' },
    });
    const badEnumRes = await patchOrderStatus(invalidEnumOrder.id, 'NOT_A_STATUS');
    assert(badEnumRes.status === 400, '11a. Invalid order status enum rejected with 400');

    // 11b. REFUNDED target rejected — refunds require payment workflow
    const refundRes = await patchOrderStatus(invalidEnumOrder.id, 'REFUNDED');
    assert(refundRes.status === 400, '11b. Admin cannot set REFUNDED without payment refund workflow (400)');

    // 11c. Unpaid Chapa order cannot skip payment into fulfilment
    const unpaidChapa = await prisma.order.create({
      data: { ...c4OrderBase, status: 'PENDING_PAYMENT', paymentMethod: 'CHAPA', paymentStatus: 'PENDING' },
    });
    const unpaidToConfirmed = await patchOrderStatus(unpaidChapa.id, 'CONFIRMED');
    assert(unpaidToConfirmed.status === 409, '11c. PENDING_PAYMENT Chapa order cannot transition to CONFIRMED (409)');
    const unpaidToDelivered = await patchOrderStatus(unpaidChapa.id, 'DELIVERED');
    assert(unpaidToDelivered.status === 409, '11d. Unpaid Chapa order cannot jump to DELIVERED (409)');

    // 11e. APPROVED but unpaid Chapa cannot be confirmed
    const approvedUnpaid = await prisma.order.create({
      data: { ...c4OrderBase, status: 'APPROVED', paymentMethod: 'CHAPA', paymentStatus: 'PENDING' },
    });
    const approvedUnpaidRes = await patchOrderStatus(approvedUnpaid.id, 'CONFIRMED');
    assert(approvedUnpaidRes.status === 409, '11e. APPROVED unpaid Chapa order cannot be CONFIRMED (409 PAYMENT_NOT_COMPLETED)');

    // 11f. Paid Chapa order can be confirmed
    const approvedPaid = await prisma.order.create({
      data: { ...c4OrderBase, status: 'APPROVED', paymentMethod: 'CHAPA', paymentStatus: 'COMPLETED' },
    });
    const paidConfirmRes = await patchOrderStatus(approvedPaid.id, 'CONFIRMED');
    assert(paidConfirmRes.status === 200, '11f. APPROVED paid Chapa order transitions to CONFIRMED (200)');

    // 11g. COD order may confirm with paymentStatus PENDING (pay on delivery)
    const codApproved = await prisma.order.create({
      data: { ...c4OrderBase, status: 'APPROVED', paymentMethod: 'CASH_ON_DELIVERY', paymentStatus: 'PENDING' },
    });
    const codConfirmRes = await patchOrderStatus(codApproved.id, 'CONFIRMED');
    assert(codConfirmRes.status === 200, '11g. COD order confirms with pending payment (200)');

    // 11h. Forward fulfilment chain respects adjacency
    const chainOrder = await prisma.order.create({
      data: { ...c4OrderBase, status: 'CONFIRMED', paymentMethod: 'CHAPA', paymentStatus: 'COMPLETED' },
    });
    const skipRes = await patchOrderStatus(chainOrder.id, 'IN_TRANSIT');
    assert(skipRes.status === 409, '11h. CONFIRMED cannot skip to IN_TRANSIT (409 INVALID_ORDER_TRANSITION)');
    const prepRes = await patchOrderStatus(chainOrder.id, 'PREPARING');
    assert(prepRes.status === 200, '11i. CONFIRMED -> PREPARING allowed (200)');
    const readyRes = await patchOrderStatus(chainOrder.id, 'READY_FOR_PICKUP');
    assert(readyRes.status === 200, '11j. PREPARING -> READY_FOR_PICKUP allowed (200)');
    const transitRes = await patchOrderStatus(chainOrder.id, 'IN_TRANSIT');
    assert(transitRes.status === 200, '11k. READY_FOR_PICKUP -> IN_TRANSIT allowed (200)');
    const deliveredRes = await patchOrderStatus(chainOrder.id, 'DELIVERED');
    assert(deliveredRes.status === 200, '11l. IN_TRANSIT -> DELIVERED allowed (200)');

    // 11m. Terminal state cannot transition
    const terminalRes = await patchOrderStatus(chainOrder.id, 'CANCELLED');
    assert(terminalRes.status === 409, '11m. DELIVERED terminal order rejects CANCELLED (409)');

    // 11n. Same-status update is an idempotent no-op
    const noopRes = await patchOrderStatus(chainOrder.id, 'DELIVERED');
    assert(noopRes.status === 200, '11n. Same-status update succeeds idempotently (200)');

    // 11o. DISPUTED order can resolve back into fulfilment
    const disputedOrder = await prisma.order.create({
      data: { ...c4OrderBase, status: 'DISPUTED', paymentMethod: 'CHAPA', paymentStatus: 'COMPLETED' },
    });
    const disputeResolveRes = await patchOrderStatus(disputedOrder.id, 'CONFIRMED');
    assert(disputeResolveRes.status === 200, '11o. DISPUTED resolves back to CONFIRMED (200)');

    // Cleanup C4 orders
    await prisma.order.deleteMany({
      where: { id: { in: [invalidEnumOrder.id, unpaidChapa.id, approvedUnpaid.id, approvedPaid.id, codApproved.id, chainOrder.id, disputedOrder.id] } },
    });

    console.log(`\n--- Test Results: ${passed} passed, ${failed} failed ---`);
  } catch (err) {
    console.error('Test execution error:', err);
    failed++;
  } finally {
    if (tempBuyerId) {
      await prisma.user.delete({ where: { id: tempBuyerId } }).catch(() => {});
    }
    server.close();
    await prisma.$disconnect();
    if (failed > 0) process.exit(1);
  }
}

runTests();
