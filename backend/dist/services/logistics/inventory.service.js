import prisma from '../../config/prisma.js';
import { BusinessRuleError } from '../../utils/errors.js';
/**
 * Concurrency-safe atomic inventory reservation engine.
 * Uses SQL-level atomic guards + DB CHECK constraints so simultaneous orders
 * cannot oversell or produce negative stock/reservations.
 */
export const inventoryService = {
    /**
     * Check available unreserved stock for a product listing.
     */
    async getAvailableStock(listingId) {
        const listing = await prisma.productListing.findUnique({
            where: { id: listingId },
            select: { stockQuantity: true, reservedQuantity: true, status: true },
        });
        if (!listing || listing.status !== 'ACTIVE')
            return 0;
        const stock = Number(listing.stockQuantity);
        const reserved = Number(listing.reservedQuantity);
        return Math.max(0, stock - reserved);
    },
    /**
     * Atomically reserve stock inside a Prisma interactive transaction.
     * Performs conditional row-level UPDATE with `(stockQuantity - reservedQuantity) >= qty`
     * so concurrent requests cannot race past stock limits.
     */
    async reserveStock(tx, listingId, quantity, productName = 'Product') {
        if (!Number.isFinite(quantity) || quantity <= 0) {
            throw new BusinessRuleError('Reservation quantity must be greater than zero.', 'INVALID_QUANTITY', 'quantity', 400);
        }
        const updatedCount = await tx.$executeRaw `
      UPDATE "product_listings"
      SET "reservedQuantity" = "reservedQuantity" + ${quantity},
          "updatedAt" = NOW()
      WHERE "id" = ${listingId}
        AND "status" = 'ACTIVE'
        AND ("stockQuantity" - "reservedQuantity") >= ${quantity}
    `;
        if (Number(updatedCount) === 0) {
            const listing = await tx.productListing.findUnique({
                where: { id: listingId },
                select: { stockQuantity: true, reservedQuantity: true, status: true, unit: true, name: true },
            });
            if (!listing) {
                throw new BusinessRuleError(`Product listing ${listingId} not found.`, 'PRODUCT_NOT_FOUND', 'listingId', 404);
            }
            if (listing.status !== 'ACTIVE') {
                throw new BusinessRuleError(`Product "${listing.name || productName}" is currently not active for purchase.`, 'PRODUCT_INACTIVE', 'listingId', 400);
            }
            const available = Math.max(0, Number(listing.stockQuantity) - Number(listing.reservedQuantity));
            throw new BusinessRuleError(`The requested quantity (${quantity} ${listing.unit}) is no longer available for "${listing.name || productName}". Currently available: ${available} ${listing.unit}.`, 'INSUFFICIENT_STOCK', 'quantity', 400);
        }
    },
    /**
     * Commit reservation upon successful payment / order confirmation:
     * Atomically decrements stockQuantity and reservedQuantity, marking OUT_OF_STOCK if depleted.
     */
    async commitReservation(tx, listingId, quantity) {
        if (!Number.isFinite(quantity) || quantity <= 0)
            return;
        await tx.$executeRaw `
      UPDATE "product_listings"
      SET "stockQuantity" = GREATEST(0, "stockQuantity" - ${quantity}),
          "reservedQuantity" = GREATEST(0, "reservedQuantity" - ${quantity}),
          "status" = CASE
            WHEN GREATEST(0, "stockQuantity" - ${quantity}) <= 0 THEN 'OUT_OF_STOCK'::"ListingStatus"
            ELSE "status"
          END,
          "updatedAt" = NOW()
      WHERE "id" = ${listingId}
    `;
    },
    /**
     * Release reserved stock upon cancellation, rejection, or expired unpaid order.
     */
    async releaseReservation(tx, listingId, quantity) {
        if (!Number.isFinite(quantity) || quantity <= 0)
            return;
        await tx.$executeRaw `
      UPDATE "product_listings"
      SET "reservedQuantity" = GREATEST(0, "reservedQuantity" - ${quantity}),
          "updatedAt" = NOW()
      WHERE "id" = ${listingId}
    `;
    },
    /**
     * Release reservations held by unpaid inter-city/local orders whose reservation window expired.
     */
    async releaseExpiredReservations() {
        const expiredOrders = await prisma.order.findMany({
            where: {
                parentOrderId: null,
                status: { in: ['PENDING_PAYMENT', 'PENDING_APPROVAL'] },
                paymentStatus: { in: ['PENDING', 'FAILED'] },
                reservationExpiresAt: { lt: new Date() },
            },
            include: {
                items: true,
                childOrders: { include: { items: true } },
            },
            take: 50,
        });
        let releasedCount = 0;
        for (const order of expiredOrders) {
            await prisma.$transaction(async (tx) => {
                const locked = await tx.order.findUnique({
                    where: { id: order.id },
                    select: { status: true, paymentStatus: true, reservationExpiresAt: true },
                });
                if (!locked ||
                    !['PENDING_PAYMENT', 'PENDING_APPROVAL'].includes(locked.status) ||
                    !locked.reservationExpiresAt ||
                    locked.reservationExpiresAt >= new Date()) {
                    return;
                }
                const effectiveItems = order.isParentOrder && order.childOrders.length > 0
                    ? order.childOrders.flatMap((c) => c.items)
                    : order.items;
                for (const item of effectiveItems) {
                    await this.releaseReservation(tx, item.listingId, Number(item.quantity));
                }
                const expirationReason = 'Inventory reservation expired prior to payment confirmation.';
                await tx.order.update({
                    where: { id: order.id },
                    data: {
                        status: 'CANCELLED',
                        cancelledAt: new Date(),
                        cancellationReason: expirationReason,
                    },
                });
                if (order.isParentOrder && order.childOrders.length > 0) {
                    await tx.order.updateMany({
                        where: { parentOrderId: order.id, status: { not: 'CANCELLED' } },
                        data: {
                            status: 'CANCELLED',
                            cancelledAt: new Date(),
                            cancellationReason: expirationReason,
                        },
                    });
                }
                releasedCount++;
            });
        }
        return releasedCount;
    },
};
//# sourceMappingURL=inventory.service.js.map