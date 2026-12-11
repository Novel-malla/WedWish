import { env } from '../config/env.js';
import { getGuestCookieOptions } from '../utils/crypto.js';
import {
  getInvitationPreview,
  joinWeddingAsGuest
} from '../services/invitationService.js';
import { acceptPartnerInvitation } from '../services/weddingService.js';

export const previewInvitation = async (req, res, next) => {
  try {
    const result = await getInvitationPreview(
      req.app.locals.supabase,
      req.params.code,
      req.guestSession
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const joinInvitation = async (req, res, next) => {
  try {
    const result = await joinWeddingAsGuest(
      req.app.locals.supabase,
      req.params.code,
      req.body,
      req.guestSession
    );

    if (result.rawTokenToSet) {
      res.cookie(env.guestCookieName, result.rawTokenToSet, getGuestCookieOptions());
    }

    res.status(result.isNewJoin ? 201 : 200).json({
      wedding: result.wedding,
      member: result.member
    });
  } catch (err) {
    next(err);
  }
};

export const acceptPartner = async (req, res, next) => {
  try {
    const result = await acceptPartnerInvitation(
      req.app.locals.supabase,
      req.params.code,
      req.user
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};
