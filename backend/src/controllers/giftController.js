import {
  createGift,
  deleteGift,
  getGiftDetail,
  listWeddingGifts,
  updateGift
} from '../services/giftService.js';

export const create = async (req, res, next) => {
  try {
    const result = await createGift(
      req.app.locals.supabase,
      req.params.weddingId,
      req.body
    );
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
};

export const listForWedding = async (req, res, next) => {
  try {
    const result = await listWeddingGifts(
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

export const getOne = async (req, res, next) => {
  try {
    const result = await getGiftDetail(req.app.locals.supabase, req.gift, {
      actorRole: req.actorRole,
      weddingMember: req.weddingMember
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const update = async (req, res, next) => {
  try {
    const result = await updateGift(req.app.locals.supabase, req.gift, req.body);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const remove = async (req, res, next) => {
  try {
    const result = await deleteGift(req.app.locals.supabase, req.gift);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};
