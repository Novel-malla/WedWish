import { Router } from 'express';
import * as guestController from '../controllers/guestController.js';
import { optionalGuestAuth, requireGuestAuth } from '../middleware/authGuest.js';
import { requireAllowedOriginForCookies } from '../middleware/csrfOriginGuard.js';

export const createGuestRouter = () => {
  const router = Router();

  router.get(
    '/session',
    (req, res, next) => {
      if (req.query.optional === '1') {
        return optionalGuestAuth(req, res, next);
      }
      return requireGuestAuth(req, res, next);
    },
    guestController.getSession
  );
  router.post(
    '/logout',
    requireAllowedOriginForCookies,
    requireGuestAuth,
    guestController.logoutGuest
  );

  return router;
};
