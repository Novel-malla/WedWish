import { Errors } from '../utils/errors.js';
import {
  assertNonEmptyString,
  assertValidEmail,
  assertValidPassword,
  normalizePhoneIN
} from '../utils/validators.js';

const formatSession = (session) => {
  if (!session) return null;
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: session.expires_at
  };
};

export const registerCouple = async ({ supabaseAuth, supabaseAdmin }, payload) => {
  const fullName = assertNonEmptyString(payload?.fullName, 'fullName', { min: 2, max: 120 });
  const email = assertValidEmail(payload?.email);
  const password = assertValidPassword(payload?.password);
  const phone = normalizePhoneIN(payload?.phone);

  const { data, error } = await supabaseAuth.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        phone
      }
    }
  });

  if (error) {
    const msg = (error.message || '').toLowerCase();
    if (msg.includes('already registered') || msg.includes('already exists') || error.status === 422) {
      throw Errors.conflict('An account with this email already exists.');
    }
    if (error.status === 400) {
      throw Errors.validation(error.message);
    }
    throw Errors.internal('Unable to complete registration right now.');
  }

  if (!data?.user) {
    throw Errors.internal('Registration did not return a user record.');
  }

  // When email confirmation is enabled in Supabase Auth, duplicate signups return an
  // obfuscated user object with an empty identities array instead of an error.
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw Errors.conflict(
      'An account with this email already exists. Please sign in or confirm your email.'
    );
  }

  // Upsert profile into public.users so it is guaranteed available immediately
  const { data: userRow, error: upsertError } = await supabaseAdmin
    .from('users')
    .upsert(
      {
        id: data.user.id,
        email,
        full_name: fullName,
        phone
      },
      { onConflict: 'id' }
    )
    .select('id, email, full_name, phone, created_at')
    .single();

  if (upsertError) {
    console.error('Couple profile upsert failed:', {
      code: upsertError.code,
      message: upsertError.message,
      details: upsertError.details,
      hint: upsertError.hint
    });
    throw Errors.internal('Account created, but failed to save couple profile.');
  }

  return {
    user: userRow,
    session: formatSession(data.session),
    requiresEmailConfirmation: !data.session
  };
};

export const loginCouple = async ({ supabaseAuth, supabaseAdmin }, payload) => {
  const email = assertValidEmail(payload?.email);
  if (typeof payload?.password !== 'string' || payload.password.length === 0) {
    throw Errors.validation('password is required.', { field: 'password' });
  }

  const { data, error } = await supabaseAuth.auth.signInWithPassword({
    email,
    password: payload.password
  });

  if (error || !data?.user || !data?.session) {
    const msg = (error?.message || '').toLowerCase();
    if (msg.includes('email not confirmed')) {
      throw Errors.forbidden('Please confirm your email address before signing in.');
    }
    throw Errors.unauthorized('Invalid email or password.');
  }

  const { data: profile, error: profileError } = await supabaseAdmin
    .from('users')
    .select('id, email, full_name, phone, created_at')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profileError) {
    console.error('Couple profile lookup failed:', {
      code: profileError.code,
      message: profileError.message,
      details: profileError.details,
      hint: profileError.hint
    });
    throw Errors.internal('Failed to load couple profile.');
  }

  let userRecord = profile;
  if (!userRecord) {
    const fallbackName =
      data.user.user_metadata?.full_name || email.split('@')[0];
    const { data: created, error: createError } = await supabaseAdmin
      .from('users')
      .upsert(
        {
          id: data.user.id,
          email,
          full_name: fallbackName,
          phone: data.user.user_metadata?.phone || null
        },
        { onConflict: 'id' }
      )
      .select('id, email, full_name, phone, created_at')
      .single();

    if (createError) {
      console.error('Couple profile backfill failed:', {
        code: createError.code,
        message: createError.message,
        details: createError.details,
        hint: createError.hint
      });
      throw Errors.internal('Failed to synchronize couple profile.');
    }
    userRecord = created;
  }

  return {
    user: userRecord,
    session: formatSession(data.session)
  };
};

export const refreshCoupleSession = async ({ supabaseAuth }, payload) => {
  const refreshToken = payload?.refreshToken;
  if (typeof refreshToken !== 'string' || refreshToken.trim().length === 0) {
    throw Errors.validation('refreshToken is required.', { field: 'refreshToken' });
  }

  const { data, error } = await supabaseAuth.auth.refreshSession({
    refresh_token: refreshToken.trim()
  });

  if (error || !data?.session) {
    throw Errors.unauthorized('Refresh token is invalid or expired.');
  }

  return {
    session: formatSession(data.session)
  };
};

export const logoutCouple = async ({ supabaseAdmin }, accessToken) => {
  if (supabaseAdmin.auth?.admin?.signOut) {
    await supabaseAdmin.auth.admin.signOut(accessToken, 'local');
  }
  return { message: 'Logged out successfully.' };
};

export const getCoupleMe = async ({ supabaseAdmin }, user) => {
  const { count, error } = await supabaseAdmin
    .from('wedding_members')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('role', 'OWNER')
    .eq('status', 'ACTIVE');

  if (error) {
    throw Errors.internal('Failed to load wedding memberships.');
  }

  return {
    user,
    weddingsCount: count || 0
  };
};
