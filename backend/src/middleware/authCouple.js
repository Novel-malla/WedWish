import { Errors } from '../utils/errors.js';
import { optionalGuestAuth } from './authGuest.js';

/**
 * Verifies a Supabase Auth access token from the Authorization header.
 * Populates req.user and req.accessToken on success.
 */
export const requireCoupleAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      await new Promise((resolve, reject) => {
        optionalGuestAuth(req, res, (err) => (err ? reject(err) : resolve()));
      });
      if (req.guestSession) {
        throw Errors.forbidden('Guests cannot access couple endpoints.');
      }
      throw Errors.unauthorized('Missing Bearer access token.');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw Errors.unauthorized('Empty Bearer access token.');
    }

    const { supabaseAdmin } = req.app.locals.supabase;
    const { data, error } = await supabaseAdmin.auth.getUser(token);

    if (error || !data?.user) {
      throw Errors.unauthorized('Invalid or expired session token.');
    }

    const authUser = data.user;
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('users')
      .select('id, email, full_name, phone, created_at')
      .eq('id', authUser.id)
      .maybeSingle();

    if (profileError) {
      throw Errors.internal('Failed to verify couple profile.');
    }

    // Ensure profile exists if user was created before trigger or via external Supabase call
    if (!profile) {
      const fallbackName =
        authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || 'Partner';
      const { data: createdProfile, error: upsertError } = await supabaseAdmin
        .from('users')
        .upsert(
          {
            id: authUser.id,
            email: authUser.email.toLowerCase(),
            full_name: fallbackName,
            phone: authUser.user_metadata?.phone || null
          },
          { onConflict: 'id' }
        )
        .select('id, email, full_name, phone, created_at')
        .single();

      if (upsertError) {
        throw Errors.internal('Failed to initialize couple profile.');
      }

      req.user = createdProfile;
    } else {
      req.user = profile;
    }

    req.accessToken = token;
    next();
  } catch (err) {
    next(err);
  }
};
