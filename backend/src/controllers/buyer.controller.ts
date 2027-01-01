import type { Request, Response, NextFunction } from 'express';
import type { AuthPayload } from '../middleware/requireAuth.js';
import { AuthenticationError } from '../utils/errors.js';
import { NotificationService } from '../services/notification.service.js';
import {
  getBuyerDashboardOverview,
  getPublicMarketplaceOverview,
  getPublicTestimonials,
  getNearbyFarmers,
  searchProducts,
  countSearchProducts,
  getProductDetails,
  getFarmerProfile,
  getCategories,
  calculateCheckout,
  getBuyerCart,
  replaceBuyerCart,
  syncBuyerCart,
  clearBuyerCart,
  createBuyerOrder,
  getBuyerOrders,
  countBuyerOrders,
  getBuyerOrderDetails,
  cancelBuyerOrder,
  getBuyerAddresses,
  createBuyerAddress,
  updateBuyerAddress,
  deleteBuyerAddress,
  toggleSavedFarmer,
  getSavedFarmers,
  toggleProductFavorite,
  getProductFavorites,
  getBuyerNotifications,
  markNotificationAsRead,
  createSupportTicket,
} from '../services/buyer.service.js';
import { buildDeliveryTrackingPayload } from './delivery.controller.js';

function parseOptionalCoord(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = parseFloat(String(raw));
  return Number.isFinite(n) ? n : undefined;
}

function getBuyerContext(req: Request) {
  if (!req.auth?.sub) {
    throw new AuthenticationError('Authentication required.');
  }
  return {
    userId: req.auth.sub,
    role: req.auth.role,
  };
}

export async function handleGetPublicOverview(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await getPublicMarketplaceOverview();
    return res.json({ success: true, data });
  } catch (err: any) {
    return next(err);
  }
}

export async function handleGetPublicTestimonials(req: Request, res: Response, next: NextFunction) {
  try {
    const role = typeof req.query.role === 'string' ? req.query.role : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const data = await getPublicTestimonials({
      ...(role ? { role } : {}),
      ...(limit && Number.isFinite(limit) ? { limit } : {}),
    });
    return res.json({ success: true, data });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Dashboard Overview (Strictly Authenticated) ─────────────
export async function handleGetDashboard(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.auth?.sub;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { message: 'Authentication required to access personal buyer dashboard.' },
      });
    }

    const ctx = {
      userId,
      role: req.auth?.role || 'BUYER',
    };
    const lat = parseOptionalCoord(req.query.lat);
    const lng = parseOptionalCoord(req.query.lng);

    const data = await getBuyerDashboardOverview(ctx, lat, lng);
    return res.json({ success: true, data });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Nearby Farmers (Nearest-First) ───────────────────────────
export async function handleGetNearbyFarmers(req: Request, res: Response, next: NextFunction) {
  try {
    const lat = req.query.lat ? parseFloat(req.query.lat as string) : 9.0125;
    const lng = req.query.lng ? parseFloat(req.query.lng as string) : 38.7636;
    const rawRadius = req.query.radius ? parseFloat(String(req.query.radius)) : undefined;
    const radius = rawRadius !== undefined && Number.isFinite(rawRadius) && rawRadius > 0 ? rawRadius : undefined;

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({
        success: false,
        error: { message: 'Invalid latitude or longitude coordinates.' },
      });
    }

    const data = await getNearbyFarmers(lat, lng, radius, req.auth?.sub);
    return res.json({ success: true, count: data.length, data });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Browse Products ──────────────────────────────────────────
export async function handleSearchProducts(req: Request, res: Response, next: NextFunction) {
  try {
    const { search, category, sortBy, minPrice, maxPrice, lat, lng, page, limit } = req.query;

    const userLat = parseOptionalCoord(lat) ?? 9.0125;
    const userLng = parseOptionalCoord(lng) ?? 38.7636;
    const parsedPage = page ? parseInt(String(page), 10) : undefined;
    const parsedLimit = limit ? parseInt(String(limit), 10) : undefined;

    const options: {
      search?: string;
      category?: string;
      sortBy?: 'distance' | 'price_asc' | 'price_desc' | 'rating';
      userLat?: number;
      userLng?: number;
      minPrice?: number;
      maxPrice?: number;
      page?: number;
      limit?: number;
    } = {
      userLat,
      userLng,
    };

    if (search) options.search = String(search);
    if (category) options.category = String(category);
    if (sortBy) options.sortBy = sortBy as any;
    if (minPrice !== undefined && Number.isFinite(parseFloat(String(minPrice)))) {
      options.minPrice = parseFloat(String(minPrice));
    }
    if (maxPrice !== undefined && Number.isFinite(parseFloat(String(maxPrice)))) {
      options.maxPrice = parseFloat(String(maxPrice));
    }
    if (parsedPage !== undefined && Number.isFinite(parsedPage) && parsedPage > 0) {
      options.page = parsedPage;
    }
    if (parsedLimit !== undefined && Number.isFinite(parsedLimit) && parsedLimit > 0) {
      options.limit = Math.min(parsedLimit, 100);
    }

    const [data, total] = await Promise.all([
      searchProducts(options),
      countSearchProducts(options),
    ]);
    const effectiveLimit = options.limit || Math.max(1, data.length);

    return res.json({
      success: true,
      count: data.length,
      pagination: {
        page: options.page || 1,
        limit: effectiveLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / effectiveLimit)),
      },
      data,
    });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Single Product Details (Public) ──────────────────────────
export async function handleGetProductDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const rawId = req.params.productId;
    const productId = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!productId || typeof productId !== 'string') {
      return res.status(400).json({
        success: false,
        error: { message: 'Product ID is required.' },
      });
    }

    const lat = parseOptionalCoord(req.query.lat);
    const lng = parseOptionalCoord(req.query.lng);

    const data = await getProductDetails(productId, lat, lng);
    if (!data) {
      return res.status(404).json({
        success: false,
        error: { message: `Product listing could not be found or is no longer active.` },
      });
    }

    return res.json({ success: true, data });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Single Farmer Profile (Public) ───────────────────────────
