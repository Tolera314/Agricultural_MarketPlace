import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import { reportRateLimiter } from '../middleware/rateLimiter.js';
import { submitReport, getMySubmittedReports } from '../controllers/report.controller.js';
const router = Router();
router.use(requireAuth);
router.post('/', reportRateLimiter, submitReport);
router.get('/my', getMySubmittedReports);
export default router;
//# sourceMappingURL=report.routes.js.map