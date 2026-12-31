import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import {
  handleListNotifications,
  handleMarkAllNotificationsRead,
  handleMarkSingleNotificationRead,
} from '../controllers/notification.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', handleListNotifications);
router.patch('/read-all', handleMarkAllNotificationsRead);
router.patch('/:id/read', handleMarkSingleNotificationRead);

export default router;
