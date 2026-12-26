/**
 * Deterministically computes a parent checkout order's aggregate status from its
 * per-farmer child orders.
 */
export function computeParentOrderRollupStatus(childStatuses) {
    if (childStatuses.length === 0)
        return 'CONFIRMED';
    const total = childStatuses.length;
    const count = (s) => childStatuses.filter((st) => st === s).length;
    if (count('CANCELLED') === total)
        return 'CANCELLED';
    if (count('REFUNDED') === total)
        return 'REFUNDED';
    const deliveredCount = count('DELIVERED');
    const partiallyDeliveredCount = count('PARTIALLY_DELIVERED');
    const disputedCount = count('DISPUTED');
    if (deliveredCount === total)
        return 'DELIVERED';
    const cancelledOrRefundedCount = count('CANCELLED') + count('REFUNDED');
    if (deliveredCount > 0 && deliveredCount + cancelledOrRefundedCount === total) {
        return 'PARTIALLY_DELIVERED';
    }
    if (deliveredCount > 0 || partiallyDeliveredCount > 0) {
        return 'PARTIALLY_DELIVERED';
    }
    if (disputedCount > 0)
        return 'DISPUTED';
    if (count('IN_TRANSIT') > 0)
        return 'IN_TRANSIT';
    if (count('READY_FOR_PICKUP') > 0)
        return 'READY_FOR_PICKUP';
    if (count('PREPARING') > 0)
        return 'PREPARING';
    if (count('CONFIRMED') > 0)
        return 'CONFIRMED';
    if (count('APPROVED') > 0)
        return 'APPROVED';
    if (count('PENDING_PAYMENT') > 0)
        return 'PENDING_PAYMENT';
    if (count('PENDING_APPROVAL') > 0)
        return 'PENDING_APPROVAL';
    return childStatuses[0];
}
/**
 * Deterministically rolls up parent order payment status across child orders
 * (especially relevant for multi-farmer COD where each child settles on delivery).
 */
export function computeParentPaymentRollupStatus(childOrders) {
    if (childOrders.length === 0)
        return null;
    const nonCancelled = childOrders.filter((c) => c.status !== 'CANCELLED');
    if (nonCancelled.length === 0) {
        return childOrders.every((c) => c.paymentStatus === 'FAILED') ? 'FAILED' : 'PENDING';
    }
    if (nonCancelled.every((c) => c.paymentStatus === 'REFUNDED'))
        return 'REFUNDED';
    if (nonCancelled.some((c) => c.paymentStatus === 'REFUNDED' || c.paymentStatus === 'PARTIALLY_REFUNDED')) {
        return 'PARTIALLY_REFUNDED';
    }
    if (nonCancelled.every((c) => c.paymentStatus === 'COMPLETED'))
        return 'COMPLETED';
    if (nonCancelled.every((c) => c.paymentStatus === 'FAILED'))
        return 'FAILED';
    return null;
}
/**
 * Synchronizes parent order status (and payment status if settled across children)
 * whenever a child order changes state. Safe to invoke when `orderIdOrParentId`
 * is a standalone order (no-op if it has neither parentOrderId nor childOrders).
 */
export async function syncParentOrderStatus(tx, orderIdOrParentId) {
    const target = await tx.order.findUnique({
        where: { id: orderIdOrParentId },
        select: { id: true, parentOrderId: true, isParentOrder: true, confirmedAt: true, cancelledAt: true },
    });
    if (!target)
        return null;
    const parentId = target.isParentOrder ? target.id : target.parentOrderId;
    if (!parentId)
        return null;
    const [parent, children] = await Promise.all([
        tx.order.findUnique({
            where: { id: parentId },
            select: { id: true, status: true, paymentStatus: true, confirmedAt: true, cancelledAt: true },
        }),
        tx.order.findMany({
            where: { parentOrderId: parentId },
            select: { status: true, paymentStatus: true, confirmedAt: true },
        }),
    ]);
    if (!parent || children.length === 0)
        return null;
    const nextStatus = computeParentOrderRollupStatus(children.map((c) => c.status));
    const nextPayment = computeParentPaymentRollupStatus(children);
    const firstConfirmed = children.find((c) => c.confirmedAt)?.confirmedAt ?? null;
    await tx.order.update({
        where: { id: parentId },
        data: {
            status: nextStatus,
            ...(nextPayment && parent.paymentStatus !== 'REFUNDED'
                ? { paymentStatus: nextPayment }
                : {}),
            ...(firstConfirmed && !parent.confirmedAt ? { confirmedAt: firstConfirmed } : {}),
            ...(nextStatus === 'CANCELLED' && !parent.cancelledAt
                ? { cancelledAt: new Date() }
                : {}),
        },
    });
    return nextStatus;
}
//# sourceMappingURL=order-hierarchy.service.js.map