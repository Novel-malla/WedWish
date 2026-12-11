import { createClient } from '@supabase/supabase-js';
import { env } from './env.js';

let cachedClients = null;

/**
 * Creates Supabase clients for auth delegation (anon) and privileged server ops (service_role).
 * Never expose supabaseAdmin or SUPABASE_SERVICE_ROLE_KEY to the frontend.
 */
export const createSupabaseClients = () => {
  const clientOptions = {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false
    }
  };

  const supabaseAuth = createClient(env.supabaseUrl, env.supabaseAnonKey, clientOptions);
  const supabaseAdmin = createClient(
    env.supabaseUrl,
    env.supabaseServiceRoleKey,
    clientOptions
  );

  return { supabaseAuth, supabaseAdmin };
};

export const getSupabaseClients = () => {
  if (!cachedClients) {
    cachedClients = createSupabaseClients();
  }
  return cachedClients;
};
