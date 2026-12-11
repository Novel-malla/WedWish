import { Router } from 'express';
import * as authController from '../controllers/authController.js';
import { requireCoupleAuth } from '../middleware/authCouple.js';

export const createAuthRouter = ({ authLimiter }) => {
  const router = Router();

  router.post('/register', authLimiter, authController.register);
  router.post('/login', authLimiter, authController.login);
  router.post('/refresh', authLimiter, authController.refresh);
  router.post('/logout', requireCoupleAuth, authController.logout);
  router.get('/me', requireCoupleAuth, authController.me);

  return router;
};
