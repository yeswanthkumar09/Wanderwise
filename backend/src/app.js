import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { getEnv } from './config/env.js';
import {
  detectDatabaseTopology,
  getDatabaseStatus,
  getDatabaseTopology,
} from './database/connection.js';
import { openApiSpec } from './docs/openapi.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { getPublicMediaDir } from './services/media.service.js';
import { createAuthRateLimiters } from './middleware/rateLimit.middleware.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createDestinationRouter } from './modules/destinations/destination.routes.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createAiRouter } from './modules/ai/ai.routes.js';
import {
  createCustomerMarketplaceRouter,
  createMarketplaceRouter,
} from './modules/marketplace/marketplace.routes.js';
import { createNotificationRouter } from './modules/notifications/notification.routes.js';
import { createRecommendationRouter } from './modules/recommendations/recommendation.routes.js';
import { createRoutingRouter } from './modules/routing/routing.routes.js';
import { createSellerRouter } from './modules/sellers/seller.routes.js';
import {
  createAdminTravelDataRouter,
  createTravelDataRouter,
} from './modules/travelData/travelData.routes.js';
import { createTripRouter } from './modules/trips/trip.routes.js';
import { createUserRouter } from './modules/users/user.routes.js';
import { AppError } from './utils/AppError.js';
import { asyncHandler } from './utils/asyncHandler.js';
import { logger } from './utils/logger.js';

export function createApp(options = {}) {
  const env = getEnv();
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Attach stable requestId and emit sanitized request completion logs
  app.use((req, res, next) => {
    req.requestId = crypto.randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    const start = Date.now();
    res.on('finish', () => {
      logger.info(
        {
          requestId: req.requestId,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - start,
        },
        'HTTP request completed'
      );
    });
    next();
  });

  app.use(helmet());

  app.use(
    cors({
      origin(origin, callback) {
        // Non-browser clients / same-origin requests without Origin header
        if (!origin) {
          return callback(null, true);
        }
        if (origin === env.frontendUrl) {
          return callback(null, true);
        }
        return callback(
          new AppError(403, 'CORS_ORIGIN_FORBIDDEN', 'Origin is not allowed by CORS policy')
        );
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    })
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());

  // Serve only PUBLIC uploaded media assets (private docs & receipts are never placed here)
  app.use(
    '/media/public',
    express.static(getPublicMediaDir(), {
      maxAge: '7d',
      index: false,
      setHeaders: (res) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    })
  );

  const rateLimiters = createAuthRateLimiters(options.rateLimiters);
  app.use('/api/v1', rateLimiters.generalLimiter);

  // Health Monitoring (Liveness & Readiness)
  app.get('/api/v1/health/live', (_req, res) => {
    res.status(200).json({
      success: true,
      message: 'Service is alive.',
      data: {
        status: 'alive',
        environment: env.nodeEnv,
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.get(
    '/api/v1/health',
    asyncHandler(async (_req, res) => {
      const db = getDatabaseStatus();
      const topology = db.connected ? await detectDatabaseTopology() : getDatabaseTopology();
      const transactionsRequired = env.mongo.requireTransactions;
      const transactionReady = db.connected && topology.supportsTransactions;
      const ready = db.connected && (!transactionsRequired || transactionReady);

      res.status(ready ? 200 : 503).json({
        success: ready,
        message: ready ? 'Service is ready.' : 'Service is not ready.',
        data: {
          status: ready ? 'ok' : 'degraded',
          ready,
          environment: env.nodeEnv,
          database: {
            status: db.status,
            connected: db.connected,
            topologyMode: topology.topologyMode,
            replicaSet: topology.replicaSet,
            supportsTransactions: topology.supportsTransactions,
            transactionsRequired,
            transactionReady,
          },
          timestamp: new Date().toISOString(),
        },
      });
    })
  );

  // OpenAPI / Swagger Documentation
  app.get('/api/docs.json', (_req, res) => {
    res.status(200).json(openApiSpec);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Core Modules
  app.use('/api/v1/auth', createAuthRouter(rateLimiters));
  app.use('/api/v1/users', createUserRouter());
  app.use('/api/v1/destinations', createDestinationRouter());
  app.use('/api/v1/travel-data', createTravelDataRouter());
  app.use('/api/v1/seller', createSellerRouter());
  app.use('/api/v1/marketplace', createMarketplaceRouter());
  app.use('/api/v1/customer', createCustomerMarketplaceRouter());
  app.use('/api/v1/trips', createTripRouter());
  app.use('/api/v1/recommendations', createRecommendationRouter());
  app.use('/api/v1/routing', createRoutingRouter());
  app.use('/api/v1/ai', createAiRouter());
  app.use('/api/v1/notifications', createNotificationRouter());
  app.use('/api/v1/admin/travel-data', createAdminTravelDataRouter());
  app.use('/api/v1/admin', createAdminRouter());

  // Optional hook used only by focused RBAC integration tests
  if (typeof options.registerTestRoutes === 'function') {
    options.registerTestRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
