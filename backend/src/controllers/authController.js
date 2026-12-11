import {
  getCoupleMe,
  loginCouple,
  logoutCouple,
  refreshCoupleSession,
  registerCouple
} from '../services/authService.js';

export const register = async (req, res, next) => {
  try {
    const result = await registerCouple(req.app.locals.supabase, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
};

export const login = async (req, res, next) => {
  try {
    const result = await loginCouple(req.app.locals.supabase, req.body);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const refresh = async (req, res, next) => {
  try {
    const result = await refreshCoupleSession(req.app.locals.supabase, req.body);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const logout = async (req, res, next) => {
  try {
    const result = await logoutCouple(req.app.locals.supabase, req.accessToken);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const me = async (req, res, next) => {
  try {
    const result = await getCoupleMe(req.app.locals.supabase, req.user);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};
