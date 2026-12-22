import http from 'node:http';
import './config/env.js';
import app from './app.js';
import prisma from './config/prisma.js';
import { initSocketServer, shutdownSocketServer } from './socket.js';
import { inventoryService } from './services/logistics/inventory.service.js';

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

const PORT = process.env.PORT || 5000;
const RESERVATION_CLEANUP_INTERVAL_MS = Math.max(
  15000,
  Number(process.env.RESERVATION_CLEANUP_INTERVAL_MS) || 60000
);

async function startServer() {
  let dbConnected = false;
  try {
    // Check DB connection
    await prisma.$connect();
    dbConnected = true;
    console.log('✅ Database connected successfully');
  } catch (error: any) {
    console.warn('⚠️ Remote PostgreSQL connection failed (falling back to resilient store):', error.message || error);
  }

  const httpServer = http.createServer(app);
  await initSocketServer(httpServer);
  const server = httpServer.listen(PORT, () => {
    const hostUrl = process.env.BACKEND_URL || `http://localhost:${PORT}`;
    console.log(`🚀 Server running on port ${PORT} (${hostUrl})`);
  });

  // Periodically release expired unpaid inventory reservations without overlapping runs
  let reservationJobRunning = false;
  const reservationTimer = setInterval(async () => {
    if (!dbConnected || reservationJobRunning) return;
    reservationJobRunning = true;
    try {
      const released = await inventoryService.releaseExpiredReservations();
      if (released > 0) {
        console.log(`🧹 Released ${released} expired inventory reservation(s).`);
      }
    } catch (err: any) {
      console.warn('⚠️ Expired reservation cleanup warning:', err?.message || err);
    } finally {
      reservationJobRunning = false;
    }
  }, RESERVATION_CLEANUP_INTERVAL_MS);
  reservationTimer.unref();

  const gracefulShutdown = async () => {
    clearInterval(reservationTimer);
    await shutdownSocketServer().catch(() => {});
    server.close(() => {
      prisma.$disconnect().finally(() => process.exit(0));
    });
  };
  process.once('SIGTERM', gracefulShutdown);
  process.once('SIGINT', gracefulShutdown);

  server.on('error', (err) => {
    console.error('Server listen error:', err);
  });
}

startServer();
