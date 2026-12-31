import type { Request, Response, NextFunction } from 'express';
import { NotificationService } from '../services/notification.service.js';
import { AuthenticationError } from '../utils/errors.js';

function getAuthInfo(req: Request): { userId: string; role: string } {
  if (!req.auth?.sub) {
    throw new AuthenticationError('Authentication required.');
  }
  return {
    userId: req.auth.sub,
    role: req.auth.role,
  };
}

/**
 * GET /api/notifications (and portal aliases /api/{admin,superadmin,...}/notifications)
 */
export async function handleListNotifications(req: Request, res: Response, next: NextFunction) {
  try {
    const { userId, role } = getAuthInfo(req);
    const page = req.query.page ? Number(req.query.page) : 1;
    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const unreadOnly =
      String(req.query.unreadOnly || '').toLowerCase() === 'true' ||
      req.query.unreadOnly === '1';
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;

    const result = await NotificationService.listUserNotifications(userId, role, {
      page,
      limit,
      unreadOnly,
      ...(type ? { type } : {}),
    });

    return res.json({
      success: true,
      count: result.notifications.length,
      unreadCount: result.unreadCount,
      meta: result.meta,
      data: result.notifications,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/notifications/read-all
 */
export async function handleMarkAllNotificationsRead(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { userId } = getAuthInfo(req);
    const result = await NotificationService.markAllNotificationsRead(userId);
    return res.json({
      success: true,
      unreadCount: result.unreadCount,
      updatedCount: result.updatedCount,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/notifications/:id/read
 */
export async function handleMarkSingleNotificationRead(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { userId, role } = getAuthInfo(req);
    const notifId = String(req.params.id || req.params.notifId || '');
    const result = await NotificationService.markSingleNotificationRead(userId, role, notifId);
    return res.json({
      success: true,
      unreadCount: result.unreadCount,
      data: result.notification,
    });
  } catch (err) {
    return next(err);
  }
}
