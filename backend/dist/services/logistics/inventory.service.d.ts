import type { Prisma } from '@prisma/client';
/**
 * Concurrency-safe atomic inventory reservation engine.
 * Uses SQL-level atomic guards + DB CHECK constraints so simultaneous orders
 * cannot oversell or produce negative stock/reservations.
 */
export declare const inventoryService: {
    /**
     * Check available unreserved stock for a product listing.
     */
    getAvailableStock(listingId: string): Promise<number>;
    /**
     * Atomically reserve stock inside a Prisma interactive transaction.
     * Performs conditional row-level UPDATE with `(stockQuantity - reservedQuantity) >= qty`
     * so concurrent requests cannot race past stock limits.
     */
    reserveStock(tx: Prisma.TransactionClient, listingId: string, quantity: number, productName?: string): Promise<void>;
    /**
     * Commit reservation upon successful payment / order confirmation:
     * Atomically decrements stockQuantity and reservedQuantity, marking OUT_OF_STOCK if depleted.
     */
    commitReservation(tx: Prisma.TransactionClient, listingId: string, quantity: number): Promise<void>;
    /**
     * Release reserved stock upon cancellation, rejection, or expired unpaid order.
     */
    releaseReservation(tx: Prisma.TransactionClient, listingId: string, quantity: number): Promise<void>;
    /**
     * Release reservations held by unpaid inter-city/local orders whose reservation window expired.
     */
    releaseExpiredReservations(): Promise<number>;
};
//# sourceMappingURL=inventory.service.d.ts.map