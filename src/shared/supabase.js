import { createClient } from '@supabase/supabase-js';

/* global __VITE_SUPABASE_URL__, __VITE_SUPABASE_ANON_KEY__ */

function resolveEnvConfig() {
  const winEnv = typeof window !== 'undefined' && window.__GORADKA_ENV__ ? window.__GORADKA_ENV__ : {};
  const url =
    (typeof __VITE_SUPABASE_URL__ !== 'undefined' && __VITE_SUPABASE_URL__) ||
    winEnv.VITE_SUPABASE_URL ||
    '';
  const anonKey =
    (typeof __VITE_SUPABASE_ANON_KEY__ !== 'undefined' && __VITE_SUPABASE_ANON_KEY__) ||
    winEnv.VITE_SUPABASE_ANON_KEY ||
    '';
  return {
    url: String(url).trim(),
    anonKey: String(anonKey).trim(),
  };
}

let cachedClient = null;

export function isSupabaseConfigured() {
  const { url, anonKey } = resolveEnvConfig();
  return Boolean(
    url &&
      anonKey &&
      url.startsWith('https://') &&
      !url.includes('your-project-ref') &&
      !anonKey.includes('your-supabase-anon')
  );
}

export function getSupabaseConfigError() {
  const { url, anonKey } = resolveEnvConfig();
  if (!url || url.includes('your-project-ref')) {
    return 'VITE_SUPABASE_URL is not configured.';
  }
  if (!anonKey || anonKey.includes('your-supabase-anon')) {
    return 'VITE_SUPABASE_ANON_KEY is not configured.';
  }
  return null;
}

export function getSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;
  const { url, anonKey } = resolveEnvConfig();
  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedClient;
}
