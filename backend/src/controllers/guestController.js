import { env } from '../config/env.js';
import { getClearGuestCookieOptions } from '../utils/crypto.js';
import {
  getGuestSessionDetails,
  getWeddingOverviewForActor,
  revokeGuestSession
} from '../services/guestService.js';

export const getSession = async (req, res, next) => {
  try {
    if (!req.guestSession) {
      return res.status(200).json({
        authenticated: false,
        guest: null,
        joinedWeddings: []
      });
    }

    const result = await getGuestSessionDetails(
      req.app.locals.supabase,
      req.guestSession
    );
    return res.status(200).json({
      authenticated: true,
      ...result
    });
  } catch (err) {
    return next(err);
  }
};

export const logoutGuest = async (req, res, next) => {
  try {
    const result = await revokeGuestSession(
      req.app.locals.supabase,
      req.guestSession
    );
    res.clearCookie(env.guestCookieName, getClearGuestCookieOptions());
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const getWeddingOverview = async (req, res, next) => {
  try {
    const result = await getWeddingOverviewForActor(
      req.app.locals.supabase,
      req.params.weddingId,
      req.actorRole,
      req.weddingMember
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};
