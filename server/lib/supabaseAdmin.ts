import dotenv from 'dotenv';
dotenv.config();

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
export const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || '';
export const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
export const RAZORPAY_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || '';

export const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
export const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
export const EMAIL_FROM = process.env.EMAIL_FROM || '';

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL.startsWith('http') &&
    SUPABASE_SERVICE_ROLE_KEY.length > 20 &&
    SUPABASE_ANON_KEY.length > 20
);

export const isRazorpayConfigured = Boolean(
  RAZORPAY_KEY_ID.length > 5 &&
    RAZORPAY_KEY_SECRET.length > 5
);

export const isWebhookSecretConfigured = Boolean(RAZORPAY_WEBHOOK_SECRET.length > 5);

export const isEmailConfigured = Boolean(
  RESEND_API_KEY.length > 5 && EMAIL_FROM.includes('@')
);

let adminClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase server environment variables are not configured.');
  }
  if (!adminClient) {
    adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return adminClient;
}

export function getConfigStatus() {
  return {
    supabaseConfigured: isSupabaseConfigured,
    razorpayConfigured: isRazorpayConfigured,
    webhookConfigured: isWebhookSecretConfigured,
    emailConfigured: isEmailConfigured,
    keys: {
      SUPABASE_URL: Boolean((process.env.SUPABASE_URL || '').startsWith('http')),
      SUPABASE_ANON_KEY: Boolean((process.env.SUPABASE_ANON_KEY || '').length > 20),
      SUPABASE_SERVICE_ROLE_KEY: Boolean(SUPABASE_SERVICE_ROLE_KEY.length > 20),
      VITE_SUPABASE_URL: Boolean((process.env.VITE_SUPABASE_URL || '').startsWith('http')),
      VITE_SUPABASE_ANON_KEY: Boolean((process.env.VITE_SUPABASE_ANON_KEY || '').length > 20),
      RAZORPAY_KEY_ID: Boolean(RAZORPAY_KEY_ID.length > 5),
      RAZORPAY_KEY_SECRET: Boolean(RAZORPAY_KEY_SECRET.length > 5),
      RAZORPAY_WEBHOOK_SECRET: Boolean(RAZORPAY_WEBHOOK_SECRET.length > 5),
    },
  };
}
