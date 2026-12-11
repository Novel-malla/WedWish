import { Errors } from '../utils/errors.js';
import { isValidUuid } from '../utils/validators.js';
import { requireCoupleAuth } from './authCouple.js';
import { optionalGuestAuth } from './authGuest.js';

/**
 * Shared authorization resolver for any wedding-scoped resource.
 */
export const authorizeWeddingActor = async (
  req,
  res,
  weddingId,
  allowedRoles = ['OWNER', 'GUEST']
) => {
  const allowOwner = allowedRoles.includes('OWNER');
  const allowGuest = allowedRoles.includes('GUEST');

  if (!isValidUuid(weddingId)) {
    throw Errors.validation('Invalid weddingId parameter.');
  }

  const { supabaseAdmin } = req.app.locals.supabase;
  const authHeader = req.headers.authorization || '';

  // 1. Couple JWT Path
  if (authHeader.startsWith('Bearer ')) {
    if (!allowOwner) {
      throw Errors.forbidden('This action is only available to wedding guests.');
    }

    await new Promise((resolve, reject) => {
      requireCoupleAuth(req, res, (err) => (err ? reject(err) : resolve()));
    });

    const { data: ownerMember, error } = await supabaseAdmin
      .from('wedding_members')
      .select('id, wedding_id, role, user_id, status, joined_at')
      .eq('wedding_id', weddingId)
      .eq('user_id', req.user.id)
      .eq('role', 'OWNER')
      .eq('status', 'ACTIVE')
      .maybeSingle();

    if (error) {
      throw Errors.internal('Failed to verify wedding ownership.');
    }
    if (!ownerMember) {
      throw Errors.forbidden('You do not own this wedding registry.');
    }

    req.weddingMember = ownerMember;
    req.actorRole = 'OWNER';
    return;
  }

  // 2. Guest Cookie Path
  await new Promise((resolve, reject) => {
    optionalGuestAuth(req, res, (err) => (err ? reject(err) : resolve()));
  });

  if (!allowGuest) {
    if (req.guestSession) {
      throw Errors.forbidden('Guests cannot access couple management endpoints.');
    }
    throw Errors.unauthorized('Couple authentication is required.');
  }

  if (!req.guestSession) {
    throw Errors.unauthorized('Authentication or active guest session is required.');
  }

  const { data: guestMember, error: guestError } = await supabaseAdmin
    .from('wedding_members')
    .select(
      'id, wedding_id, role, guest_session_id, guest_name, guest_phone, guest_email, status, joined_at'
    )
    .eq('wedding_id', weddingId)
    .eq('guest_session_id', req.guestSession.id)
    .eq('role', 'GUEST')
    .eq('status', 'ACTIVE')
    .maybeSingle();

  if (guestError) {
    throw Errors.internal('Failed to verify guest wedding membership.');
  }

  if (!guestMember) {
    throw Errors.forbidden('You have not joined this wedding registry.');
  }

  req.weddingMember = guestMember;
  req.actorRole = 'GUEST';
};

