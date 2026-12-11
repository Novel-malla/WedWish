import { Router } from 'express';
import * as reservationController from '../controllers/reservationController.js';
import { requireAllowedOriginForCookies } from '../middleware/csrfOriginGuard.js';
import {
  requireReservationGuest,
  requireReservationOwner
} from '../middleware/weddingAccess.js';

export const createReservationRouter = () => {
  const router = Router();

  router.patch(
    '/:reservationId/purchase',
    requireAllowedOriginForCookies,
    requireReservationGuest,
    reservationController.purchase
  );

  router.delete(
    '/:reservationId',
    requireAllowedOriginForCookies,
    requireReservationGuest,
    reservationController.cancel
  );

  router.post(
    '/:reservationId/reset',
    requireReservationOwner,
    reservationController.resetByCouple
  );

  return router;
};
