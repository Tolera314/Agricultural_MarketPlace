import http from 'node:http';
import { getBackendUrl } from './config/env.js';
import app from './app.js';
import prisma from './config/prisma.js';
import { initSocketServer, shutdownSocketServer } from './socket.js';
import { inventoryService } from './services/logistics/inventory.service.js';
import { logger } from './utils/logger.js';
process.on('uncaughtException', (err) => {
    logger.error('process_uncaught_exception', { message: err?.message, stack: err?.stack });
});
process.on('unhandledRejection', (reason) => {
    logger.error('process_unhandled_rejection', {
        message: reason?.message || String(reason),
    });
});
const PORT = process.env.PORT || 5000;
const RESERVATION_CLEANUP_INTERVAL_MS = Math.max(15000, Number(process.env.RESERVATION_CLEANUP_INTERVAL_MS) || 60000);
async function startServer() {
    let dbConnected = false;
    try {
        await prisma.$connect();
        dbConnected = true;
        logger.info('db_connected');
    }
    catch (error) {
        logger.warn('db_initial_connect_failed', { message: error?.message || String(error) });
    }
    const httpServer = http.createServer(app);
    await initSocketServer(httpServer);
    const server = httpServer.listen(PORT, () => {
        const hostUrl = getBackendUrl(PORT);
        logger.info('server_started', { port: PORT, url: hostUrl });
    });
    // Periodically release expired unpaid inventory reservations without overlapping runs
    let reservationJobRunning = false;
    const reservationTimer = setInterval(async () => {
        if (!dbConnected || reservationJobRunning)
            return;
        reservationJobRunning = true;
        try {
            const released = await inventoryService.releaseExpiredReservations();
            if (released > 0) {
                logger.info('reservations_released', { count: released });
            }
        }
        catch (err) {
            logger.warn('reservation_cleanup_warning', { message: err?.message || String(err) });
        }
        finally {
            reservationJobRunning = false;
        }
    }, RESERVATION_CLEANUP_INTERVAL_MS);
    reservationTimer.unref();
    let shuttingDown = false;
    const gracefulShutdown = async (signal) => {
        if (shuttingDown)
            return;
        shuttingDown = true;
        logger.info('graceful_shutdown_started', { signal });
        clearInterval(reservationTimer);
        const forceTimer = setTimeout(() => {
            logger.error('graceful_shutdown_timeout_forced_exit');
            process.exit(1);
        }, 10000);
        forceTimer.unref();
        await shutdownSocketServer().catch(() => { });
        server.close(() => {
            prisma
                .$disconnect()
                .catch(() => { })
                .finally(() => {
                clearTimeout(forceTimer);
                logger.info('graceful_shutdown_complete');
                process.exit(0);
            });
        });
    };
    process.once('SIGTERM', () => void gracefulShutdown('SIGTERM'));
    process.once('SIGINT', () => void gracefulShutdown('SIGINT'));
    server.on('error', (err) => {
        logger.error('server_listen_error', { message: err?.message });
    });
}
startServer();
//# sourceMappingURL=index.js.map