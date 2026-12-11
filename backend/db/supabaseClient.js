import { createClient } from '@supabase/supabase-js';

let cachedClient = null;
let cachedKey = '';

export function isSupabaseConfigured() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return Boolean(
    url &&
      key &&
      !url.includes('your-project-ref') &&
      !key.includes('your-supabase-service-role-key')
  );
}

export function getSupabaseClient() {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey || !isSupabaseConfigured()) {
    const err = new Error(
      'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your .env file or environment variables.'
    );
    err.statusCode = 503;
    throw err;
  }

  const cacheSignature = `${url}::${serviceRoleKey}`;
  if (!cachedClient || cachedKey !== cacheSignature) {
    cachedClient = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedKey = cacheSignature;
  }

  return cachedClient;
}
