import {
  createPartnerInvitation,
  createWedding,
  deleteWedding,
  listOwnedWeddings,
  listWeddingGuests,
  manageGuestInvitation,
  removeWeddingGuest,
  updateWedding
} from '../services/weddingService.js';

export const create = async (req, res, next) => {
  try {
    const result = await createWedding(req.app.locals.supabase, req.user, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
};

export const listMine = async (req, res, next) => {
  try {
    const result = await listOwnedWeddings(req.app.locals.supabase, req.user);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const update = async (req, res, next) => {
  try {
    const result = await updateWedding(
      req.app.locals.supabase,
      req.params.weddingId,
      req.body
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const remove = async (req, res, next) => {
  try {
    const result = await deleteWedding(req.app.locals.supabase, req.params.weddingId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const manageInvitations = async (req, res, next) => {
  try {
    const result = await manageGuestInvitation(
      req.app.locals.supabase,
      req.params.weddingId,
      req.user,
      req.body
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const createPartnerInvite = async (req, res, next) => {
  try {
    const result = await createPartnerInvitation(
      req.app.locals.supabase,
      req.params.weddingId,
      req.user,
      req.body
    );
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
};

export const getGuests = async (req, res, next) => {
  try {
    const result = await listWeddingGuests(
      req.app.locals.supabase,
      req.params.weddingId
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const deleteGuest = async (req, res, next) => {
  try {
    const result = await removeWeddingGuest(
      req.app.locals.supabase,
      req.params.weddingId,
      req.params.guestId
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};