export async function handleGetFarmerProfile(req: Request, res: Response, next: NextFunction) {
  try {
    const rawId = req.params.farmerId;
    const farmerId = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!farmerId || typeof farmerId !== 'string') {
      return res.status(400).json({
        success: false,
        error: { message: 'Farmer ID is required.' },
      });
    }

    const lat = parseOptionalCoord(req.query.lat);
    const lng = parseOptionalCoord(req.query.lng);

    const data = await getFarmerProfile(farmerId, lat, lng, req.auth?.sub);
    if (!data) {
      return res.status(404).json({
        success: false,
        error: { message: `Farmer profile could not be found.` },
      });
    }

    return res.json({ success: true, data });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Public Categories Taxonomy ───────────────────────────────
export async function handleGetCategories(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await getCategories();
    return res.json({ success: true, count: data.length, data });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Checkout Calculation ─────────────────────────────────────
export async function handleCalculateCheckout(req: Request, res: Response, next: NextFunction) {
  try {
    const {
      items,
      deliveryAddressId,
      destinationCity,
      destinationLat,
      destinationLng,
      requiresDelivery,
    } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        error: { message: 'Items array is required for checkout calculation.' },
      });
    }

    const deliveryNeeded = requiresDelivery === undefined ? true : Boolean(requiresDelivery);

    const calculation = await calculateCheckout(
      items,
      deliveryAddressId,
      {
        ...(typeof destinationCity === 'string' ? { destinationCity } : {}),
        ...(typeof destinationLat === 'number' ? { destinationLat } : {}),
        ...(typeof destinationLng === 'number' ? { destinationLng } : {}),
      },
      req.auth?.sub,
      { requiresDelivery: deliveryNeeded }
    );
    return res.json({ success: true, data: calculation });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Persistent Cart & Guest Cart Synchronization ───────────────
export async function handleGetCart(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const result = await getBuyerCart(ctx);
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return next(err);
  }
}

export async function handleReplaceCart(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const result = await replaceBuyerCart(ctx, items);
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return next(err);
  }
}

export async function handleSyncCart(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const result = await syncBuyerCart(ctx, items);
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return next(err);
  }
}

export async function handleClearCart(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    await clearBuyerCart(ctx);
    return res.json({ success: true, data: { items: [], warnings: [], count: 0 } });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Order Creation ───────────────────────────────────────────
export async function handleCreateOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const {
      items,
      deliveryAddress,
      deliveryLatitude,
      deliveryLongitude,
      paymentMethod,
      idempotencyKey,
      buyerNotes,
      deliveryAddressId,
      destinationCity,
      quotationToken,
      requiresDelivery,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        error: { message: 'Cart items are required to create an order.' },
      });
    }

    const deliveryNeeded = requiresDelivery === undefined ? true : Boolean(requiresDelivery);

    if (deliveryNeeded && (!deliveryAddress || typeof deliveryAddress !== 'string' || !deliveryAddress.trim())) {
      return res.status(400).json({
        success: false,
        error: { message: 'Delivery address is required when delivery is requested.' },
      });
    }

    const result = await createBuyerOrder(ctx, {
      items,
      deliveryAddress: typeof deliveryAddress === 'string' ? deliveryAddress : '',
      ...(typeof deliveryLatitude === 'number' ? { deliveryLatitude } : {}),
      ...(typeof deliveryLongitude === 'number' ? { deliveryLongitude } : {}),
      paymentMethod: paymentMethod || 'CHAPA',
      idempotencyKey,
      buyerNotes,
      deliveryAddressId,
      destinationCity,
      quotationToken,
      requiresDelivery: deliveryNeeded,
    });

    return res.status(result.duplicatePrevented ? 200 : 201).json({
      success: true,
      message: result.duplicatePrevented ? 'Existing order returned (idempotency).' : 'Order created successfully.',
      data: result.order,
    });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Buyer Orders List ────────────────────────────────────────
