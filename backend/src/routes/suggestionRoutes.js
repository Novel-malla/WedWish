import { Router } from 'express';
import * as suggestionController from '../controllers/suggestionController.js';
import { requireSuggestionOwner } from '../middleware/weddingAccess.js';

export const createSuggestionRouter = () => {
  const router = Router();

  router.post(
    '/:suggestionId/approve',
    requireSuggestionOwner,
    suggestionController.approve
  );

  router.post(
    '/:suggestionId/reject',
    requireSuggestionOwner,
    suggestionController.reject
  );

  return router;
};
