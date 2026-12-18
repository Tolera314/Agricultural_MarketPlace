import '../config/env.js';
import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import app from '../app.js';
import prisma from '../config/prisma.js';
import cacheService from '../config/redis.js';
import { uploadToCloudinary } from '../services/cloudinary.service.js';
import { getJwtSecret } from '../middleware/requireAuth.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail?: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${label}${detail ? `\n     Detail: ${detail}` : ''}`);
    failed++;
  }
}

function makeToken(userId: string, role: string, tokenVersion = 1): string {
  return jwt.sign({ sub: userId, role, tokenVersion }, getJwtSecret(), { expiresIn: '2h' });
}

async function makeRequest(
  server: http.Server,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: any
): Promise<{ status: number; body: any }> {
  const addr = server.address() as any;
  const url = `http://127.0.0.1:${addr.port}${path}`;
  const reqHeaders: Record<string, string> = { ...headers };
  let fetchBody: any;
  if (body instanceof FormData) {
    fetchBody = body;
  } else if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(body);
  }
  const res = await fetch(url, {
    method,
    headers: reqHeaders,
    ...(fetchBody !== undefined ? { body: fetchBody } : {}),
  });
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    return { status: res.status, body: text };
  }
}

// Valid minimal 1x1 PNG buffer (exact PNG signature + IHDR + IDAT + IEND)
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function runTests() {
  console.log('\n🌱 Starting Farmer Posts, Likes/Comments, Ratings & Reporting E2E Tests...\n');

  const server = app.listen(0);
  const tag = crypto.randomBytes(4).toString('hex');
  const createdUserIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdListingIds: string[] = [];
  let createdCategoryId: string | null = null;
  let createdCityId: string | null = null;

  try {
    // 1. Seed isolated city, category, and actors across all roles
    const city = await prisma.city.create({
      data: {
        name: `SocialCity_${tag}`,
        regionName: 'Oromia',
        latitude: 9.015,
        longitude: 38.765,
      },
    });
    createdCityId = city.id;

    const category = await prisma.category.create({
      data: {
        name: `SocialVeg_${tag}`,
        slug: `social-veg-${tag}`,
      },
    });
    createdCategoryId = category.id;

    const farmer1 = await prisma.user.create({
      data: {
        fullName: `Abebe Social_${tag}`,
        phone: `+2519001${tag.slice(0, 6)}`,
        email: `farmer1.${tag}@test.local`,
        passwordHash: 'test-hash',
        role: 'FARMER',
        isActive: true,
        farmerProfile: {
          create: {
            farmName: `Abebe Green Farm ${tag}`,
            verificationStatus: 'VERIFIED',
            farmLatitude: 9.012,
            farmLongitude: 38.761,
            region: 'Oromia',
          },
        },
      },
      include: { farmerProfile: true },
    });
    createdUserIds.push(farmer1.id);

    const farmer2 = await prisma.user.create({
      data: {
        fullName: `Other Farmer_${tag}`,
        phone: `+2519002${tag.slice(0, 6)}`,
        email: `farmer2.${tag}@test.local`,
        passwordHash: 'test-hash',
        role: 'FARMER',
        isActive: true,
        farmerProfile: {
          create: {
            farmName: `Other Farm ${tag}`,
            verificationStatus: 'VERIFIED',
            farmLatitude: 9.02,
            farmLongitude: 38.77,
          },
        },
      },
    });
    createdUserIds.push(farmer2.id);

    const pendingFarmer = await prisma.user.create({
      data: {
        fullName: `Pending Farmer_${tag}`,
        phone: `+2519003${tag.slice(0, 6)}`,
        email: `pending.${tag}@test.local`,
        passwordHash: 'test-hash',
        role: 'FARMER',
        isActive: true,
        farmerProfile: {
          create: {
            farmName: `Unverified Farm ${tag}`,
            verificationStatus: 'PENDING',
            farmLatitude: 9.03,
            farmLongitude: 38.78,
          },
        },
      },
    });
    createdUserIds.push(pendingFarmer.id);

    const worker1 = await prisma.user.create({
      data: {
        fullName: `Worker One_${tag}`,
        phone: `+2519004${tag.slice(0, 6)}`,
        email: `worker1.${tag}@test.local`,
        passwordHash: 'test-hash',
        role: 'DELIVERY_WORKER',
        isActive: true,
        deliveryProfile: {
          create: {
            vehicleType: 'MOTORCYCLE',
            vehicleCapacityKg: 60,
            verificationStatus: 'VERIFIED',
            availability: 'ONLINE',
            operatingCities: ['Addis Ababa'],
          },
        },
      },
    });
    createdUserIds.push(worker1.id);

    const worker2 = await prisma.user.create({
      data: {
        fullName: `Worker Two_${tag}`,
        phone: `+2519005${tag.slice(0, 6)}`,
        email: `worker2.${tag}@test.local`,
        passwordHash: 'test-hash',
        role: 'DELIVERY_WORKER',
        isActive: true,
        deliveryProfile: {
          create: {
            vehicleType: 'TRUCK',
            vehicleCapacityKg: 1000,
            verificationStatus: 'VERIFIED',
            availability: 'ONLINE',
          },
        },
      },
    });
    createdUserIds.push(worker2.id);

    const buyer1 = await prisma.user.create({
      data: {
        fullName: `Buyer One_${tag}`,
        phone: `+2519006${tag.slice(0, 6)}`,
        email: `buyer1.${tag}@test.local`,
        passwordHash: 'test-hash',
        role: 'BUYER',
        isActive: true,
        buyerProfile: { create: {} },
      },
    });
    createdUserIds.push(buyer1.id);

    const buyer2 = await prisma.user.create({
      data: {
        fullName: `Buyer Two_${tag}`,
        phone: `+2519007${tag.slice(0, 6)}`,
        email: `buyer2.${tag}@test.local`,
        passwordHash: 'test-hash',
        role: 'BUYER',
        isActive: true,
        buyerProfile: { create: {} },
      },
    });
    createdUserIds.push(buyer2.id);

    const admin1 = await prisma.user.create({
      data: {
        fullName: `Admin Mod_${tag}`,
        phone: `+2519008${tag.slice(0, 6)}`,
        email: `admin.${tag}@test.local`,
        passwordHash: 'test-hash',
        role: 'ADMIN',
        isActive: true,
      },
    });
    createdUserIds.push(admin1.id);

    const tFarmer1 = makeToken(farmer1.id, 'FARMER');
    const tFarmer2 = makeToken(farmer2.id, 'FARMER');
    const tPendingFarmer = makeToken(pendingFarmer.id, 'FARMER');
    const tWorker1 = makeToken(worker1.id, 'DELIVERY_WORKER');
    const tBuyer1 = makeToken(buyer1.id, 'BUYER');
    const tBuyer2 = makeToken(buyer2.id, 'BUYER');
    const tAdmin = makeToken(admin1.id, 'ADMIN');

    // Listing & Orders for rating tests
    const listing1 = await prisma.productListing.create({
      data: {
        farmerId: farmer1.id,
        farmerProfileId: farmer1.farmerProfile!.id,
        categoryId: category.id,
        name: `Social Tomatoes ${tag}`,
        unit: 'kg',
        pricePerUnit: 85,
        stockQuantity: 200,
        minOrderQty: 5,
        pickupLatitude: 9.012,
        pickupLongitude: 38.761,
        status: 'ACTIVE',
      },
    });
    createdListingIds.push(listing1.id);

    const deliveredOrder = await prisma.order.create({
      data: {
        buyerId: buyer1.id,
        status: 'DELIVERED',
        tradeType: 'LOCAL',
        totalAmount: 500,
        productSubtotal: 425,
        deliveryFee: 50,
        platformCommission: 25,
        paymentMethod: 'CASH_ON_DELIVERY',
        paymentStatus: 'COMPLETED',
        deliveryAddress: 'Bole, Addis Ababa',
        deliveryLatitude: 9.018,
        deliveryLongitude: 38.77,
        items: {
          create: {
            listingId: listing1.id,
            quantity: 5,
            agreedUnitPrice: 85,
            subtotal: 425,
            listingSnapshot: { name: listing1.name, farmerName: farmer1.fullName },
          },
        },
        deliveryJob: {
          create: {
            assignedWorker: worker1.id,
            status: 'DELIVERED',
            pickupAddress: 'Farm Gate',
            dropoffAddress: 'Bole',
            pickupLatitude: 9.012,
            pickupLongitude: 38.761,
            dropoffLatitude: 9.018,
            dropoffLongitude: 38.77,
            deliveredAt: new Date(),
          },
        },
      },
    });
    createdOrderIds.push(deliveredOrder.id);

    const confirmedOrder = await prisma.order.create({
      data: {
        buyerId: buyer1.id,
        status: 'CONFIRMED',
        tradeType: 'LOCAL',
        totalAmount: 500,
        productSubtotal: 425,
        deliveryFee: 50,
        platformCommission: 25,
        paymentMethod: 'CASH_ON_DELIVERY',
        deliveryAddress: 'Bole, Addis Ababa',
        deliveryLatitude: 9.018,
        deliveryLongitude: 38.77,
        items: {
          create: {
            listingId: listing1.id,
            quantity: 5,
            agreedUnitPrice: 85,
            subtotal: 425,
            listingSnapshot: { name: listing1.name },
          },
        },
      },
    });
    createdOrderIds.push(confirmedOrder.id);

    const cancelledOrder = await prisma.order.create({
      data: {
        buyerId: buyer1.id,
        status: 'CANCELLED',
        tradeType: 'LOCAL',
        totalAmount: 500,
        productSubtotal: 425,
        deliveryFee: 50,
        platformCommission: 25,
        paymentMethod: 'CASH_ON_DELIVERY',
        deliveryAddress: 'Bole, Addis Ababa',
        deliveryLatitude: 9.018,
        deliveryLongitude: 38.77,
        items: {
          create: {
            listingId: listing1.id,
            quantity: 5,
            agreedUnitPrice: 85,
            subtotal: 425,
            listingSnapshot: { name: listing1.name },
          },
        },
      },
    });
    createdOrderIds.push(cancelledOrder.id);

    // =========================================================================
    // A. FARMER ACTIVITY POSTS
    // =========================================================================

    const unauthPost = await makeRequest(server, 'POST', '/api/posts', {}, {
      contentType: 'TEXT',
      textContent: 'Should fail',
    });
    assert(unauthPost.status === 401, 'A1. Unauthenticated post creation rejected with 401');

    const buyerPost = await makeRequest(
      server,
      'POST',
      '/api/posts',
      { Authorization: `Bearer ${tBuyer1}` },
      { contentType: 'TEXT', textContent: 'Buyers cannot post' }
    );
    assert(buyerPost.status === 403, 'A2. Non-farmer (BUYER) post creation rejected with 403');

    const pendingPost = await makeRequest(
      server,
      'POST',
      '/api/posts',
      { Authorization: `Bearer ${tPendingFarmer}` },
      { contentType: 'TEXT', textContent: 'Pending farmer post attempt' }
    );
    assert(pendingPost.status === 403, 'A3. Unverified/PENDING farmer post attempt rejected with 403');

    const emptyPost = await makeRequest(
      server,
      'POST',
      '/api/posts',
      { Authorization: `Bearer ${tFarmer1}` },
      { contentType: 'TEXT', textContent: '   ' }
    );
    assert(emptyPost.status === 400, 'A4. Empty text post rejected with 400');

    // A5. Upload image & create IMAGE post + TEXT posts
    const fd = new FormData();
    const pngBlob = new Blob([Buffer.from(TINY_PNG_BASE64, 'base64')], { type: 'image/png' });
    fd.append('file', pngBlob, 'harvest.png');
    const uploadRes = await makeRequest(
      server,
      'POST',
      '/api/posts/upload-image',
      { Authorization: `Bearer ${tFarmer1}` },
      fd
    );
    assert(
      uploadRes.status === 201 && Boolean(uploadRes.body?.data?.imageUrl),
      'A5a. Approved farmer uploads single post image cleanly',
      JSON.stringify(uploadRes.body)
    );

    const uploadedUrl = uploadRes.body?.data?.imageUrl || '';
    const imagePostRes = await makeRequest(
      server,
      'POST',
      '/api/posts',
      { Authorization: `Bearer ${tFarmer1}` },
      {
        contentType: 'IMAGE',
        activityCategory: 'HARVESTING',
        textContent: 'Post 1: Morning tomato harvest packed in crates.',
        imageUrl: uploadedUrl,
        imagePublicId: uploadRes.body?.data?.imagePublicId,
      }
    );
    const post1Id = imagePostRes.body?.data?.id;
    assert(imagePostRes.status === 201 && Boolean(post1Id), 'A5b. Approved farmer creates IMAGE post');

    if (uploadedUrl.startsWith('/api/posts/media/')) {
      const mediaRes = await makeRequest(server, 'GET', uploadedUrl);
      assert(mediaRes.status === 200, 'A5c. Uploaded fallback post image serves publicly with 200');
    }

    // Create 2 more TEXT posts for ordering and cursor pagination testing
    await new Promise((r) => setTimeout(r, 15));
    const textPost2Res = await makeRequest(
      server,
      'POST',
      '/api/posts',
      { Authorization: `Bearer ${tFarmer1}` },
      {
        contentType: 'TEXT',
        activityCategory: 'IRRIGATION',
        textContent: 'Post 2: Completed drip irrigation across south plot.',
      }
    );
    const post2Id = textPost2Res.body?.data?.id;
    assert(textPost2Res.status === 201 && Boolean(post2Id), 'A6a. Approved farmer creates TEXT post #2');

    await new Promise((r) => setTimeout(r, 15));
    const textPost3Res = await makeRequest(
      server,
      'POST',
      '/api/posts',
      { Authorization: `Bearer ${tFarmer1}` },
      {
        contentType: 'TEXT',
        activityCategory: 'PLANTING',
        textContent: 'Post 3: Planted new batch of highland onion seedlings.',
      }
    );
    const post3Id = textPost3Res.body?.data?.id;
    assert(textPost3Res.status === 201 && Boolean(post3Id), 'A6b. Approved farmer creates TEXT post #3');

    // A7. Public Farmer Profile feed newest-first + keyset pagination without duplicates even if new post inserted mid-pagination
    const page1 = await makeRequest(
      server,
      'GET',
      `/api/posts/farmer/${farmer1.id}?limit=2`,
      { Authorization: `Bearer ${tBuyer1}` }
    );
    const page1Ids: string[] = (page1.body?.data?.items || []).map((p: any) => p.id);
    const page1Cursor: string | null = page1.body?.data?.nextCursor;
    assert(
      page1.status === 200 &&
        page1Ids.length === 2 &&
        page1Ids[0] === post3Id &&
        page1Ids[1] === post2Id &&
        Boolean(page1Cursor),
      'A7a. Farmer posts appear newest-first (Post 3 then Post 2) with cursor'
    );

    // Publish Post 4 mid-pagination!
    await new Promise((r) => setTimeout(r, 15));
    const textPost4Res = await makeRequest(
      server,
      'POST',
      '/api/posts',
      { Authorization: `Bearer ${tFarmer1}` },
      {
        contentType: 'TEXT',
        activityCategory: 'GENERAL',
        textContent: 'Post 4: Published mid-pagination!',
      }
    );
    const post4Id = textPost4Res.body?.data?.id;

    const page2 = await makeRequest(
      server,
      'GET',
      `/api/posts/farmer/${farmer1.id}?limit=2&cursor=${encodeURIComponent(page1Cursor!)}`,
      { Authorization: `Bearer ${tBuyer1}` }
    );
    const page2Ids: string[] = (page2.body?.data?.items || []).map((p: any) => p.id);
    const hasNoOverlap = page2Ids.every((id) => !page1Ids.includes(id));
    assert(
      page2.status === 200 && page2Ids.includes(post1Id) && hasNoOverlap,
      'A7b. Cursor pagination produces zero duplicate posts even when Post 4 is created mid-scroll'
    );

    // A8. Edit own post + IDOR defense + soft delete
    const editRes = await makeRequest(
      server,
      'PATCH',
      `/api/posts/${post2Id}`,
      { Authorization: `Bearer ${tFarmer1}` },
      { textContent: 'Post 2 Updated: Drip irrigation checked and pressure balanced.' }
    );
    assert(
      editRes.status === 200 && String(editRes.body?.data?.textContent).includes('pressure balanced'),
      'A8a. Farmer edits their own post cleanly'
    );

    const idorEditRes = await makeRequest(
      server,
      'PATCH',
      `/api/posts/${post2Id}`,
      { Authorization: `Bearer ${tFarmer2}` },
      { textContent: 'Malicious hijack attempt' }
    );
    assert(idorEditRes.status === 403, 'A8b. Another farmer cannot edit someone else post (403)');

    const delOtherPost = await makeRequest(
      server,
      'DELETE',
      `/api/posts/${post2Id}`,
      { Authorization: `Bearer ${tFarmer2}` }
    );
    assert(delOtherPost.status === 403, 'A8c. Another farmer cannot delete someone else post (403)');

    const delOwnPost = await makeRequest(
      server,
      'DELETE',
      `/api/posts/${post2Id}`,
      { Authorization: `Bearer ${tFarmer1}` }
    );
    assert(delOwnPost.status === 200, 'A8d. Owner deletes their own post cleanly');

    const checkDeletedPublic = await makeRequest(
      server,
      'GET',
      `/api/posts/farmer/${farmer1.id}?limit=10`
    );
    const publicIds = (checkDeletedPublic.body?.data?.items || []).map((p: any) => p.id);
    assert(!publicIds.includes(post2Id), 'A8e. Deleted post is excluded from public profile feed');

    // =========================================================================
    // B. LIKES & FLAT COMMENTS
    // =========================================================================

    const [like1, like2] = await Promise.all([
      makeRequest(server, 'POST', `/api/posts/${post3Id}/like`, { Authorization: `Bearer ${tBuyer1}` }),
      makeRequest(server, 'POST', `/api/posts/${post3Id}/like`, { Authorization: `Bearer ${tBuyer1}` }),
    ]);
    assert(
      like1.status === 200 &&
        like2.status === 200 &&
        like1.body?.data?.likeCount === 1 &&
        like2.body?.data?.likeCount === 1,
      'B1. Concurrent / duplicate like requests produce exactly 1 unique PostLike row & accurate count'
    );

    const unlikeRes = await makeRequest(
      server,
      'POST',
      `/api/posts/${post3Id}/toggle-like`,
      { Authorization: `Bearer ${tBuyer1}` }
    );
    assert(
      unlikeRes.status === 200 &&
        unlikeRes.body?.data?.liked === false &&
        unlikeRes.body?.data?.likeCount === 0,
      'B2. Toggle-like removes like cleanly & decrements count to 0'
    );

    const commentEmptyRes = await makeRequest(
      server,
      'POST',
      `/api/posts/${post3Id}/comments`,
      { Authorization: `Bearer ${tBuyer1}` },
      { content: '   ' }
    );
    assert(commentEmptyRes.status === 400, 'B3. Empty comment rejected with 400');

    const commentRes = await makeRequest(
      server,
      'POST',
      `/api/posts/${post3Id}/comments`,
      { Authorization: `Bearer ${tBuyer1}` },
      { content: 'Looking fresh! Will order 20kg when ready.' }
    );
    const commentId = commentRes.body?.data?.comment?.id;
    assert(
      commentRes.status === 201 && commentRes.body?.data?.commentCount === 1 && Boolean(commentId),
      'B4. Buyer comments on farmer post & commentCount updates'
    );

    const notifCount = await prisma.notification.count({
      where: {
        userId: farmer1.id,
        type: { in: ['POST_LIKED', 'POST_COMMENTED'] },
      },
    });
    assert(notifCount >= 1, 'B5. Engagement notification triggered for farmer owner');

    const unauthorizedDelComment = await makeRequest(
      server,
      'DELETE',
      `/api/posts/comments/${commentId}`,
      { Authorization: `Bearer ${tBuyer2}` }
    );
    assert(
      unauthorizedDelComment.status === 403,
      'B6. Unrelated user cannot delete another buyer comment (403)'
    );

    const ownerModComment = await makeRequest(
      server,
      'DELETE',
      `/api/posts/comments/${commentId}`,
      { Authorization: `Bearer ${tFarmer1}` }
    );
    assert(
      ownerModComment.status === 200 &&
        ownerModComment.body?.data?.status === 'HIDDEN' &&
        ownerModComment.body?.data?.commentCount === 0,
      'B7. Farmer owner moderates comment on own post & count updates cleanly'
    );

    // =========================================================================
    // C. VERIFIED RATINGS & SEPARATION (FARMER VS DELIVERY WORKER)
    // =========================================================================

    const emptyFarmerRatings = await makeRequest(server, 'GET', `/api/ratings/farmers/${farmer1.id}`);
    const emptyWorkerRatings = await makeRequest(server, 'GET', `/api/ratings/workers/${worker1.id}`);
    assert(
      emptyFarmerRatings.status === 200 &&
        emptyFarmerRatings.body?.data?.summary?.averageRating === null &&
        emptyFarmerRatings.body?.data?.summary?.totalReviews === 0 &&
        emptyWorkerRatings.status === 200 &&
        emptyWorkerRatings.body?.data?.summary?.averageRating === null,
      'C1. Profiles with 0 reviews return averageRating: null (never fake 5 stars)'
    );

    // C2. Incomplete & cancelled order rating attempts rejected
    const incompleteRating = await makeRequest(
      server,
      'POST',
      '/api/ratings/farmer',
      { Authorization: `Bearer ${tBuyer1}` },
      { orderId: confirmedOrder.id, farmerId: farmer1.id, rating: 5 }
    );
    const cancelledRating = await makeRequest(
      server,
      'POST',
      '/api/ratings/farmer',
      { Authorization: `Bearer ${tBuyer1}` },
      { orderId: cancelledOrder.id, farmerId: farmer1.id, rating: 5 }
    );
    assert(
      incompleteRating.status === 400 && cancelledRating.status === 400,
      'C2. Ratings rejected for CONFIRMED (incomplete) and CANCELLED orders'
    );

    // C3. Unrelated farmer & unrelated worker rejected
    const unrelatedFarmerRating = await makeRequest(
      server,
      'POST',
      '/api/ratings/farmer',
      { Authorization: `Bearer ${tBuyer1}` },
      { orderId: deliveredOrder.id, farmerId: farmer2.id, rating: 5 }
    );
    const unrelatedWorkerRating = await makeRequest(
      server,
      'POST',
      '/api/ratings/delivery-worker',
      { Authorization: `Bearer ${tBuyer1}` },
      { orderId: deliveredOrder.id, workerId: worker2.id, rating: 5 }
    );
    assert(
      unrelatedFarmerRating.status === 403 && unrelatedWorkerRating.status === 403,
      'C3. Buyer cannot rate unrelated farmer or unrelated delivery worker (403)'
    );

    // C4. Rate Farmer (5★) and Delivery Worker (3★) separately on delivered order
    const eligRes = await makeRequest(
      server,
      'GET',
      `/api/ratings/eligibility/${deliveredOrder.id}`,
      { Authorization: `Bearer ${tBuyer1}` }
    );
    assert(
      eligRes.status === 200 &&
        eligRes.body?.data?.farmers?.[0]?.canRate === true &&
        eligRes.body?.data?.deliveryWorker?.canRate === true,
      'C4a. Order rating eligibility confirms both delivered farmer and assigned driver'
    );

    const rateFarmerRes = await makeRequest(
      server,
      'POST',
      '/api/ratings/farmer',
      { Authorization: `Bearer ${tBuyer1}` },
      { orderId: deliveredOrder.id, farmerId: farmer1.id, rating: 5, review: 'Crisp tomatoes!' }
    );
    const farmerReviewId = rateFarmerRes.body?.data?.review?.id;
    assert(rateFarmerRes.status === 201 && Boolean(farmerReviewId), 'C4b. Buyer rates farmer 5★ cleanly');

    const dupFarmerRating = await makeRequest(
      server,
      'POST',
      '/api/ratings/farmer',
      { Authorization: `Bearer ${tBuyer1}` },
      { orderId: deliveredOrder.id, farmerId: farmer1.id, rating: 4 }
    );
    assert(dupFarmerRating.status === 409, 'C4c. Duplicate farmer rating on same order rejected (409)');

    const rateWorkerRes = await makeRequest(
      server,
      'POST',
      '/api/ratings/delivery-worker',
      { Authorization: `Bearer ${tBuyer1}` },
      { orderId: deliveredOrder.id, workerId: worker1.id, rating: 3, review: 'Safe delivery but slightly late.' }
    );
    assert(rateWorkerRes.status === 201, 'C4d. Buyer rates delivery worker 3★ independently');

    // Verify zero cross-contamination between farmer & delivery worker averages!
    const fRatings = await makeRequest(server, 'GET', `/api/ratings/farmers/${farmer1.id}`);
    const wRatings = await makeRequest(server, 'GET', `/api/ratings/workers/${worker1.id}`);
    assert(
      fRatings.body?.data?.summary?.averageRating === 5 &&
        fRatings.body?.data?.summary?.totalReviews === 1 &&
        wRatings.body?.data?.summary?.averageRating === 3 &&
        wRatings.body?.data?.summary?.totalReviews === 1 &&
        !('phone' in (wRatings.body?.data?.worker || {})) &&
        !('email' in (wRatings.body?.data?.worker || {})),
      'C5. Farmer rating (5.0) & Worker rating (3.0) remain strictly isolated; public worker payload omits private contact fields'
    );

    // C6. Customer updates farmer rating within 48h window & recalculates average cleanly
    const patchRating = await makeRequest(
      server,
      'PATCH',
      `/api/ratings/${farmerReviewId}`,
      { Authorization: `Bearer ${tBuyer1}` },
      { rating: 4, review: 'Updated: very good quality.' }
    );
    const fAfterPatch = await makeRequest(server, 'GET', `/api/ratings/farmers/${farmer1.id}`);
    assert(
      patchRating.status === 200 && fAfterPatch.body?.data?.summary?.averageRating === 4,
      'C6. Customer rating update recalculates farmer averageRating accurately (4.0)'
    );

    // =========================================================================
    // D. REPORTING & ADMIN MODERATION
    // =========================================================================

    // Create a second buyer comment so all 4 target types (FARMER, DELIVERY_WORKER, POST, COMMENT) can be reported actively
    const comment2Res = await makeRequest(
      server,
      'POST',
      `/api/posts/${post4Id}/comments`,
      { Authorization: `Bearer ${tBuyer2}` },
      { content: 'Suspicious external link claim' }
    );
    const comment2Id = comment2Res.body?.data?.comment?.id;

    const repFarmer = await makeRequest(
      server,
      'POST',
      '/api/reports',
      { Authorization: `Bearer ${tBuyer1}` },
      {
        targetType: 'FARMER',
        targetId: farmer2.id,
        reasonCategory: 'MISLEADING_INFO',
        description: 'Misleading farm crop pricing details.',
      }
    );
    const repWorker = await makeRequest(
      server,
      'POST',
      '/api/reports',
      { Authorization: `Bearer ${tBuyer1}` },
      {
        targetType: 'DELIVERY_WORKER',
        targetId: worker1.id,
        relatedOrderId: deliveredOrder.id,
        reasonCategory: 'DELIVERY_MISCONDUCT',
        description: 'Package seal was loose upon handover.',
      }
    );
    const repPost = await makeRequest(
      server,
      'POST',
      '/api/reports',
      { Authorization: `Bearer ${tBuyer1}` },
      {
        targetType: 'POST',
        targetId: post4Id,
        reasonCategory: 'INAPPROPRIATE_CONTENT',
      }
    );
    const repComment = await makeRequest(
      server,
      'POST',
      '/api/reports',
      { Authorization: `Bearer ${tBuyer1}` },
      {
        targetType: 'COMMENT',
        targetId: comment2Id,
        reasonCategory: 'FRAUD_OR_SUSPICIOUS',
      }
    );

    assert(
      repFarmer.status === 201 &&
        repWorker.status === 201 &&
        repPost.status === 201 &&
        repComment.status === 201,
      'D1. Customer submits private reports for FARMER, DELIVERY_WORKER, POST & COMMENT'
    );

    const dupReport = await makeRequest(
      server,
      'POST',
      '/api/reports',
      { Authorization: `Bearer ${tBuyer1}` },
      {
        targetType: 'FARMER',
        targetId: farmer2.id,
        reasonCategory: 'MISLEADING_INFO',
      }
    );
    assert(dupReport.status === 409, 'D2. Duplicate pending report on same target prevented (409)');

    // Reports do NOT automatically lower rating or suspend worker!
    const wAfterReport = await makeRequest(server, 'GET', `/api/ratings/workers/${worker1.id}`);
    assert(
      wAfterReport.body?.data?.summary?.averageRating === 3 &&
        wAfterReport.body?.data?.worker?.verificationStatus === 'VERIFIED',
      'D3. Submitting a report does not auto-suspend user or penalize ratings'
    );

    // Non-admins blocked from private moderation queue
    const buyerModCheck = await makeRequest(server, 'GET', '/api/admin/moderation/reports', {
      Authorization: `Bearer ${tBuyer1}`,
    });
    const farmerModCheck = await makeRequest(server, 'GET', '/api/admin/moderation/reports', {
      Authorization: `Bearer ${tFarmer1}`,
    });
    const workerModCheck = await makeRequest(server, 'GET', '/api/admin/moderation/reports', {
      Authorization: `Bearer ${tWorker1}`,
    });
    assert(
      buyerModCheck.status === 403 && farmerModCheck.status === 403 && workerModCheck.status === 403,
      'D4. Private moderation queue rejects BUYER, FARMER, and DELIVERY_WORKER with 403'
    );

    // Admin reviews, hides post, hides comment, dismisses farmer report, moderates review, verifies audit logs
    const adminQueue = await makeRequest(
      server,
      'GET',
      '/api/admin/moderation/reports?targetType=POST&status=PENDING',
      { Authorization: `Bearer ${tAdmin}` }
    );
    const postReportId = repPost.body?.data?.id;
    const farmerReportId = repFarmer.body?.data?.id;
    const commentReportId = repComment.body?.data?.id;
    assert(
      adminQueue.status === 200 &&
        (adminQueue.body?.data?.items || []).some((r: any) => r.id === postReportId),
      'D5. Admin lists and filters moderation reports queue'
    );

    const hidePostAction = await makeRequest(
      server,
      'PATCH',
      `/api/admin/moderation/reports/${postReportId}`,
      { Authorization: `Bearer ${tAdmin}` },
      { status: 'RESOLVED', action: 'HIDE_POST', resolution: 'Removed misleading content' }
    );
    const hideCommentAction = await makeRequest(
      server,
      'PATCH',
      `/api/admin/moderation/reports/${commentReportId}`,
      { Authorization: `Bearer ${tAdmin}` },
      { status: 'RESOLVED', action: 'HIDE_COMMENT', resolution: 'Spam comment removed' }
    );
    const dismissAction = await makeRequest(
      server,
      'PATCH',
      `/api/admin/moderation/reports/${farmerReportId}`,
      { Authorization: `Bearer ${tAdmin}` },
      { status: 'DISMISSED', action: 'DISMISS', resolution: 'Pricing verified accurate' }
    );

    const afterModFeed = await makeRequest(server, 'GET', `/api/posts/farmer/${farmer1.id}?limit=10`);
    const visibleAfterMod = (afterModFeed.body?.data?.items || []).map((p: any) => p.id);
    assert(
      hidePostAction.status === 200 &&
        hideCommentAction.status === 200 &&
        dismissAction.status === 200 &&
        !visibleAfterMod.includes(post4Id),
      'D6. Admin moderation hides reported post from public APIs & dismisses invalid report cleanly'
    );

    // Admin hides review & verifies recalculation + AuditLog presence
    const hideReviewAction = await makeRequest(
      server,
      'PATCH',
      `/api/admin/moderation/reviews/${farmerReviewId}`,
      { Authorization: `Bearer ${tAdmin}` },
      { status: 'HIDDEN', reason: 'Removed by test moderation check' }
    );
    const farmerSummaryAfterMod = await makeRequest(server, 'GET', `/api/ratings/farmers/${farmer1.id}`);
    const reportDetailRes = await makeRequest(
      server,
      'GET',
      `/api/admin/moderation/reports/${postReportId}`,
      { Authorization: `Bearer ${tAdmin}` }
    );
    assert(
      hideReviewAction.status === 200 &&
        farmerSummaryAfterMod.body?.data?.summary?.averageRating === null &&
        farmerSummaryAfterMod.body?.data?.summary?.totalReviews === 0 &&
        (reportDetailRes.body?.data?.auditHistory || []).length >= 1,
      'D7. Admin review moderation removes hidden review from aggregate & persists AuditLog entry'
    );

    // =========================================================================
    // E. CACHE INVALIDATION, MULTI-REPORT ESCALATION & PRODUCTION MEDIA GUARD
    // =========================================================================

    // E1. Confirm cached rating summary exists and invalidates cleanly on restore
    const cachedAfterMod = await cacheService.get<any>(`rating:summary:FARMER:${farmer1.id}`);
    const restoreReviewAction = await makeRequest(
      server,
      'PATCH',
      `/api/admin/moderation/reviews/${farmerReviewId}`,
      { Authorization: `Bearer ${tAdmin}` },
      { status: 'PUBLISHED' }
    );
    const farmerSummaryAfterRestore = await makeRequest(server, 'GET', `/api/ratings/farmers/${farmer1.id}`);
    assert(
      cachedAfterMod?.totalReviews === 0 &&
        restoreReviewAction.status === 200 &&
        farmerSummaryAfterRestore.body?.data?.summary?.averageRating === 4 &&
        farmerSummaryAfterRestore.body?.data?.summary?.totalReviews === 1,
      'E1. Rating summary cache populates and invalidates cleanly on review moderation restore'
    );

    // E2. Multi-reporter 24h escalation alert triggers non-punitive admin notice without auto-suspending
    const prevThreshold = process.env.REPORT_ESCALATION_THRESHOLD;
    process.env.REPORT_ESCALATION_THRESHOLD = '2';
    try {
      const repWorkerSecond = await makeRequest(
        server,
        'POST',
        '/api/reports',
        { Authorization: `Bearer ${tBuyer2}` },
        {
          targetType: 'DELIVERY_WORKER',
          targetId: worker1.id,
          reasonCategory: 'DELIVERY_MISCONDUCT',
          description: 'Second independent safety complaint within 24 hours.',
        }
      );
      const escNotifs = await prisma.notification.count({
        where: { userId: admin1.id, type: 'REPORT_ESCALATION' },
      });
      const wStatusAfterEsc = await prisma.deliveryWorkerProfile.findUnique({
        where: { userId: worker1.id },
        select: { verificationStatus: true },
      });
      assert(
        repWorkerSecond.status === 201 &&
          escNotifs >= 1 &&
          wStatusAfterEsc?.verificationStatus === 'VERIFIED',
        'E2. Threshold distinct reports triggers REPORT_ESCALATION admin alert without auto-suspending user'
      );
    } finally {
      if (prevThreshold === undefined) delete process.env.REPORT_ESCALATION_THRESHOLD;
      else process.env.REPORT_ESCALATION_THRESHOLD = prevThreshold;
    }

    // E3. Production media upload guard fails explicitly instead of volatile RAM fallback
    const prevNodeEnv = process.env.NODE_ENV;
    const prevCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    process.env.NODE_ENV = 'production';
    delete process.env.CLOUDINARY_CLOUD_NAME;
    let prodRejected = false;
    try {
      await uploadToCloudinary(Buffer.from(TINY_PNG_BASE64, 'base64'), {
        folder: 'agrimarket/posts',
        resourceType: 'image',
      });
    } catch (err: any) {
      prodRejected = err?.statusCode === 503 && err?.code === 'CLOUDINARY_NOT_CONFIGURED';
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevCloudName !== undefined) process.env.CLOUDINARY_CLOUD_NAME = prevCloudName;
    }
    assert(
      prodRejected,
      'E3. Production Cloudinary upload rejects unconfigured storage with 503 instead of volatile memory fallback'
    );
  } finally {
    // Thorough DB & test server cleanup
    try {
      await prisma.auditLog.deleteMany({
        where: { actorId: { in: createdUserIds } },
      });
      await prisma.notification.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.report.deleteMany({
        where: { reporterId: { in: createdUserIds } },
      });
      await prisma.postComment.deleteMany({
        where: { authorId: { in: createdUserIds } },
      });
      await prisma.postLike.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.farmerPost.deleteMany({
        where: { farmerId: { in: createdUserIds } },
      });
      await prisma.review.deleteMany({
        where: { reviewerId: { in: createdUserIds } },
      });
      await prisma.deliveryJob.deleteMany({
        where: { orderId: { in: createdOrderIds } },
      });
      await prisma.orderItem.deleteMany({
        where: { orderId: { in: createdOrderIds } },
      });
      await prisma.order.deleteMany({
        where: { id: { in: createdOrderIds } },
      });
      await prisma.productListing.deleteMany({
        where: { id: { in: createdListingIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
      if (createdCategoryId) {
        await prisma.category.deleteMany({ where: { id: createdCategoryId } });
      }
      if (createdCityId) {
        await prisma.city.deleteMany({ where: { id: createdCityId } });
      }
    } catch (cleanupErr) {
      console.warn('Cleanup warning:', cleanupErr);
    }

    await prisma.$disconnect();
    server.close();
  }

  console.log(`\n📊 Social & Reputation Tests Complete: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
