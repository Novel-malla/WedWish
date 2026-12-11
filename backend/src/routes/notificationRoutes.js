import { Router } from 'express';
import * as notificationController from '../controllers/notificationController.js';
import { requireAllowedOriginForCookies } from '../middleware/csrfOriginGuard.js';
import { requireActorAuth } from '../middleware/weddingAccess.js';

export const createNotificationRouter = () => {
  const router = Router();

  router.get('/', requireActorAuth, notificationController.list);
  router.patch(
    '/read-all',
    requireAllowedOriginForCookies,
    requireActorAuth,
    notificationController.markAllRead
  );
  router.patch(
    '/:notificationId/read',
    requireAllowedOriginForCookies,
    requireActorAuth,
    notificationController.markRead
  );

  return router;
};