export async function handleGetOrders(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const { status, page, limit } = req.query;
    const parsedPage = page ? parseInt(String(page), 10) : undefined;
    const parsedLimit = limit ? parseInt(String(limit), 10) : undefined;

    const effectivePage = parsedPage && Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const effectiveLimit = parsedLimit && Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 25;
    const statusFilter = typeof status === 'string' ? status : undefined;

    const [orders, total] = await Promise.all([
      getBuyerOrders(ctx, {
        status: statusFilter,
        page: effectivePage,
        limit: effectiveLimit,
      }),
      countBuyerOrders(ctx, { status: statusFilter }),
    ]);
    return res.json({
      success: true,
      count: orders.length,
      pagination: {
        page: effectivePage,
        limit: effectiveLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / effectiveLimit)),
      },
      data: orders,
    });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Order Details ────────────────────────────────────────────
export async function handleGetOrderDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const orderId = String(req.params.orderId || '');

    const order = await getBuyerOrderDetails(orderId, ctx);
    if (!order) {
      return res.status(404).json({
        success: false,
        error: { message: 'Order not found or unauthorized.' },
      });
    }

    return res.json({ success: true, data: order });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Cancel Order ─────────────────────────────────────────────
export async function handleCancelOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const orderId = String(req.params.orderId || '');
    const { reason } = req.body;

    const result = await cancelBuyerOrder(ctx, orderId, reason);
    return res.json({ success: true, message: 'Order cancelled successfully.', data: result.order });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Delivery Tracking ────────────────────────────────────────
export async function handleGetDeliveryTracking(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const orderId = String(req.params.orderId || '');

    const order: any = await getBuyerOrderDetails(orderId, ctx);
    if (!order) {
      return res.status(404).json({
        success: false,
        error: { message: 'Order not found.' },
      });
    }

    let liveSnapshot: any = null;
    try {
      liveSnapshot = await buildDeliveryTrackingPayload(orderId, ctx.userId, ctx.role);
    } catch {
      // Order may not yet have an active DeliveryJob or Shipment (e.g., pending approval/confirmation)
      liveSnapshot = null;
    }

    const etaText =
      order.status === 'DELIVERED'
        ? 'Delivered'
        : liveSnapshot?.route?.etaAvailable && liveSnapshot?.route?.estimatedDurationMinutes
          ? `~${liveSnapshot.route.estimatedDurationMinutes} mins`
          : 'ETA unavailable';

    const trackingData = {
      orderId: order.id || orderId,
      orderNumber: order.orderNumber,
      orderStatus: order.status,
      deliveryId: liveSnapshot?.deliveryId ?? order.deliveryJob?.id ?? null,
      kind: liveSnapshot?.kind ?? (order.deliveryJob ? 'DELIVERY_JOB' : null),
      deliveryStatus: liveSnapshot?.deliveryStatus ?? order.deliveryJob?.status ?? 'UNASSIGNED',
      trackingActive: liveSnapshot?.trackingActive ?? false,
      trackingStopped: liveSnapshot?.trackingStopped ?? false,
      socketRoom: liveSnapshot?.socketRoom ?? null,
      courier: liveSnapshot?.courier ?? (order.deliveryJob?.assignedWorkerName
        ? {
            name: order.deliveryJob.assignedWorkerName,
            phone: order.deliveryJob.workerPhone || null,
            vehicleType: order.deliveryJob.vehicleType || 'VAN',
          }
        : null),
      pickupAddress: liveSnapshot?.pickup?.address ?? order.deliveryJob?.pickupAddress ?? 'Farm Collection Point',
      destinationAddress: liveSnapshot?.dropoff?.address ?? order.deliveryAddress,
      pickup: liveSnapshot?.pickup ?? (order.deliveryJob?.pickupLatitude != null
        ? {
            latitude: order.deliveryJob.pickupLatitude,
            longitude: order.deliveryJob.pickupLongitude,
            address: order.deliveryJob.pickupAddress,
          }
        : null),
      dropoff: liveSnapshot?.dropoff ?? {
        latitude: order.deliveryLatitude,
        longitude: order.deliveryLongitude,
        address: order.deliveryAddress,
      },
      workerLocation: liveSnapshot?.workerLocation ?? null,
      distances: liveSnapshot?.distances ?? null,
      route: liveSnapshot?.route ?? null,
      events: liveSnapshot?.events ?? [],
      estimatedDeliveryTime: etaText,
      timeline: [
        { title: 'Order Confirmed', time: order.createdAt, done: true },
        { title: 'Farm Harvest & Packaging', time: order.updatedAt, done: ['PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED'].includes(order.status) },
        { title: 'Courier En Route', time: null, done: ['IN_TRANSIT', 'DELIVERED'].includes(order.status) },
        { title: 'Delivered', time: null, done: order.status === 'DELIVERED' },
      ],
    };

    return res.json({ success: true, data: trackingData });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Addresses ────────────────────────────────────────────────
export async function handleGetAddresses(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const addresses = await getBuyerAddresses(ctx);
    return res.json({ success: true, count: addresses.length, data: addresses });
  } catch (err: any) {
    return next(err);
  }
}

