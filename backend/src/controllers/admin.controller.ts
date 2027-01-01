import type { Request, Response, NextFunction } from 'express';
import { OrderStatus } from '@prisma/client';
import { AdminService } from '../services/admin.service.js';
import { ReportService } from '../services/report.service.js';

function paramId(req: Request): string {
  const raw = req.params.id;
  if (Array.isArray(raw)) return raw[0] || '';
  return raw || '';
}

export async function getDashboardOverview(req: Request, res: Response, next: NextFunction) {
  try {
    const period = req.query.period as any;
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;

    const data = await AdminService.getDashboardOverview({ period, startDate, endDate });
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getProducts(req: Request, res: Response, next: NextFunction) {
  try {
    const { categoryId, status, search, stock, page, limit } = req.query as any;
    const result = await AdminService.getProducts({ categoryId, status, search, stock, page, limit });
    return res.json({ success: true, data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function updateProductStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const { status, reason } = req.body;
    const adminId = req.auth?.sub!;

    if (!id || !status) {
      return res.status(400).json({ success: false, error: { message: 'Product ID and status are required.' } });
    }

    const updated = await AdminService.updateProductStatus(id, status, reason || 'Administrative review', adminId);
    return res.json({ success: true, data: updated, message: 'Product listing status updated.' });
  } catch (err) {
    next(err);
  }
}

export async function getFarmers(req: Request, res: Response, next: NextFunction) {
  try {
    const { status, search, page, limit } = req.query as any;
    const result = await AdminService.getFarmers({ status, search, page, limit });
    return res.json({ success: true, data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function verifyFarmer(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const { status, note, reason } = req.body;
    const adminId = req.auth?.sub!;

    if (!id || !status) {
      return res.status(400).json({ success: false, error: { message: 'Farmer ID and verification status are required.' } });
    }

    const updated = await AdminService.verifyFarmer(id, status, note || reason || 'Administrative verification review', adminId);
    return res.json({ success: true, data: updated, message: `Farmer verification updated to ${status}.` });
  } catch (err) {
    next(err);
  }
}

export async function getBuyers(req: Request, res: Response, next: NextFunction) {
  try {
    const { search, page, limit } = req.query as any;
    const result = await AdminService.getBuyers({ search, page, limit });
    return res.json({ success: true, data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function updateBuyerStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const { isActive, reason } = req.body;
    const adminId = req.auth?.sub!;

    if (!id) {
      return res.status(400).json({ success: false, error: { message: 'Buyer ID is required.' } });
    }
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: { field: 'isActive', message: 'isActive must be an explicit boolean (true or false).' },
      });
    }

    const updated = await AdminService.updateBuyerStatus(id, isActive, reason || 'Admin account update', adminId);
    return res.json({ success: true, data: updated, message: 'Buyer account status updated.' });
  } catch (err) {
    next(err);
  }
}

export async function getWorkers(req: Request, res: Response, next: NextFunction) {
  try {
    const { status, availability, search, page, limit } = req.query as any;
    const result = await AdminService.getWorkers({ status, availability, search, page, limit });
    return res.json({ success: true, data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function verifyWorker(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const { status, reason, note } = req.body;
    const adminId = req.auth?.sub!;

    if (!id || !status) {
      return res.status(400).json({ success: false, error: { message: 'Worker ID and verification status are required.' } });
    }

    const updated = await AdminService.verifyWorker(id, status, reason || note || 'Fleet compliance review', adminId);
    return res.json({ success: true, data: updated, message: `Worker status updated to ${status}.` });
  } catch (err) {
    next(err);
  }
}

export async function getOrders(req: Request, res: Response, next: NextFunction) {
  try {
    const { tradeType, status, search, page, limit } = req.query as any;
    const result = await AdminService.getOrders({ tradeType, status, search, page, limit });
    return res.json({ success: true, data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function getOrderById(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    if (!id) {
      return res.status(400).json({ success: false, error: { message: 'Order ID is required.' } });
    }
    const order = await AdminService.getOrderById(id);
    return res.json({ success: true, data: order });
  } catch (err) {
    next(err);
  }
}

export async function updateOrderStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const { status, reason } = req.body;
    const adminId = req.auth?.sub!;

    if (!id || !status) {
      return res.status(400).json({ success: false, error: { message: 'Order ID and status are required.' } });
    }

    const normalizedStatus = String(status).trim().toUpperCase();
    if (!Object.values(OrderStatus).includes(normalizedStatus as OrderStatus)) {
      return res.status(400).json({
        success: false,
        error: {
          message: `Invalid order status "${status}". Must be one of: ${Object.values(OrderStatus).join(', ')}.`,
        },
      });
    }

    const updated = await AdminService.updateOrderStatus(id, normalizedStatus as OrderStatus, reason || 'Administrative order management', adminId);
    return res.json({ success: true, data: updated, message: `Order status updated to ${status}.` });
  } catch (err) {
    next(err);
  }
}

export async function handleRefundOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const adminId = req.auth?.sub!;
    const { amount, reason, disputeId } = req.body || {};

    if (!id) {
      return res.status(400).json({ success: false, error: { message: 'Order ID is required.' } });
    }

    const result = await AdminService.refundOrder(id, adminId, {
      ...(amount !== undefined && amount !== null && amount !== '' ? { amount: Number(amount) } : {}),
      reason: String(reason || ''),
      ...(typeof disputeId === 'string' && disputeId.trim() ? { disputeId: disputeId.trim() } : {}),
    });

    return res.status(200).json({
      success: true,
      message: `Order payment updated to ${result.payment.status}.`,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function getIntercityRoutes(req: Request, res: Response, next: NextFunction) {
  try {
    const routes = await AdminService.getIntercityRoutes();
    return res.json({ success: true, data: routes });
  } catch (err) {
    next(err);
  }
}

export async function getIntercityApprovals(req: Request, res: Response, next: NextFunction) {
  try {
    const approvals = await AdminService.getIntercityApprovals();
    return res.json({ success: true, data: approvals });
  } catch (err) {
    next(err);
  }
}

export async function decideIntercityApproval(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const { decision, notes } = req.body;
    const adminId = req.auth?.sub!;

    if (!id || !decision || (decision !== 'APPROVED' && decision !== 'REJECTED')) {
      return res.status(400).json({ success: false, error: { message: 'Approval ID and valid decision (APPROVED | REJECTED) are required.' } });
    }

    const result = await AdminService.decideIntercityApproval(id, decision, notes || 'Admin approval decision', adminId);
    return res.json({ success: true, data: result, message: `Order intercity trade ${decision.toLowerCase()}.` });
  } catch (err) {
    next(err);
  }
}

export async function getMarketsAndCities(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await AdminService.getMarketsAndCities();
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getTransactions(req: Request, res: Response, next: NextFunction) {
  try {
    const page = req.query.page ? Number(req.query.page) : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const withdrawalStatus =
      typeof req.query.withdrawalStatus === 'string' ? req.query.withdrawalStatus : undefined;
    const data = await AdminService.getTransactions({
      ...(page && Number.isFinite(page) ? { page } : {}),
      ...(limit && Number.isFinite(limit) ? { limit } : {}),
      ...(withdrawalStatus ? { withdrawalStatus } : {}),
    });
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getFarmerWithdrawals(req: Request, res: Response, next: NextFunction) {
  try {
    const page = req.query.page ? Number(req.query.page) : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const data = await AdminService.getFarmerWithdrawals({
      ...(page && Number.isFinite(page) ? { page } : {}),
      ...(limit && Number.isFinite(limit) ? { limit } : {}),
      ...(status ? { status } : {}),
      ...(search ? { search } : {}),
    });
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getPaymentTransactions(req: Request, res: Response, next: NextFunction) {
  try {
    const page = req.query.page ? Number(req.query.page) : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const method = typeof req.query.method === 'string' ? req.query.method : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const result = await AdminService.getPaymentTransactions({
      ...(page && Number.isFinite(page) ? { page } : {}),
      ...(limit && Number.isFinite(limit) ? { limit } : {}),
      ...(status ? { status } : {}),
      ...(method ? { method } : {}),
      ...(search ? { search } : {}),
    });
    return res.json({ success: true, data: result.items, meta: result.meta, summary: result.summary });
  } catch (err) {
    next(err);
  }
}

export async function getCashReconciliations(req: Request, res: Response, next: NextFunction) {
  try {
    const page = req.query.page ? Number(req.query.page) : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const result = await AdminService.getCashReconciliations({
      ...(page && Number.isFinite(page) ? { page } : {}),
      ...(limit && Number.isFinite(limit) ? { limit } : {}),
      ...(status ? { status } : {}),
      ...(search ? { search } : {}),
    });
    return res.json({ success: true, data: result.items, meta: result.meta, summary: result.summary });
  } catch (err) {
    next(err);
  }
}

export async function decideFarmerWithdrawal(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const { decision, externalTransferRef, notes, reason } = req.body || {};
    const normalizedDecision =
      decision === 'APPROVE' || decision === 'APPROVED'
        ? 'APPROVE'
        : decision === 'REJECT' || decision === 'REJECTED'
        ? 'REJECT'
        : null;

    if (!normalizedDecision) {
      return res.status(400).json({
        success: false,
        error: { field: 'decision', message: 'decision must be APPROVE or REJECT.' },
      });
    }

    const adminId = req.auth!.sub;
    const effectiveNotes = typeof notes === 'string' ? notes : typeof reason === 'string' ? reason : '';
    const data = await AdminService.decideFarmerWithdrawal(id, normalizedDecision, {
      ...(typeof externalTransferRef === 'string' ? { externalTransferRef } : {}),
      ...(effectiveNotes ? { notes: effectiveNotes } : {}),
      adminId,
    });

    return res.json({
      success: true,
      message:
        normalizedDecision === 'APPROVE'
          ? `Withdrawal ${data.reference} approved and recorded as COMPLETED.`
          : `Withdrawal ${data.reference} rejected and funds released to farmer balance.`,
      data,
    });
  } catch (err) {
    next(err);
  }
}

export async function decideCashReconciliation(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const { decision, notes } = req.body;
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      return res.status(400).json({
        success: false,
        error: { field: 'decision', message: 'decision must be APPROVED or REJECTED.' },
      });
    }
    const adminId = req.auth!.sub;
    const data = await AdminService.decideCashReconciliation(id, decision, notes || '', adminId);
    return res.json({
      success: true,
      message: `COD reconciliation ${decision.toLowerCase()} successfully.`,
      data,
    });
  } catch (err) {
    next(err);
  }
}

export async function getReports(req: Request, res: Response, next: NextFunction) {
  try {
    const period = req.query.period as any;
    const data = await AdminService.getReports(period);
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await AdminService.getSettings();
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function updatePricingRule(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const { value, isActive } = req.body;
    const adminId = req.auth?.sub!;

    if (!id) {
      return res.status(400).json({ success: false, error: { message: 'Pricing rule ID is required.' } });
    }

    const numericValue = Number(value);
    if (value === undefined || value === null || !Number.isFinite(numericValue) || numericValue < 0) {
      return res.status(400).json({
        success: false,
        error: { field: 'value', message: 'Pricing rule value must be a valid non-negative number.' },
      });
    }
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: { field: 'isActive', message: 'isActive must be an explicit boolean (true or false).' },
      });
    }

    const updated = await AdminService.updatePricingRule(id, numericValue, isActive, adminId);
    return res.json({ success: true, data: updated, message: 'Pricing policy rule updated.' });
  } catch (err) {
    next(err);
  }
}

export async function getAuditLogs(req: Request, res: Response, next: NextFunction) {
  try {
    const { page, limit, entityType, search } = req.query as any;
    const result = await AdminService.getAuditLogs({
      ...(page ? { page: Number(page) } : {}),
      limit: Number(limit) || 50,
      entityType,
      ...(typeof search === 'string' ? { search } : {}),
    });
    return res.json({ success: true, data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function getModerationReports(req: Request, res: Response, next: NextFunction) {
  try {
    const { status, targetType, reasonCategory, fromDate, toDate, page, limit } = req.query as any;
    const data = await ReportService.listAdminReports({
      ...(status ? { status: String(status) } : {}),
      ...(targetType ? { targetType: String(targetType) } : {}),
      ...(reasonCategory ? { reasonCategory: String(reasonCategory) } : {}),
      ...(fromDate ? { fromDate: String(fromDate) } : {}),
      ...(toDate ? { toDate: String(toDate) } : {}),
      ...(page !== undefined ? { page: Number(page) } : {}),
      ...(limit !== undefined ? { limit: Number(limit) } : {}),
    });
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getModerationReportDetail(req: Request, res: Response, next: NextFunction) {
  try {
    const rawId = req.params.reportId;
    const reportId = Array.isArray(rawId) ? rawId[0] : rawId;
    const data = await ReportService.getAdminReportDetail(reportId || '');
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function moderateReportAction(req: Request, res: Response, next: NextFunction) {
  try {
    const rawId = req.params.reportId;
    const reportId = Array.isArray(rawId) ? rawId[0] : rawId;
    const adminId = req.auth!.sub;
    const { status, action, resolution, reviewId } = req.body || {};
    const data = await ReportService.moderateReport(adminId, reportId || '', {
      status,
      action,
      resolution,
      reviewId,
    });
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getModerationReviews(req: Request, res: Response, next: NextFunction) {
  try {
    const { status, targetRole, search, page, limit } = req.query as Record<string, string | undefined>;
    const data = await ReportService.listAdminReviews({
      ...(status ? { status } : {}),
      ...(targetRole ? { targetRole } : {}),
      ...(search ? { search } : {}),
      ...(page ? { page: Number(page) } : {}),
      ...(limit ? { limit: Number(limit) } : {}),
    });
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function moderateReviewAction(req: Request, res: Response, next: NextFunction) {
  try {
    const rawId = req.params.reviewId;
    const reviewId = Array.isArray(rawId) ? rawId[0] : rawId;
    const adminId = req.auth!.sub;
    const { status, reason } = req.body || {};
    const data = await ReportService.moderateReview(adminId, reviewId || '', status, reason);
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getSupportTickets(req: Request, res: Response, next: NextFunction) {
  try {
    const { status, category, search, page, limit } = req.query as any;
    const result = await AdminService.getSupportTickets({
      ...(status ? { status: String(status) } : {}),
      ...(category ? { category: String(category) } : {}),
      ...(typeof search === 'string' && search.trim() ? { search: search.trim() } : {}),
      ...(page ? { page: Number(page) } : {}),
      ...(limit ? { limit: Number(limit) } : {}),
    });
    return res.json({ success: true, data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function updateSupportTicket(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramId(req);
    const adminId = req.auth!.sub;
    const { status, reply } = req.body || {};
    if (!id) {
      return res.status(400).json({ success: false, error: { message: 'Ticket ID is required.' } });
    }
    const updated = await AdminService.updateSupportTicket(id, { status, reply }, adminId);
    return res.json({ success: true, data: updated, message: 'Support ticket updated.' });
  } catch (err) {
    next(err);
  }
}