export const requireWeddingAccess = (allowedRoles = ['OWNER', 'GUEST']) => {
  return async (req, res, next) => {
    try {
      await authorizeWeddingActor(req, res, req.params.weddingId, allowedRoles);
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireGiftAccess = (allowedRoles = ['OWNER', 'GUEST']) => {
  return async (req, res, next) => {
    try {
      const { giftId } = req.params;
      if (!isValidUuid(giftId)) {
        throw Errors.validation('Invalid giftId parameter.');
      }

      const { supabaseAdmin } = req.app.locals.supabase;
      const { data: gift, error } = await supabaseAdmin
        .from('gifts')
        .select('*')
        .eq('id', giftId)
        .maybeSingle();

      if (error) {
        throw Errors.internal('Failed to load gift.');
      }
      if (!gift) {
        throw Errors.notFound('Gift not found.');
      }

      await authorizeWeddingActor(req, res, gift.wedding_id, allowedRoles);
      req.gift = gift;
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireWeddingOwner = requireWeddingAccess(['OWNER']);
export const requireWeddingGuest = requireWeddingAccess(['GUEST']);
export const requireGiftOwner = requireGiftAccess(['OWNER']);
export const requireGiftGuest = requireGiftAccess(['GUEST']);

export const requireReservationAccess = (allowedRoles = ['OWNER', 'GUEST']) => {
  return async (req, res, next) => {
    try {
      const { reservationId } = req.params;
      if (!isValidUuid(reservationId)) {
        throw Errors.validation('Invalid reservationId parameter.');
      }

      const { supabaseAdmin } = req.app.locals.supabase;
      const { data: reservation, error } = await supabaseAdmin
        .from('gift_reservations')
        .select('*')
        .eq('id', reservationId)
        .maybeSingle();

      if (error) {
        throw Errors.internal('Failed to load reservation.');
      }
      if (!reservation) {
        throw Errors.notFound('Reservation not found.');
      }

      await authorizeWeddingActor(req, res, reservation.wedding_id, allowedRoles);
      req.reservation = reservation;
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireReservationOwner = requireReservationAccess(['OWNER']);
export const requireReservationGuest = requireReservationAccess(['GUEST']);

export const requireSuggestionAccess = (allowedRoles = ['OWNER']) => {
  return async (req, res, next) => {
    try {
      const { suggestionId } = req.params;
      if (!isValidUuid(suggestionId)) {
        throw Errors.validation('Invalid suggestionId parameter.');
      }

      const { supabaseAdmin } = req.app.locals.supabase;
      const { data: suggestion, error } = await supabaseAdmin
        .from('gift_suggestions')
        .select('*')
        .eq('id', suggestionId)
        .maybeSingle();

      if (error) {
        throw Errors.internal('Failed to load suggestion.');
      }
      if (!suggestion) {
        throw Errors.notFound('Gift suggestion not found.');
      }

      await authorizeWeddingActor(req, res, suggestion.wedding_id, allowedRoles);
      req.suggestion = suggestion;
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireSuggestionOwner = requireSuggestionAccess(['OWNER']);

/**
 * Authenticates either a Couple (JWT) or a Guest (HttpOnly Cookie) and attaches
 * req.actorRole ('OWNER' | 'GUEST') and req.actorMembers (all ACTIVE wedding_members).
 */
export const requireActorAuth = async (req, res, next) => {
  try {
    const { supabaseAdmin } = req.app.locals.supabase;
    const authHeader = req.headers.authorization || '';

    if (authHeader.startsWith('Bearer ')) {
      await new Promise((resolve, reject) => {
        requireCoupleAuth(req, res, (err) => (err ? reject(err) : resolve()));
      });

      const { data: members, error } = await supabaseAdmin
        .from('wedding_members')
        .select('id, wedding_id, role, user_id, status')
        .eq('user_id', req.user.id)
        .eq('role', 'OWNER')
        .eq('status', 'ACTIVE');

      if (error) {
        throw Errors.internal('Failed to load couple memberships.');
      }

      req.actorRole = 'OWNER';
      req.actorMembers = members || [];
      return next();
    }

    await new Promise((resolve, reject) => {
      optionalGuestAuth(req, res, (err) => (err ? reject(err) : resolve()));
    });

    if (!req.guestSession) {
      throw Errors.unauthorized('Authentication or active guest session is required.');
    }

    const { data: members, error: guestError } = await supabaseAdmin
      .from('wedding_members')
      .select('id, wedding_id, role, guest_session_id, status')
      .eq('guest_session_id', req.guestSession.id)
      .eq('role', 'GUEST')
      .eq('status', 'ACTIVE');

    if (guestError) {
      throw Errors.internal('Failed to load guest memberships.');
    }

    req.actorRole = 'GUEST';
    req.actorMembers = members || [];
    return next();
  } catch (err) {
    return next(err);
  }
};
