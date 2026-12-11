import {
  approveSuggestion,
  createSuggestion,
  listWeddingSuggestions,
  rejectSuggestion
} from '../services/suggestionService.js';

export const create = async (req, res, next) => {
  try {
    const result = await createSuggestion(
      req.app.locals.supabase,
      req.params.weddingId,
      req.weddingMember,
      req.body
    );
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
};

export const listForWedding = async (req, res, next) => {
  try {
    const result = await listWeddingSuggestions(
      req.app.locals.supabase,
      req.params.weddingId,
      {
        actorRole: req.actorRole,
        weddingMember: req.weddingMember
      },
      req.query
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const approve = async (req, res, next) => {
  try {
    const result = await approveSuggestion(
      req.app.locals.supabase,
      req.suggestion,
      req.user,
      req.body
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const reject = async (req, res, next) => {
  try {
    const result = await rejectSuggestion(
      req.app.locals.supabase,
      req.suggestion,
      req.user,
      req.body
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};
