import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { CSRF_HEADER } from '@wandermatch/shared';
import { dbReady } from './config/db';
import { env, isProd, isTest } from './config/env';
import { logger } from './config/logger';
import { buildOpenApi } from './docs/openapi';
import { csrfProtection } from './middleware/csrf';
import { errorHandler, notFoundHandler } from './middleware/error';
import { apiLimiter } from './middleware/rateLimit';
import { sanitizeInput } from './middleware/validate';
import authRoutes from './routes/auth.routes';
import { devRoutes, testRoutes } from './routes/dev.routes';
import { chatRoutes, matchRoutes, matchingRoutes } from './routes/matching.routes';
import { adminRoutes, notificationRoutes, reportRoutes } from './routes/misc.routes';
import { expenseRoutes, itineraryRoutes } from './routes/planning.routes';
import { destinationRoutes, tripMemberRoutes, tripRoutes } from './routes/trip.routes';
import { profileRoutes, userRoutes } from './routes/user.routes';
import { UPLOAD_ROOT } from './services/user.service';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  // Flat query strings only: no nested objects can be smuggled into filters.
  app.set('query parser', 'simple');

  if (!isTest) {
    app.use(
      pinoHttp({
        logger,
        autoLogging: { ignore: (req) => req.url === '/api/health' },
        serializers: {
          req: (req) => ({ method: req.method, url: req.url, id: req.id }),
          res: (res) => ({ statusCode: res.statusCode }),
        },
      }),
    );
  }

  // Interactive API docs need inline scripts, so they get a relaxed CSP of their own.
  const openApi = buildOpenApi();
  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApi);
  });
  app.use(
    '/api/docs',
    helmet({ contentSecurityPolicy: false }),
    swaggerUi.serve,
    swaggerUi.setup(openApi, { customSiteTitle: 'WanderMatch API' }),
  );

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          // Tight by default; the only third parties are the font host and the two image hosts the app uses.
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://images.unsplash.com', 'https://res.cloudinary.com'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
    }),
  );
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', CSRF_HEADER],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    const healthy = dbReady();
    res.status(healthy ? 200 : 503).json({
      success: healthy,
      data: {
        status: healthy ? 'ok' : 'degraded',
        database: healthy ? 'connected' : 'disconnected',
        uptime: Math.round(process.uptime()),
      },
      message: healthy ? 'Healthy' : 'Database unavailable',
    });
  });

  // Locally stored avatars (development fallback when Cloudinary is not configured).
  app.use(
    '/uploads',
    express.static(path.join(UPLOAD_ROOT), {
      maxAge: '7d',
      index: false,
      dotfiles: 'deny',
      setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
    }),
  );

  const api = express.Router();
  api.use(apiLimiter, sanitizeInput);
  if (!isProd) api.use('/dev', devRoutes);
  if (env.E2E_MODE && !isProd) api.use('/test', testRoutes);
  api.use(csrfProtection);
  api.use('/auth', authRoutes);
  api.use('/users', userRoutes);
  api.use('/profiles', profileRoutes);
  api.use('/trips', tripRoutes);
  api.use('/trip-members', tripMemberRoutes);
  api.use('/destinations', destinationRoutes);
  api.use('/matching', matchingRoutes);
  api.use('/matches', matchRoutes);
  api.use('/chat', chatRoutes);
  api.use('/itinerary', itineraryRoutes);
  api.use('/expenses', expenseRoutes);
  api.use('/notifications', notificationRoutes);
  api.use('/reports', reportRoutes);
  api.use('/admin', adminRoutes);
  app.use('/api', api);

  // Unknown /api paths are JSON 404s and must never fall through to the web app.
  app.use('/api', notFoundHandler);

  /*
   * Single-service deployment: when a production build of the client exists
   * next to the server, serve it from this same origin. Cookies are then
   * first-party and Socket.IO needs no cross-site configuration.
   */
  const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (isProd && fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(
      express.static(clientDist, {
        index: false,
        setHeaders: (res, file) => {
          // Hashed assets never change; the HTML shell must always be fresh.
          res.setHeader(
            'Cache-Control',
            file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
          );
        },
      }),
    );
    // SPA fallback: every other GET is a client-side route.
    app.get(/^(?!\/(api|uploads|socket\.io)(\/|$)).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
