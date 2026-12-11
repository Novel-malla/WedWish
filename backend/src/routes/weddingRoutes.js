import { Router } from 'express';
import * as guestController from '../controllers/guestController.js';
import * as weddingController from '../controllers/weddingController.js';
import * as giftController from '../controllers/giftController.js';
import * as reservationController from '../controllers/reservationController.js';
import * as suggestionController from '../controllers/suggestionController.js';
import * as notificationController from '../controllers/notificationController.js';
import { requireCoupleAuth } from '../middleware/authCouple.js';
import { requireAllowedOriginForCookies } from '../middleware/csrfOriginGuard.js';
import {
  requireWeddingAccess,
  requireWeddingGuest,
  requireWeddingOwner
} from '../middleware/weddingAccess.js';

export const createWeddingRouter = () => {
  const router = Router();

  // Couple-only collection endpoints
  router.post('/', requireCoupleAuth, weddingController.create);
  router.get('/', requireCoupleAuth, weddingController.listMine);

  // Couple dashboard stats & recent activities
  router.get(
    '/:weddingId/dashboard',
    requireWeddingOwner,
    notificationController.weddingDashboard
  );

  // Scoped wedding read (Owner OR Joined Guest)
  router.get(
    '/:weddingId',
    requireWeddingAccess(['OWNER', 'GUEST']),
    guestController.getWeddingOverview
  );

  // Couple-only wedding management endpoints
  router.put('/:weddingId', requireWeddingOwner, weddingController.update);
  router.delete('/:weddingId', requireWeddingOwner, weddingController.remove);

  router.post(
    '/:weddingId/invitations',
    requireWeddingOwner,
    weddingController.manageInvitations
  );
  router.post(
    '/:weddingId/partner-invitations',
    requireWeddingOwner,
    weddingController.createPartnerInvite
  );

  router.get('/:weddingId/guests', requireWeddingOwner, weddingController.getGuests);
  router.delete(
    '/:weddingId/guests/:guestId',
    requireWeddingOwner,
    weddingController.deleteGuest
  );

  // Gift Registry routes
  router.post('/:weddingId/gifts', requireWeddingOwner, giftController.create);
  router.get(
    '/:weddingId/gifts',
    requireWeddingAccess(['OWNER', 'GUEST']),
    giftController.listForWedding
  );

  // Reservations list (Owner sees all + guest identities; Guest sees own only)
  router.get(
    '/:weddingId/reservations',
    requireWeddingAccess(['OWNER', 'GUEST']),
    reservationController.listForWedding
  );

  // Gift Suggestions (Guest creates; Owner sees all, Guest sees own only)
  router.post(
    '/:weddingId/suggestions',
    requireAllowedOriginForCookies,
    requireWeddingGuest,
    suggestionController.create
  );
  router.get(
    '/:weddingId/suggestions',
    requireWeddingAccess(['OWNER', 'GUEST']),
    suggestionController.listForWedding
  );

  return router;
};
