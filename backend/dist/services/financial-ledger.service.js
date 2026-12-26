import crypto from 'crypto';
import { AuditAction, FarmerWithdrawalStatus, LedgerDirection, LedgerEntryType, OrderStatus, PaymentStatus, } from '@prisma/client';
import prisma from '../config/prisma.js';
import { sanitizeActorId } from '../middleware/requireAuth.js';
import { NotificationService } from './notification.service.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../utils/errors.js';
export function roundEtb2(value) {
    const rounded = Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
    return rounded === 0 ? 0 : rounded;
}
export function roundEtb4(value) {
    const rounded = Math.round((Number(value || 0) + Number.EPSILON) * 10000) / 10000;
    return rounded === 0 ? 0 : rounded;
}
/**
 * Computes each farmer's cumulative refund debit target on a payment/order proportionally
 * to their produce subtotal share relative to the total buyer payment, strictly capped at
 * their earned produce subtotal so delivery fees/platform commissions never over-deduct.
 */
export function allocateRefundAcrossFarmers(params) {
    const result = new Map();
    const paid = Number(params.paymentAmount || 0);
    const refunded = Number(params.cumulativeRefundAmount || 0);
    if (paid <= 0 || refunded <= 0 || params.farmerSubtotals.length === 0) {
        return result;
    }
    const aggregatedByFarmer = new Map();
    for (const row of params.farmerSubtotals) {
        if (!row.farmerId || Number(row.subtotal) <= 0)
            continue;
        aggregatedByFarmer.set(row.farmerId, (aggregatedByFarmer.get(row.farmerId) || 0) + Number(row.subtotal));
    }
    if (aggregatedByFarmer.size === 0)
        return result;
    const isFullRefund = refunded + 0.01 >= paid;
    const ratio = isFullRefund ? 1 : Math.min(1, Math.max(0, refunded / paid));
    for (const [farmerId, farmerSubtotal] of aggregatedByFarmer.entries()) {
        const rawTarget = isFullRefund ? farmerSubtotal : farmerSubtotal * ratio;
        const bounded = Math.min(farmerSubtotal, Math.max(0, rawTarget));
        const rounded = roundEtb2(bounded);
        if (rounded > 0) {
            result.set(farmerId, rounded);
        }
    }
    return result;
}
/**
 * Splits order totals proportionally across per-farmer line groups so child orders
 * sum cleanly to the parent order totals with remainder assigned to the final child.
 */
