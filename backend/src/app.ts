import express, { type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import cors from 'cors';
import helmetImport from 'helmet';
import { getBackendUrl, getCleanEnv, getFrontendUrl } from './config/env.js';

import authRouter from './routes/auth.routes.js';
import workerRouter from './routes/worker.routes.js';
import locationRouter from './routes/location.routes.js';
import adminRouter from './routes/admin.routes.js';
import superadminRouter from './routes/superadmin.routes.js';
import buyerRouter from './routes/buyer.routes.js';
import onboardingRouter from './routes/onboarding.routes.js';
import farmerRouter from './routes/farmer.routes.js';
import messageRouter from './routes/message.routes.js';
import paymentRouter from './routes/payment.routes.js';
import logisticsRouter from './routes/logistics.routes.js';
import deliveryRouter from './routes/delivery.routes.js';
import postRouter from './routes/post.routes.js';
import ratingRouter from './routes/rating.routes.js';
import reportRouter from './routes/report.routes.js';
import chatbotRouter from './routes/chatbot.routes.js';
import { handleChapaWebhook } from './controllers/payment.controller.js';

import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { errorHandler } from './middleware/errorHandler.js';
import { apiRateLimiter, paymentRateLimiter } from './middleware/rateLimiter.js';
import { getJwtSecret } from './middleware/requireAuth.js';
import prisma from './config/prisma.js';
import { getPlatformSettings } from './services/governance.service.js';
import { ForbiddenError } from './utils/errors.js';

// helmet 8.x ships dual ESM/CJS typings; ts-node's resolver types the default
// import as the module namespace, so narrow it to the callable middleware form.
const helmet = helmetImport as unknown as (options?: {
  contentSecurityPolicy?: false;
  crossOriginEmbedderPolicy?: false;
}) => RequestHandler;

const app = express();
app.set('trust proxy', 1);

// Baseline security headers. Content-Security-Policy and Cross-Origin-Embedder-
// Policy are disabled here: this service is a JSON API, and the dynamic CSP +
// COOP/CORP headers below are managed explicitly for the Chapa checkout flow.
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

// Security and CORS middleware: Dynamically resolve allowed origins from FRONTEND_URL and environment
const configuredFrontend = getCleanEnv(process.env.FRONTEND_URL).replace(/\/+$/, '');
const extraAllowedOrigins = getCleanEnv(process.env.ALLOWED_ORIGINS)
  .split(',')
  .map((o) => getCleanEnv(o).replace(/\/+$/, ''))
  .filter(Boolean);

const isDevelopment = process.env.NODE_ENV !== 'production';

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser requests (mobile apps, curl, server-to-server)
      if (!origin) return callback(null, true);

      const normalizedOrigin = origin.replace(/\/+$/, '');

      // Allow configured FRONTEND_URL or explicit ALLOWED_ORIGINS
      if (configuredFrontend && normalizedOrigin === configuredFrontend) {
        return callback(null, true);
      }
      if (extraAllowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }

      // Allow localhost/127.0.0.1 in non-production or test environments
      if (isDevelopment || process.env.NODE_ENV === 'test') {
        if (
          normalizedOrigin.startsWith('http://localhost') ||
          normalizedOrigin.startsWith('http://127.0.0.1')
        ) {
          return callback(null, true);
        }
      }

      // Allow exact matching domain / subdomains of configured FRONTEND_URL
      if (configuredFrontend && configuredFrontend.startsWith('https://')) {
        try {
          const configuredHost = new URL(configuredFrontend).hostname;
          const incomingHost = new URL(normalizedOrigin).hostname;
          if (incomingHost === configuredHost || incomingHost.endsWith('.' + configuredHost)) {
            return callback(null, true);
          }
        } catch {
          // ignore parsing error
        }
      }

      return callback(new ForbiddenError('Origin is not allowed by CORS policy.', 'CORS_FORBIDDEN'), false);
    },
    credentials: true,
  })
);

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.vary('Origin');
  next();
});

app.use(cookieParser());

