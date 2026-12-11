import { Router } from 'express';
import * as invitationController from '../controllers/invitationController.js';
import { requireCoupleAuth } from '../middleware/authCouple.js';
import { optionalGuestAuth } from '../middleware/authGuest.js';
import { requireAllowedOriginForCookies } from '../middleware/csrfOriginGuard.js';

export const createInvitationRouter = ({ invitationLimiter }) => {
  const router = Router();

  router.post(
    '/partner/:code/accept',
    invitationLimiter,
    requireCoupleAuth,
    invitationController.acceptPartner
  );

  router.get(
    '/:code',
    invitationLimiter,
    optionalGuestAuth,
    invitationController.previewInvitation
  );

  router.post(
    '/:code/join',
    invitationLimiter,
    requireAllowedOriginForCookies,
    optionalGuestAuth,
    invitationController.joinInvitation
  );

  return router;
};