export function allocateChildOrderShares(params) {
    const count = params.farmerSubtotals.length;
    if (count === 0)
        return [];
    const totalProd = Math.max(0.01, params.farmerSubtotals.reduce((sum, s) => sum + Number(s.subtotal || 0), 0));
    let remDelivery = roundEtb2(params.deliveryFee);
    let remTransport = roundEtb2(params.transportFee);
    let remLoading = roundEtb2(params.loadingFee);
    let remPlatformComm = roundEtb2(params.platformCommission);
    let remLogisticsComm = roundEtb2(params.logisticsCommission);
    let remTax = roundEtb2(params.taxAmount);
    let remDiscount = roundEtb2(params.discountAmount);
    return params.farmerSubtotals.map((entry, idx) => {
        const isLast = idx === count - 1;
        const weight = Number(entry.subtotal || 0) / totalProd;
        const takeShare = (remaining, total) => {
            if (isLast)
                return [roundEtb2(Math.max(0, remaining)), 0];
            const part = roundEtb2(Math.min(remaining, Math.max(0, total * weight)));
            return [part, roundEtb2(Math.max(0, remaining - part))];
        };
        const [deliveryFee, nextRemDelivery] = takeShare(remDelivery, params.deliveryFee);
        remDelivery = nextRemDelivery;
        const [transportFee, nextRemTransport] = takeShare(remTransport, params.transportFee);
        remTransport = nextRemTransport;
        const [loadingFee, nextRemLoading] = takeShare(remLoading, params.loadingFee);
        remLoading = nextRemLoading;
        const [platformCommission, nextRemPlatform] = takeShare(remPlatformComm, params.platformCommission);
        remPlatformComm = nextRemPlatform;
        const [logisticsCommission, nextRemLogistics] = takeShare(remLogisticsComm, params.logisticsCommission);
        remLogisticsComm = nextRemLogistics;
        const [taxAmount, nextRemTax] = takeShare(remTax, params.taxAmount);
        remTax = nextRemTax;
        const [discountAmount, nextRemDiscount] = takeShare(remDiscount, params.discountAmount);
        remDiscount = nextRemDiscount;
        const productSubtotal = roundEtb2(entry.subtotal);
        const totalAmount = roundEtb2(Math.max(0, productSubtotal +
            deliveryFee +
            transportFee +
            loadingFee +
            platformCommission +
            logisticsCommission +
            taxAmount -
            discountAmount));
        return {
            farmerId: entry.farmerId,
            productSubtotal,
            deliveryFee,
            transportFee,
            loadingFee,
            platformCommission,
            logisticsCommission,
            taxAmount,
            discountAmount,
            totalAmount,
        };
    });
}
async function acquireFarmerLedgerLock(tx, farmerId) {
    const lockKey = `farmer-ledger:${farmerId}`;
    if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw `SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
    }
}
async function createLedgerEntryIdempotent(tx, data) {
    const safeAmount = roundEtb4(data.amount);
    if (safeAmount <= 0)
        return false;
    const existing = await tx.financialLedgerEntry.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
        select: { id: true },
    });
    if (existing)
        return false;
    await tx.financialLedgerEntry.create({
        data: {
            farmerId: data.farmerId,
            orderId: data.orderId ?? null,
            paymentId: data.paymentId ?? null,
            withdrawalId: data.withdrawalId ?? null,
            entryType: data.entryType,
            direction: data.direction,
            amount: safeAmount,
            idempotencyKey: data.idempotencyKey,
            description: data.description ?? null,
            ...(data.metadata !== undefined ? { metadata: data.metadata } : {}),
        },
    });
    return true;
}
export class FinancialLedgerService {
    /**
     * Synchronizes all settled sales credits, proportional refund debits, and
     * withdrawal reserve/release entries for a farmer into FinancialLedgerEntry
     * using deterministic unique idempotency keys. Safe and idempotent to call repeatedly.
     */
    static async syncFarmerLedger(tx, farmerId) {
        await acquireFarmerLedgerLock(tx, farmerId);
        const [creditedEntries, candidateItems, farmerWithdrawals] = await Promise.all([
            tx.financialLedgerEntry.findMany({
                where: { farmerId },
                select: {
                    orderId: true,
                    paymentId: true,
                    withdrawalId: true,
                    entryType: true,
                    amount: true,
                    idempotencyKey: true,
                },
            }),
            tx.orderItem.findMany({
                where: {
                    listing: { farmerId },
                    order: {
                        isParentOrder: false,
                        OR: [
                            { status: OrderStatus.DELIVERED },
                            {
                                status: OrderStatus.REFUNDED,
                                deliveryJob: { status: 'DELIVERED' },
                            },
                            {
                                status: OrderStatus.REFUNDED,
                                shipmentOrders: { some: { shipment: { status: 'DELIVERED' } } },
                            },
                        ],
                    },
                },
                include: {
                    order: {
                        include: {
                            payment: true,
                            parentOrder: {
                                include: {
                                    payment: true,
                                    childOrders: {
                                        include: { items: { select: { subtotal: true, agreedUnitPrice: true, quantity: true, listing: { select: { farmerId: true } } } } },
                                    },
                                },
                            },
                            items: { select: { subtotal: true, agreedUnitPrice: true, quantity: true, listing: { select: { farmerId: true } } } },
                        },
                    },
                },
            }),
            tx.farmerWithdrawal.findMany({
                where: { farmerId },
                select: { id: true, reference: true, amount: true, status: true, destination: true },
            }),
        ]);
        const existingSaleOrderIds = new Set(creditedEntries
            .filter((e) => e.entryType === LedgerEntryType.ORDER_SALE_CREDIT && e.orderId)
            .map((e) => e.orderId));
        // 1. Group settled items by non-parent orderId and insert ORDER_SALE_CREDIT once per order
        const itemsByOrderId = new Map();
        for (const item of candidateItems) {
            const list = itemsByOrderId.get(item.orderId) || [];
            list.push(item);
            itemsByOrderId.set(item.orderId, list);
        }
        for (const [orderId, orderItems] of itemsByOrderId.entries()) {
            const orderSubtotal = orderItems.reduce((sum, it) => sum + Number(it.subtotal || Number(it.agreedUnitPrice) * Number(it.quantity)), 0);
            if (orderSubtotal > 0 && !existingSaleOrderIds.has(orderId)) {
                const created = await createLedgerEntryIdempotent(tx, {
                    farmerId,
                    orderId,
                    entryType: LedgerEntryType.ORDER_SALE_CREDIT,
                    direction: LedgerDirection.CREDIT,
                    amount: orderSubtotal,
                    idempotencyKey: `sale:${orderId}:${farmerId}`,
                    description: `Delivered produce earnings for order #${orderId.slice(-6).toUpperCase()}`,
                });
                if (created)
                    existingSaleOrderIds.add(orderId);
            }
            // 2. Backfill proportional refund debits for refunded/partially-refunded payments on credited orders
            const sampleOrder = orderItems[0].order;
            const effectivePayment = sampleOrder.payment || sampleOrder.parentOrder?.payment;
            const cumulativeRefund = Number(effectivePayment?.refundAmount || 0);
            if (effectivePayment && cumulativeRefund > 0 && existingSaleOrderIds.has(orderId)) {
                const allItems = sampleOrder.parentOrder
                    ? sampleOrder.parentOrder.childOrders.flatMap((c) => c.items)
                    : sampleOrder.items;
                const farmerShares = allItems.map((it) => ({
                    farmerId: it.listing.farmerId,
                    subtotal: Number(it.subtotal || Number(it.agreedUnitPrice) * Number(it.quantity)),
                }));
                const targets = allocateRefundAcrossFarmers({
                    paymentAmount: Number(effectivePayment.amount),
                    cumulativeRefundAmount: cumulativeRefund,
                    farmerSubtotals: farmerShares,
                });
                const targetDebit = targets.get(farmerId) || 0;
                const alreadyDebitedForPayment = creditedEntries
                    .filter((e) => e.paymentId === effectivePayment.id &&
                    (e.entryType === LedgerEntryType.PARTIAL_REFUND_DEBIT ||
                        e.entryType === LedgerEntryType.FULL_REFUND_DEBIT))
                    .reduce((sum, e) => sum + Number(e.amount), 0);
                const delta = roundEtb2(Math.max(0, targetDebit - alreadyDebitedForPayment));
                if (delta > 0) {
                    const isFullRefund = effectivePayment.status === PaymentStatus.REFUNDED ||
                        cumulativeRefund + 0.01 >= Number(effectivePayment.amount);
                    await createLedgerEntryIdempotent(tx, {
                        farmerId,
                        orderId,
                        paymentId: effectivePayment.id,
                        entryType: isFullRefund
                            ? LedgerEntryType.FULL_REFUND_DEBIT
                            : LedgerEntryType.PARTIAL_REFUND_DEBIT,
                        direction: LedgerDirection.DEBIT,
                        amount: delta,
                        idempotencyKey: `refund:${effectivePayment.id}:${farmerId}:cum:${Math.round(cumulativeRefund * 100)}`,
                        description: `${isFullRefund ? 'Full' : 'Partial'} refund deduction on order #${orderId.slice(-6).toUpperCase()}`,
                    });
                }
            }
        }
        // 3. Synchronize withdrawal reserve and rejection release ledger entries
        for (const wd of farmerWithdrawals) {
            await createLedgerEntryIdempotent(tx, {
                farmerId,
                withdrawalId: wd.id,
                entryType: LedgerEntryType.WITHDRAWAL_RESERVE,
                direction: LedgerDirection.DEBIT,
                amount: Number(wd.amount),
                idempotencyKey: `wd-reserve:${wd.id}`,
                description: `Withdrawal request ${wd.reference} (${wd.destination})`,
            });
            if (wd.status === FarmerWithdrawalStatus.REJECTED ||
                wd.status === FarmerWithdrawalStatus.FAILED) {
                await createLedgerEntryIdempotent(tx, {
                    farmerId,
                    withdrawalId: wd.id,
                    entryType: LedgerEntryType.WITHDRAWAL_RELEASE,
                    direction: LedgerDirection.CREDIT,
                    amount: Number(wd.amount),
                    idempotencyKey: `wd-release:${wd.id}`,
                    description: `Released funds from ${wd.status.toLowerCase()} withdrawal ${wd.reference}`,
                });
            }
        }
    }
    /**
     * Computes authoritative ledger-backed balances for a farmer.
     */
    static async getFarmerFinancialSummary(tx, farmerId, limit = 50) {
        await this.syncFarmerLedger(tx, farmerId);
        const [ledgerRows, withdrawals, pendingAggregate, recentEntries] = await Promise.all([
            tx.financialLedgerEntry.findMany({
                where: { farmerId },
                select: { entryType: true, direction: true, amount: true },
            }),
            tx.farmerWithdrawal.findMany({
                where: { farmerId },
                orderBy: { requestedAt: 'desc' },
                take: limit,
            }),
            tx.orderItem.aggregate({
                where: {
                    listing: { farmerId },
                    order: {
                        isParentOrder: false,
                        status: {
                            in: [
                                OrderStatus.CONFIRMED,
                                OrderStatus.PREPARING,
                                OrderStatus.READY_FOR_PICKUP,
                                OrderStatus.IN_TRANSIT,
                            ],
                        },
                    },
                },
                _sum: { subtotal: true },
            }),
            tx.financialLedgerEntry.findMany({
                where: { farmerId },
                orderBy: { createdAt: 'desc' },
                take: limit,
                include: {
                    order: { select: { id: true, status: true } },
                    withdrawal: { select: { id: true, reference: true, status: true, destination: true, externalTransferRef: true } },
                },
            }),
        ]);
        let totalCredits = 0;
        let totalDebits = 0;
        let grossDeliveredSales = 0;
        let totalRefundDeductions = 0;
        for (const row of ledgerRows) {
            const amt = Number(row.amount);
            if (row.direction === LedgerDirection.CREDIT)
                totalCredits += amt;
            else
                totalDebits += amt;
            if (row.entryType === LedgerEntryType.ORDER_SALE_CREDIT) {
                grossDeliveredSales += amt;
            }
            else if (row.entryType === LedgerEntryType.PARTIAL_REFUND_DEBIT ||
                row.entryType === LedgerEntryType.FULL_REFUND_DEBIT) {
                totalRefundDeductions += amt;
            }
        }
        const completedWithdrawals = roundEtb2(withdrawals
            .filter((w) => w.status === FarmerWithdrawalStatus.COMPLETED)
            .reduce((sum, w) => sum + Number(w.amount), 0));
        const pendingWithdrawals = roundEtb2(withdrawals
            .filter((w) => w.status === FarmerWithdrawalStatus.PENDING ||
            w.status === FarmerWithdrawalStatus.PROCESSING)
            .reduce((sum, w) => sum + Number(w.amount), 0));
        const netEarnedRevenue = roundEtb2(Math.max(0, grossDeliveredSales - totalRefundDeductions));
        const availableBalance = roundEtb2(Math.max(0, totalCredits - totalDebits));
        const pendingSettlement = roundEtb2(Number(pendingAggregate._sum?.subtotal || 0));
        return {
            availableBalance,
            pendingSettlement,
            lifetimeRevenue: roundEtb2(grossDeliveredSales),
            netRevenue: netEarnedRevenue,
            refundDeductions: roundEtb2(totalRefundDeductions),
            completedWithdrawals,
            pendingWithdrawals,
            totalWithdrawn: roundEtb2(completedWithdrawals + pendingWithdrawals),
            withdrawals,
            recentEntries,
        };
    }
    /**
     * Records proportional refund deductions into FinancialLedgerEntry inside an active
     * refund transaction for each affected farmer who actually earned ORDER_SALE_CREDIT.
     */
    static async recordRefundDebitsInTx(tx, params) {
        const distinctFarmers = Array.from(new Set(params.farmerShares.map((f) => f.farmerId).filter(Boolean)));
        if (distinctFarmers.length === 0)
            return;
        const targets = allocateRefundAcrossFarmers({
            paymentAmount: params.paymentAmount,
            cumulativeRefundAmount: params.cumulativeRefundAmount,
            farmerSubtotals: params.farmerShares,
        });
        for (const farmerId of distinctFarmers) {
            await acquireFarmerLedgerLock(tx, farmerId);
            const targetDebit = targets.get(farmerId) || 0;
            if (targetDebit <= 0)
                continue;
            // Only debit a farmer if the sale on this order tree actually settled/credited (or was delivered)
            const saleCredit = await tx.financialLedgerEntry.findFirst({
                where: {
                    farmerId,
                    orderId: { in: params.orderIdsForCreditedCheck },
                    entryType: LedgerEntryType.ORDER_SALE_CREDIT,
                },
                select: { id: true, orderId: true },
            });
            if (!saleCredit) {
                // Ensure prior DELIVERED orders without a ledger row are synced before skipping pre-delivery cancellations
                await this.syncFarmerLedger(tx, farmerId);
                const resyncedCredit = await tx.financialLedgerEntry.findFirst({
                    where: {
                        farmerId,
                        orderId: { in: params.orderIdsForCreditedCheck },
                        entryType: LedgerEntryType.ORDER_SALE_CREDIT,
                    },
                    select: { id: true, orderId: true },
                });
                if (!resyncedCredit)
                    continue;
            }
            const existingDebits = await tx.financialLedgerEntry.aggregate({
                where: {
                    farmerId,
                    paymentId: params.paymentId,
                    entryType: {
                        in: [LedgerEntryType.PARTIAL_REFUND_DEBIT, LedgerEntryType.FULL_REFUND_DEBIT],
                    },
                },
                _sum: { amount: true },
            });
            const alreadyDebited = Number(existingDebits._sum?.amount || 0);
            const deltaDebit = roundEtb2(Math.max(0, targetDebit - alreadyDebited));
            if (deltaDebit <= 0)
                continue;
            await createLedgerEntryIdempotent(tx, {
                farmerId,
                orderId: saleCredit?.orderId || params.targetOrderIdForEntry || null,
                paymentId: params.paymentId,
                entryType: params.isFullRefund
                    ? LedgerEntryType.FULL_REFUND_DEBIT
                    : LedgerEntryType.PARTIAL_REFUND_DEBIT,
                direction: LedgerDirection.DEBIT,
                amount: deltaDebit,
                idempotencyKey: `refund:${params.paymentId}:${farmerId}:order:${saleCredit?.orderId || params.targetOrderIdForEntry || 'root'}:cum:${Math.round(params.cumulativeRefundAmount * 100)}`,
                description: `${params.isFullRefund ? 'Full' : 'Partial'} refund adjustment: ${params.reason}`,
                metadata: {
                    cumulativeRefundAmount: params.cumulativeRefundAmount,
                    refundChunkAmount: params.refundChunkAmount ?? deltaDebit,
                    targetCumulativeDebit: targetDebit,
                },
            });
        }
    }
    /**
     * Creates a V1 manual-verification PENDING farmer withdrawal request and atomically
     * reserves funds in FinancialLedgerEntry inside a Serializable transaction.
     */
    static async createPendingWithdrawal(farmerId, input) {
        const withdrawAmount = roundEtb2(Number(input.amount));
        if (!Number.isFinite(withdrawAmount) || withdrawAmount <= 0) {
            throw new ValidationError('A valid positive withdrawal amount is required.', 'amount');
        }
        const cleanDestination = String(input.destination || 'Telebirr').trim();
        if (!cleanDestination) {
            throw new ValidationError('Payout destination is required.', 'destination');
        }
        const result = await prisma.$transaction(async (tx) => {
            const farmerProfile = await tx.farmerProfile.findFirst({ where: { userId: farmerId } });
            if (!farmerProfile) {
                throw new NotFoundError('Farmer profile not found.');
            }
            if (farmerProfile.verificationStatus !== 'VERIFIED') {
                throw new BusinessRuleError('Your farm account must be verified before requesting payouts.', 'FARMER_UNVERIFIED', 'verificationStatus', 403);
            }
            const summary = await this.getFarmerFinancialSummary(tx, farmerId, 20);
            if (withdrawAmount > summary.availableBalance + 0.001) {
                throw new BusinessRuleError(`Insufficient available balance for withdrawal. Requested ETB ${withdrawAmount.toLocaleString()}, available ETB ${summary.availableBalance.toLocaleString()}.`, 'INSUFFICIENT_BALANCE', 'amount', 400);
            }
            const reference = `WD-${Date.now().toString().slice(-6)}-${crypto.randomInt(100, 999)}`;
            const created = await tx.farmerWithdrawal.create({
                data: {
                    farmerId,
                    reference,
                    amount: withdrawAmount,
                    destination: cleanDestination,
                    payoutMethod: input.payoutMethod ? String(input.payoutMethod).trim() : cleanDestination,
                    accountNumber: input.accountNumber ? String(input.accountNumber).trim() : null,
                    notes: input.notes ? String(input.notes).trim() : null,
                    status: FarmerWithdrawalStatus.PENDING,
                    processedAt: null,
                },
            });
            await createLedgerEntryIdempotent(tx, {
                farmerId,
                withdrawalId: created.id,
                entryType: LedgerEntryType.WITHDRAWAL_RESERVE,
                direction: LedgerDirection.DEBIT,
                amount: withdrawAmount,
                idempotencyKey: `wd-reserve:${created.id}`,
                description: `Reserved funds for pending withdrawal ${reference}`,
            });
            await tx.auditLog.create({
                data: {
                    actorId: sanitizeActorId(farmerId),
                    action: AuditAction.CREATE,
                    entityType: 'FarmerWithdrawal',
                    entityId: created.id,
                    newValue: {
                        reference: created.reference,
                        amount: withdrawAmount,
                        destination: created.destination,
                        status: created.status,
                    },
                    reason: 'Farmer requested manual payout withdrawal',
                },
            });
            return {
                id: created.id,
                reference: created.reference,
                amount: Number(created.amount),
                destination: created.destination,
                payoutMethod: created.payoutMethod,
                accountNumber: created.accountNumber,
                status: 'Pending Admin Approval',
                rawStatus: created.status,
                date: created.requestedAt.toISOString(),
                remainingBalance: roundEtb2(Math.max(0, summary.availableBalance - withdrawAmount)),
            };
        }, { isolationLevel: 'Serializable', maxWait: 10000, timeout: 15000 });
        NotificationService.notifyUserLogisticsEvent({
            userId: farmerId,
            title: 'Withdrawal Request Submitted',
            message: `Your withdrawal request for ETB ${withdrawAmount.toLocaleString()} (${result.reference}) to ${result.destination} is pending admin transfer verification.`,
            type: 'FARMER_WITHDRAWAL',
            metadata: {
                withdrawalId: result.id,
                reference: result.reference,
                amount: withdrawAmount,
                status: 'PENDING',
            },
            sendSms: true,
        });
        return result;
    }
    /**
     * Admin/Superadmin manual payout verification workflow.
     * Only transitions PENDING/PROCESSING -> COMPLETED when an externalTransferRef is recorded,
     * or -> REJECTED while releasing the reserved funds back into the farmer's available balance.
     */
    static async decideFarmerWithdrawal(params) {
        const decision = params.decision;
        const cleanRef = String(params.externalTransferRef || '').trim();
        const cleanNotes = String(params.notes || '').trim();
        if (decision === 'APPROVE' && cleanRef.length < 3) {
            throw new ValidationError('An external transfer reference (minimum 3 characters) is required to mark a withdrawal COMPLETED.', 'externalTransferRef');
        }
        if (decision === 'REJECT' && cleanNotes.length < 3) {
            throw new ValidationError('A rejection reason (minimum 3 characters) is required when declining a withdrawal.', 'notes');
        }
        const updated = await prisma.$transaction(async (tx) => {
            const existing = await tx.farmerWithdrawal.findUnique({
                where: { id: params.withdrawalId },
                include: {
                    farmer: { select: { id: true, fullName: true, phone: true } },
                },
            });
            if (!existing) {
                throw new NotFoundError('Farmer withdrawal request not found.');
            }
            if (existing.status !== FarmerWithdrawalStatus.PENDING &&
                existing.status !== FarmerWithdrawalStatus.PROCESSING) {
                throw new BusinessRuleError(`Withdrawal ${existing.reference} is already ${existing.status.toLowerCase()}.`, 'ALREADY_DECIDED', 'status', 409);
            }
            await acquireFarmerLedgerLock(tx, existing.farmerId);
            const actorId = sanitizeActorId(params.adminId);
            const now = new Date();
            const nextStatus = decision === 'APPROVE'
                ? FarmerWithdrawalStatus.COMPLETED
                : FarmerWithdrawalStatus.REJECTED;
            const claimed = await tx.farmerWithdrawal.updateMany({
                where: {
                    id: existing.id,
                    status: { in: [FarmerWithdrawalStatus.PENDING, FarmerWithdrawalStatus.PROCESSING] },
                },
                data: {
                    status: nextStatus,
                    reviewedById: actorId,
                    reviewedAt: now,
                    processedAt: now,
                    ...(decision === 'APPROVE'
                        ? {
                            externalTransferRef: cleanRef,
                            ...(cleanNotes ? { notes: cleanNotes } : {}),
                        }
                        : {
                            rejectionReason: cleanNotes,
                            notes: cleanNotes,
                        }),
                },
            });
            if (claimed.count === 0) {
                throw new BusinessRuleError('Withdrawal status changed concurrently. Please refresh and retry.', 'WITHDRAWAL_CONFLICT', 'status', 409);
            }
            if (decision === 'REJECT') {
                await createLedgerEntryIdempotent(tx, {
                    farmerId: existing.farmerId,
                    withdrawalId: existing.id,
                    entryType: LedgerEntryType.WITHDRAWAL_RELEASE,
                    direction: LedgerDirection.CREDIT,
                    amount: Number(existing.amount),
                    idempotencyKey: `wd-release:${existing.id}`,
                    description: `Released reserved funds after admin rejection: ${cleanNotes}`,
                });
            }
            await tx.auditLog.create({
                data: {
                    actorId,
                    action: decision === 'APPROVE' ? AuditAction.APPROVE : AuditAction.REJECT,
                    entityType: 'FarmerWithdrawal',
                    entityId: existing.id,
                    previousValue: { status: existing.status },
                    newValue: {
                        status: nextStatus,
                        ...(decision === 'APPROVE'
                            ? { externalTransferRef: cleanRef }
                            : { rejectionReason: cleanNotes }),
                    },
                    reason: decision === 'APPROVE'
                        ? `Verified manual transfer (${cleanRef})`
                        : cleanNotes,
                },
            });
            const fresh = await tx.farmerWithdrawal.findUniqueOrThrow({
                where: { id: existing.id },
                include: {
                    farmer: { select: { id: true, fullName: true, phone: true } },
                    reviewedBy: { select: { id: true, fullName: true } },
                },
            });
            return fresh;
        }, { isolationLevel: 'Serializable', maxWait: 10000, timeout: 15000 });
        NotificationService.notifyUserLogisticsEvent({
            userId: updated.farmerId,
            title: decision === 'APPROVE'
                ? 'Withdrawal Transfer Completed'
                : 'Withdrawal Request Declined',
            message: decision === 'APPROVE'
                ? `Your payout request ${updated.reference} (ETB ${Number(updated.amount).toLocaleString()}) has been transferred. Ref: ${updated.externalTransferRef}.`
                : `Your payout request ${updated.reference} (ETB ${Number(updated.amount).toLocaleString()}) was declined (${updated.rejectionReason}). Funds have been returned to your available balance.`,
            type: 'FARMER_WITHDRAWAL',
            metadata: {
                withdrawalId: updated.id,
                reference: updated.reference,
                status: updated.status,
                externalTransferRef: updated.externalTransferRef,
            },
            sendSms: true,
        });
        return {
            id: updated.id,
            reference: updated.reference,
            farmerId: updated.farmerId,
            farmerName: updated.farmer.fullName,
            farmerPhone: updated.farmer.phone,
            amount: Number(updated.amount),
            destination: updated.destination,
            payoutMethod: updated.payoutMethod,
            accountNumber: updated.accountNumber,
            status: updated.status,
            externalTransferRef: updated.externalTransferRef,
            rejectionReason: updated.rejectionReason,
            notes: updated.notes,
            reviewedBy: updated.reviewedBy?.fullName || null,
            requestedAt: updated.requestedAt,
            reviewedAt: updated.reviewedAt,
            processedAt: updated.processedAt,
        };
    }
}
//# sourceMappingURL=financial-ledger.service.js.map