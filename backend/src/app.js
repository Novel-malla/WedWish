import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { getSupabaseClients } from './config/supabase.js';
import { createRateLimiters } from './middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createInvitationRouter } from './routes/invitationRoutes.js';
import { createGuestRouter } from './routes/guestRoutes.js';
import { createWeddingRouter } from './routes/weddingRoutes.js';
import { createGiftRouter } from './routes/giftRoutes.js';
import { createReservationRouter } from './routes/reservationRoutes.js';
import { createSuggestionRouter } from './routes/suggestionRoutes.js';
import { createNotificationRouter } from './routes/notificationRoutes.js';

export const createApp = ({ supabase = null, disableRateLimit = false } = {}) => {
  const app = express();

  // Required on Render / reverse-proxy platforms for accurate rate-limit IPs and Secure cookies
  app.set('trust proxy', 1);

  app.locals.supabase = supabase || getSupabaseClients();

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser clients (curl, server-to-server) or explicitly allowlisted origins
        if (!origin || env.frontendUrls.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization']
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const noopLimiter = (_req, _res, next) => next();
  const limiters = disableRateLimit
    ? { apiLimiter: noopLimiter, authLimiter: noopLimiter, invitationLimiter: noopLimiter }
    : createRateLimiters();

  app.use('/api', limiters.apiLimiter);
  app.use('/api', createHealthRouter());
  app.use('/api/auth', createAuthRouter({ authLimiter: limiters.authLimiter }));
  app.use(
    '/api/invitations',
    createInvitationRouter({ invitationLimiter: limiters.invitationLimiter })
  );
  app.use('/api/guest', createGuestRouter());
  app.use('/api/weddings', createWeddingRouter());
  app.use('/api/gifts', createGiftRouter());
  app.use('/api/reservations', createReservationRouter());
  app.use('/api/suggestions', createSuggestionRouter());
  app.use('/api/notifications', createNotificationRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
