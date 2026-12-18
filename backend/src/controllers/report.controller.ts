import type { Request, Response, NextFunction } from 'express';
import { ReportService } from '../services/report.service.js';

export async function submitReport(req: Request, res: Response, next: NextFunction) {
  try {
    const reporterId = req.auth!.sub;
    const {
      targetType,
      targetId,
      reportedUserId,
      reportedPostId,
      reportedCommentId,
      relatedOrderId,
      reasonCategory,
      reason,
      description,
    } = req.body || {};

    const data = await ReportService.submitReport(reporterId, {
      targetType,
      targetId,
      reportedUserId,
      reportedPostId,
      reportedCommentId,
      relatedOrderId,
      reasonCategory,
      reason,
      description,
    });

    return res.status(201).json({
      success: true,
      message: 'Your report has been submitted successfully.',
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMySubmittedReports(req: Request, res: Response, next: NextFunction) {
  try {
    const reporterId = req.auth!.sub;
    const data = await ReportService.listMyReports(reporterId);
    return res.json({ success: true, data });
  } catch (err) {
    return next(err);
  }
}
