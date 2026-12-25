import type { Plan, Role, WorkspaceUser } from '../../src/shared/types.ts';

export interface AppBindings {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  ADMIN_EMAIL?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  ASSETS?: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  };
}

export interface AuthUserContext {
  id: string;
  email: string;
  userMetadata: Record<string, unknown>;
}

export interface WorkspaceContext {
  user: WorkspaceUser;
  businessId: string;
  role: Role;
  plan: Plan;
  isAdmin: boolean;
}

export type HonoAppEnv = {
  Bindings: AppBindings;
  Variables: {
    authUser: AuthUserContext;
    workspace: WorkspaceContext;
  };
};

export interface ResolvedEnv {
  rawSupabaseUrl: string;
  rawSupabaseAnonKey: string;
  rawViteSupabaseUrl: string;
  rawViteSupabaseAnonKey: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  razorpayKeyId: string;
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
  adminEmail: string;
  resendApiKey: string;
  emailFrom: string;
  isSupabaseConfigured: boolean;
  isRazorpayConfigured: boolean;
  isWebhookSecretConfigured: boolean;
  isEmailConfigured: boolean;
}

export function resolveEnv(bindings: AppBindings | undefined): ResolvedEnv {
  const b = bindings || {};
  const rawSupabaseUrl = (b.SUPABASE_URL || '').trim();
  const rawSupabaseAnonKey = (b.SUPABASE_ANON_KEY || '').trim();
  const rawViteSupabaseUrl = (b.VITE_SUPABASE_URL || '').trim();
  const rawViteSupabaseAnonKey = (b.VITE_SUPABASE_ANON_KEY || '').trim();

  const supabaseUrl = rawSupabaseUrl || rawViteSupabaseUrl;
  const supabaseAnonKey = rawSupabaseAnonKey || rawViteSupabaseAnonKey;
  const supabaseServiceRoleKey = (b.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  const razorpayKeyId = (b.RAZORPAY_KEY_ID || '').trim();
  const razorpayKeySecret = (b.RAZORPAY_KEY_SECRET || '').trim();
  const razorpayWebhookSecret = (b.RAZORPAY_WEBHOOK_SECRET || '').trim();

  const adminEmail = (b.ADMIN_EMAIL || '').trim().toLowerCase();
  const resendApiKey = (b.RESEND_API_KEY || '').trim();
  const emailFrom = (b.EMAIL_FROM || '').trim();

  return {
    rawSupabaseUrl,
    rawSupabaseAnonKey,
    rawViteSupabaseUrl,
    rawViteSupabaseAnonKey,
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceRoleKey,
    razorpayKeyId,
    razorpayKeySecret,
    razorpayWebhookSecret,
    adminEmail,
    resendApiKey,
    emailFrom,
    isSupabaseConfigured: Boolean(
      supabaseUrl.startsWith('http') &&
        supabaseServiceRoleKey.length > 20 &&
        supabaseAnonKey.length > 20
    ),
    isRazorpayConfigured: Boolean(razorpayKeyId.length > 5 && razorpayKeySecret.length > 5),
    isWebhookSecretConfigured: Boolean(razorpayWebhookSecret.length > 5),
    isEmailConfigured: Boolean(resendApiKey.length > 5 && emailFrom.includes('@')),
  };
}