export async function handleCreateAddress(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const { label, streetAddress, city, subcity, latitude, longitude, isDefault, deliveryNotes } = req.body;

    if (!streetAddress || typeof streetAddress !== 'string') {
      return res.status(400).json({ success: false, error: { message: 'Street address is required.' } });
    }

    const addr = await createBuyerAddress(ctx, {
      label: label || 'Home',
      streetAddress,
      city: city || 'Addis Ababa',
      subcity,
      latitude: typeof latitude === 'number' ? latitude : 9.0125,
      longitude: typeof longitude === 'number' ? longitude : 38.7636,
      isDefault,
      deliveryNotes,
    });

    return res.status(201).json({ success: true, message: 'Address added successfully.', data: addr });
  } catch (err: any) {
    return next(err);
  }
}

export async function handleUpdateAddress(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const addressId = String(req.params.addressId || '');
    const addr = await updateBuyerAddress(ctx, addressId, req.body);
    return res.json({ success: true, message: 'Address updated.', data: addr });
  } catch (err: any) {
    return next(err);
  }
}

export async function handleDeleteAddress(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const addressId = String(req.params.addressId || '');
    await deleteBuyerAddress(ctx, addressId);
    return res.json({ success: true, message: 'Address removed.' });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Saved Farmers ────────────────────────────────────────────
export async function handleToggleSavedFarmer(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const farmerId = String(req.params.farmerId || '');
    const result = await toggleSavedFarmer(ctx, farmerId);
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return next(err);
  }
}

export async function handleGetSavedFarmers(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const data = await getSavedFarmers(ctx);
    return res.json({ success: true, count: data.length, data });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Product Favorites ────────────────────────────────────────
export async function handleToggleFavorite(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const listingId = String(req.params.listingId || '');
    const result = await toggleProductFavorite(ctx, listingId);
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return next(err);
  }
}

export async function handleGetFavorites(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const data = await getProductFavorites(ctx);
    return res.json({ success: true, count: data.length, data });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Notifications ────────────────────────────────────────────
export async function handleGetNotifications(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const page = req.query.page ? Number(req.query.page) : 1;
    const limit = req.query.limit ? Number(req.query.limit) : 25;
    const unreadOnly =
      String(req.query.unreadOnly || '').toLowerCase() === 'true' ||
      req.query.unreadOnly === '1';
    const result = await NotificationService.listUserNotifications(ctx.userId, ctx.role, {
      page,
      limit,
      unreadOnly,
    });
    return res.json({
      success: true,
      count: result.notifications.length,
      unreadCount: result.unreadCount,
      meta: result.meta,
      data: result.notifications,
    });
  } catch (err: any) {
    return next(err);
  }
}

export async function handleMarkNotificationRead(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const notifId = String(req.params.notifId || '');
    const result = await NotificationService.markSingleNotificationRead(ctx.userId, ctx.role, notifId);
    return res.json({ success: true, unreadCount: result.unreadCount, data: result.notification });
  } catch (err: any) {
    return next(err);
  }
}

// ─── Support Tickets ──────────────────────────────────────────
export async function handleCreateSupportTicket(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = getBuyerContext(req);
    const { orderId, subject, message, category } = req.body;

    if (!subject || !message) {
      return res.status(400).json({
        success: false,
        error: { message: 'Subject and message are required.' },
      });
    }

    const ticket = await createSupportTicket(ctx, { orderId, subject, message, category });
    return res.status(201).json({
      success: true,
      message: 'Support request submitted. Our team will contact you shortly.',
      data: ticket,
    });
  } catch (err: any) {
    return next(err);
  }
}
