import { Router } from 'express';
import * as guestController from '../controllers/guestController.js';
import { requireGuestAuth } from '../middleware/authGuest.js';
import { requireAllowedOriginForCookies } from '../middleware/csrfOriginGuard.js';

export const createGuestRouter = () => {
  const router = Router();

  router.get('/session', requireGuestAuth, guestController.getSession);
  router.post(
    '/logout',
    requireAllowedOriginForCookies,
    requireGuestAuth,
    guestController.logoutGuest
  );

  return router;
};
