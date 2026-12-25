import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { resolveEnv, type AppBindings } from './env.ts';

let cachedUrl = '';
let cachedKey = '';
let cachedClient: SupabaseClient | null = null;

export function getSupabaseAdmin(bindings: AppBindings): SupabaseClient {
  const env = resolveEnv(bindings);
  if (!env.isSupabaseConfigured) {
    throw new Error('Supabase server environment variables are not configured.');
  }
  if (!cachedClient || cachedUrl !== env.supabaseUrl || cachedKey !== env.supabaseServiceRoleKey) {
    cachedUrl = env.supabaseUrl;
    cachedKey = env.supabaseServiceRoleKey;
    cachedClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedClient;
}

export function getConfigStatus(bindings: AppBindings) {
  const env = resolveEnv(bindings);
  return {
    supabaseConfigured: env.isSupabaseConfigured,
    razorpayConfigured: env.isRazorpayConfigured,
    webhookConfigured: env.isWebhookSecretConfigured,
    emailConfigured: env.isEmailConfigured,
    keys: {
      SUPABASE_URL: Boolean(env.rawSupabaseUrl.startsWith('http')),
      SUPABASE_ANON_KEY: Boolean(env.rawSupabaseAnonKey.length > 20),
      SUPABASE_SERVICE_ROLE_KEY: Boolean(env.supabaseServiceRoleKey.length > 20),
      VITE_SUPABASE_URL: Boolean(env.rawViteSupabaseUrl.startsWith('http')),
      VITE_SUPABASE_ANON_KEY: Boolean(env.rawViteSupabaseAnonKey.length > 20),
      RAZORPAY_KEY_ID: Boolean(env.razorpayKeyId.length > 5),
      RAZORPAY_KEY_SECRET: Boolean(env.razorpayKeySecret.length > 5),
      RAZORPAY_WEBHOOK_SECRET: Boolean(env.razorpayWebhookSecret.length > 5),
    },
  };
}
