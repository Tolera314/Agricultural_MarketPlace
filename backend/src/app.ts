import fs from 'node:fs';
import path from 'node:path';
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

      // Allow exact matching host configured in FRONTEND_URL or explicit CORS_ALLOWED_ORIGINS (never wildcard subdomains)
      const explicitHosts = new Set<string>();
      if (configuredFrontend && configuredFrontend.startsWith('https://')) {
        try {
          explicitHosts.add(new URL(configuredFrontend).hostname);
        } catch {
          // ignore parsing error
        }
      }
      for (const rawOrigin of [process.env.FRONTEND_URLS, process.env.CORS_ALLOWED_ORIGINS].filter(Boolean).join(',').split(',')) {
        const cleaned = rawOrigin.trim();
        if (!cleaned) continue;
        try {
          explicitHosts.add(new URL(cleaned).hostname);
        } catch {
          // ignore invalid URL
        }
      }
      if (explicitHosts.size > 0) {
        try {
          const incomingHost = new URL(normalizedOrigin).hostname;
          if (explicitHosts.has(incomingHost)) {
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

  const backendWsOrigin = backendOrigin ? backendOrigin.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:') : '';
  const connectSources = [
    "'self'",
    frontendOrigin,
    backendOrigin,
    backendWsOrigin,
    devOrigins,
    'https://api.chapa.co',
    'https://checkout.chapa.co',
    'https://accounts.google.com',
    'https://res.cloudinary.com',
  ]
    .filter(Boolean)
    .join(' ');
  const imgSources = ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com', 'https://*.googleusercontent.com'].join(' ');

  res.setHeader(
    'Content-Security-Policy',
    `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; connect-src ${connectSources}; img-src ${imgSources};`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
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

// Public platform support/dispatch hotline config (avoids hardcoded phone strings in web/mobile clients)
app.get('/api/public/support-config', async (_req: Request, res: Response) => {
  try {
    const settings = await getPlatformSettings();
    return res.json({
      success: true,
      data: {
        supportContact: settings.platform.supportContact,
        supportEmail: settings.platform.supportEmail,
        dispatchHotlineShort: process.env.DISPATCH_HOTLINE_SHORT || '8899',
      },
    });
  } catch {
    return res.json({
      success: true,
      data: {
        supportContact: '+251 911 22 33 44',
        supportEmail: 'support@agrimarket.et',
        dispatchHotlineShort: process.env.DISPATCH_HOTLINE_SHORT || '8899',
      },
    });
  }
});

// OpenAPI 3.0.3 Contract Specification Discovery
app.get('/api/docs/openapi.yaml', (_req: Request, res: Response) => {
  const candidates = [
    path.resolve(process.cwd(), '../docs/contracts/openapi.yaml'),
    path.resolve(process.cwd(), 'docs/contracts/openapi.yaml'),
  ];
  const specPath = candidates.find((p) => fs.existsSync(p));
  if (!specPath) {
    return res.status(404).json({
      success: false,
      error: { message: 'OpenAPI specification file not found.' },
    });
  }
  res.setHeader('Content-Type', 'application/yaml; charset=utf-8');
  return res.sendFile(specPath);
});

app.get('/api/docs', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      title: 'AgriMarket Ethiopia API',
      openapiVersion: '3.0.3',
      specUrl: '/api/docs/openapi.yaml',
      socketEventsDoc: 'docs/contracts/socket-events.ts',
    },
  });
});

// SuperAdmin Maintenance Mode Enforcement (blocks operational endpoints except auth/admin/superadmin/webhooks)
app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const p = req.path || '';
    if (
      p.startsWith('/auth') ||
      p.startsWith('/admin') ||
      p.startsWith('/superadmin') ||
      p.startsWith('/public/') ||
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