// Configure Content-Security-Policy dynamically based on environment
app.use((req: Request, res: Response, next: NextFunction) => {
  const frontendOrigin = getFrontendUrl();
  const backendOrigin = getBackendUrl();
  const devOrigins = isDevelopment ? 'http://localhost:3000 http://localhost:5000 ws://localhost:3000 ws://localhost:5000' : '';

  const connectSources = ["'self'", frontendOrigin, backendOrigin, devOrigins, 'https:', 'wss:'].filter(Boolean).join(' ');
  const defaultSources = ["'self'", frontendOrigin, backendOrigin, devOrigins, 'https:'].filter(Boolean).join(' ');

  res.setHeader(
    'Content-Security-Policy',
    `default-src ${defaultSources}; connect-src ${connectSources}; img-src 'self' data: blob: https:;`
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
});

// Parse JSON and preserve raw byte buffer for cryptographically secure HMAC webhook signature checks
app.use(
  express.json({
    verify: (req: Request, _res: Response, buf: Buffer) => {
      (req as any).rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true }));

// Root endpoint: Prevents "Cannot GET /" 404
app.get('/', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    name: 'Agriculture Marketplace API',
    version: '1.0.0',
    endpoints: {
      health: '/health',
      auth: '/api/auth',
      worker: '/api/worker',
      location: '/api/location',
      admin: '/api/admin',
      superadmin: '/api/superadmin',
      buyer: '/api/buyer',
      farmer: '/api/farmer',
      payment: '/api/payment',
      deliveries: '/api/deliveries',
      chatbot: '/api/chatbot',
    },
  });
});

// Chrome DevTools well-known probe handler: Prevents 404 & CSP violations
app.get('/.well-known/appspecific/com.chrome.devtools.json', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.status(200).json({});
});

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// SuperAdmin Maintenance Mode Enforcement (blocks operational endpoints except auth/admin/superadmin/webhooks)
app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const p = req.path || '';
    if (
      p.startsWith('/auth') ||
      p.startsWith('/admin') ||
      p.startsWith('/superadmin') ||
      p.startsWith('/payment/chapa/webhook') ||
      p === '/payment/webhook' ||
      p.startsWith('/v1/')
    ) {
      return next();
    }

    const settings = await getPlatformSettings();
    if (!settings.platform.maintenanceMode) {
      return next();
    }

    // Allow authenticated active, non-revoked SUPERADMIN/ADMIN operators during maintenance
    const header = req.headers.authorization;
    const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
    const cookieToken = (req as any).cookies?.accessToken || (req as any).cookies?.token || null;
    const token = bearer || cookieToken;
    if (token) {
      try {
        const decoded = jwt.verify(token, getJwtSecret()) as { sub?: string; role?: string; tokenVersion?: number };
        if (decoded?.sub && (decoded?.role === 'SUPERADMIN' || decoded?.role === 'ADMIN')) {
          const dbUser = await prisma.user.findUnique({
            where: { id: decoded.sub },
            select: { role: true, isActive: true, tokenVersion: true },
          });
          if (
            dbUser &&
            dbUser.isActive &&
            (dbUser.role === 'SUPERADMIN' || dbUser.role === 'ADMIN') &&
            (decoded.tokenVersion ?? 1) === dbUser.tokenVersion
          ) {
            return next();
          }
        }
      } catch {
        // invalid/expired token treated as non-admin
      }
    }

    return res.status(503).json({
      success: false,
      error: {
        code: 'MAINTENANCE_MODE',
        message: `${settings.platform.name} is temporarily paused for scheduled maintenance. Please check back shortly.`,
      },
    });
  } catch {
    return next();
  }
});

// API Routes (with API and payment rate limiters)
app.use('/api/auth', authRouter);
app.use('/api/worker', apiRateLimiter, workerRouter);
app.use('/api/location', apiRateLimiter, locationRouter);
app.use('/api/locations', apiRateLimiter, locationRouter);
app.use('/api/admin', apiRateLimiter, adminRouter);
app.use('/api/superadmin', apiRateLimiter, superadminRouter);
app.use('/api/buyer', apiRateLimiter, buyerRouter);
app.use('/api/farmer', apiRateLimiter, farmerRouter);
app.use('/api/onboarding', apiRateLimiter, onboardingRouter);
app.use('/api/messages', apiRateLimiter, messageRouter);
app.use('/api/payment', paymentRateLimiter, paymentRouter);
app.use('/api/logistics', apiRateLimiter, logisticsRouter);
app.use('/api/deliveries', apiRateLimiter, deliveryRouter);
app.use('/api/posts', apiRateLimiter, postRouter);
app.use('/api/ratings', apiRateLimiter, ratingRouter);
app.use('/api/reports', apiRateLimiter, reportRouter);
app.use('/api/chatbot', chatbotRouter);

// Public Chapa Webhook Direct Aliases (supports both legacy and custom webhook configurations)
app.post('/api/v1/subscriptions/webhook', paymentRateLimiter, handleChapaWebhook);
app.post('/api/v1/payment/chapa/webhook', paymentRateLimiter, handleChapaWebhook);

// Catch-all 404 JSON handler (prevents default HTML 404 with default-src 'none')
app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: {
      message: `Cannot ${req.method} ${req.originalUrl}`,
      status: 404,
    },
  });
});

// Centralized Application-Wide Error Handler
app.use(errorHandler);

export default app;
