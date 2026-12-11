import { Router } from 'express';
import * as giftController from '../controllers/giftController.js';
import * as reservationController from '../controllers/reservationController.js';
import { requireAllowedOriginForCookies } from '../middleware/csrfOriginGuard.js';
import {
  requireGiftAccess,
  requireGiftGuest,
  requireGiftOwner
} from '../middleware/weddingAccess.js';

export const createGiftRouter = () => {
  const router = Router();

  router.get('/:giftId', requireGiftAccess(['OWNER', 'GUEST']), giftController.getOne);
  router.put('/:giftId', requireGiftOwner, giftController.update);
  router.delete('/:giftId', requireGiftOwner, giftController.remove);

  router.post(
    '/:giftId/reserve',
    requireAllowedOriginForCookies,
    requireGiftGuest,
    reservationController.reserve
  );
  router.patch('/:giftId/receive', requireGiftOwner, reservationController.receiveGift);

  return router;
};
