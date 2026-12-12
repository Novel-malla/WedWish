import dotenv from 'dotenv';

dotenv.config();

const parseOrigins = (raw) => {
  if (!raw) return ['http://localhost:5173'];
  return raw
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .map((item) => {
      try {
        return new URL(item).origin;
      } catch {
        return item;
      }
    });
};

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  frontendUrls: parseOrigins(process.env.FRONTEND_URL),
  supabaseUrl: (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, ''),
  supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  guestCookieName: process.env.GUEST_SESSION_COOKIE_NAME || 'ww_guest_session',
  guestSessionDays: Number(process.env.GUEST_SESSION_DAYS || 90)
};

export const validateEnv = () => {
  const required = [
    ['SUPABASE_URL', env.supabaseUrl],
    ['SUPABASE_ANON_KEY', env.supabaseAnonKey],
    ['SUPABASE_SERVICE_ROLE_KEY', env.supabaseServiceRoleKey]
  ];

  const missing = required
    .filter(([, value]) => !value || value.includes('your-'))
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `Missing or placeholder environment variables: ${missing.join(', ')}. Check backend/.env.`
    );
  }
};
