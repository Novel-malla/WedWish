import {
  cancelReservation,
  listWeddingReservations,
  markGiftReceived,
  markReservationPurchased,
  reserveGift,
  resetReservationByCouple
} from '../services/reservationService.js';

export const reserve = async (req, res, next) => {
  try {
    const result = await reserveGift(
      req.app.locals.supabase,
      req.gift,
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
    const result = await listWeddingReservations(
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

export const purchase = async (req, res, next) => {
  try {
    const result = await markReservationPurchased(
      req.app.locals.supabase,
      req.reservation,
      req.weddingMember
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const cancel = async (req, res, next) => {
  try {
    const result = await cancelReservation(
      req.app.locals.supabase,
      req.reservation,
      req.weddingMember
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const resetByCouple = async (req, res, next) => {
  try {
    const result = await resetReservationByCouple(
      req.app.locals.supabase,
      req.reservation,
      req.user
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const receiveGift = async (req, res, next) => {
  try {
    const result = await markGiftReceived(
      req.app.locals.supabase,
      req.gift,
      req.user
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};
