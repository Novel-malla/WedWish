import { env } from '../config/env.js';
import { hashToken } from '../utils/crypto.js';
import { Errors } from '../utils/errors.js';

const lookupGuestSession = async (req) => {
  const rawToken = req.cookies?.[env.guestCookieName];
  if (!rawToken || typeof rawToken !== 'string') {
    return null;
  }

  const tokenHash = hashToken(rawToken);
  const { supabaseAdmin } = req.app.locals.supabase;

  const { data: session, error } = await supabaseAdmin
    .from('guest_sessions')
    .select('id, display_name, phone, email, expires_at, revoked_at, last_seen_at, created_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error) {
    throw Errors.internal('Failed to verify guest session.');
  }

  if (!session || session.revoked_at) {
    return null;
  }

  if (new Date(session.expires_at).getTime() <= Date.now()) {
    return null;
  }

  // Update last_seen_at asynchronously (best-effort)
  supabaseAdmin
    .from('guest_sessions')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', session.id)
    .then(() => {})
    .catch(() => {});

  return session;
};

export const optionalGuestAuth = async (req, _res, next) => {
  try {
    req.guestSession = await lookupGuestSession(req);
    next();
  } catch (err) {
    next(err);
  }
};

export const requireGuestAuth = async (req, _res, next) => {
  try {
    const session = await lookupGuestSession(req);
    if (!session) {
      throw Errors.unauthorized('Valid guest session is required.');
    }
    req.guestSession = session;
    next();
  } catch (err) {
    next(err);
  }
};
