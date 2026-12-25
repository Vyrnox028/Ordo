import type { MiddlewareHandler } from 'hono';
import type { Plan, PlanFeatures, Role, RolePermissions, WorkspaceUser } from '../../src/shared/types.ts';
import { resolveEnv, type HonoAppEnv } from '../lib/env.ts';
import { getSupabaseAdmin } from '../lib/supabaseAdmin.ts';

export const requireAuthUser: MiddlewareHandler<HonoAppEnv> = async (c, next) => {
  const env = resolveEnv(c.env);
  if (!env.isSupabaseConfigured) {
    return c.json(
      {
        error: 'External Supabase environment variables are not configured yet.',
        code: 'SUPABASE_NOT_CONFIGURED',
      },
      503
    );
  }

  const header = c.req.header('authorization') || '';
  if (!header.startsWith('Bearer ')) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return c.json({ error: 'Authentication token missing.' }, 401);
  }

  try {
    const supabase = getSupabaseAdmin(c.env);
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      return c.json({ error: 'Invalid or expired session token.' }, 401);
    }
    c.set('authUser', {
      id: data.user.id,
      email: (data.user.email || '').toLowerCase(),
      userMetadata: (data.user.user_metadata || {}) as Record<string, unknown>,
    });
    await next();
  } catch {
    return c.json({ error: 'Failed to verify authentication token.' }, 401);
  }
};

export const requireWorkspace: MiddlewareHandler<HonoAppEnv> = async (c, next) => {
  const authUser = c.get('authUser');
  if (!authUser) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  try {
    const env = resolveEnv(c.env);
    const supabase = getSupabaseAdmin(c.env);
    const { data: profile, error: profileErr } = await supabase
      .from('users')
      .select(
        'id, business_id, role_id, full_name, email, phone, status, is_platform_admin, created_at'
      )
      .eq('id', authUser.id)
      .maybeSingle();

    if (profileErr) {
      return c.json({ error: 'Failed to load workspace profile.' }, 500);
    }

    if (!profile) {
      return c.json(
        {
          error: 'Complete workspace setup before accessing this resource.',
          code: 'NEEDS_ONBOARDING',
        },
        403
      );
    }

    if (profile.status !== 'active') {
      return c.json({ error: 'Your workspace account is currently disabled.' }, 403);
    }

    const [{ data: role }, { data: business }] = await Promise.all([
      supabase.from('roles').select('*').eq('id', profile.role_id).single(),
      supabase.from('businesses').select('id, plan_id').eq('id', profile.business_id).single(),
    ]);

    if (!role || !business) {
      return c.json({ error: 'Workspace configuration is incomplete.' }, 403);
    }

    let plan: Plan | null = null;
    if (business.plan_id) {
      const { data: planRow } = await supabase
        .from('plans')
        .select('*')
        .eq('id', business.plan_id)
        .maybeSingle();
      plan = planRow as Plan | null;
    }
    if (!plan) {
      const { data: freePlan } = await supabase
        .from('plans')
        .select('*')
        .eq('slug', 'free')
        .single();
      plan = freePlan as Plan;
    }

    const isAdmin =
      Boolean(profile.is_platform_admin) ||
      (env.adminEmail.length > 0 && authUser.email === env.adminEmail);

    c.set('workspace', {
      user: profile as WorkspaceUser,
      businessId: profile.business_id,
      role: role as Role,
      plan,
      isAdmin,
    });

    await next();
  } catch {
    return c.json({ error: 'Unable to verify workspace membership.' }, 500);
  }
};

export function requirePermission(permission: keyof RolePermissions): MiddlewareHandler<HonoAppEnv> {
  return async (c, next) => {
    const perms = c.get('workspace')?.role?.permissions;
    if (!perms || perms[permission] !== true) {
      return c.json(
        {
          error: 'You do not have permission to perform this action.',
          code: 'FORBIDDEN_PERMISSION',
        },
        403
      );
    }
    await next();
  };
}

export function requirePlanFeature(
  feature: keyof PlanFeatures,
  requiredPlanName: string
): MiddlewareHandler<HonoAppEnv> {
  return async (c, next) => {
    const features = c.get('workspace')?.plan?.features;
    if (!features || features[feature] !== true) {
      return c.json(
        {
          error: `This feature requires the ${requiredPlanName} plan or higher.`,
          code: 'PLAN_UPGRADE_REQUIRED',
        },
        403
      );
    }
    await next();
  };
}
