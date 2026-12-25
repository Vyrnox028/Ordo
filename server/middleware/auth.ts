import type { NextFunction, Request, Response } from 'express';
import { ADMIN_EMAIL, getSupabaseAdmin, isSupabaseConfigured } from '../lib/supabaseAdmin.ts';
import type { Plan, PlanFeatures, Role, RolePermissions, WorkspaceUser } from '../../src/shared/types.ts';

export interface AuthedRequest extends Request {
  authUser?: {
    id: string;
    email: string;
    userMetadata: Record<string, unknown>;
  };
  workspace?: {
    user: WorkspaceUser;
    businessId: string;
    role: Role;
    plan: Plan;
    isAdmin: boolean;
  };
}

export async function requireAuthUser(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isSupabaseConfigured) {
    res.status(503).json({
      error: 'External Supabase environment variables are not configured yet.',
      code: 'SUPABASE_NOT_CONFIGURED',
    });
    return;
  }

  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token missing.' });
    return;
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }
    req.authUser = {
      id: data.user.id,
      email: (data.user.email || '').toLowerCase(),
      userMetadata: (data.user.user_metadata || {}) as Record<string, unknown>,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Failed to verify authentication token.' });
  }
}

export async function requireWorkspace(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: profile, error: profileErr } = await supabase
      .from('users')
      .select('id, business_id, role_id, full_name, email, phone, status, is_platform_admin, created_at')
      .eq('id', req.authUser.id)
      .maybeSingle();

    if (profileErr) {
      res.status(500).json({ error: 'Failed to load workspace profile.' });
      return;
    }

    if (!profile) {
      res.status(403).json({
        error: 'Complete workspace setup before accessing this resource.',
        code: 'NEEDS_ONBOARDING',
      });
      return;
    }

    if (profile.status !== 'active') {
      res.status(403).json({ error: 'Your workspace account is currently disabled.' });
      return;
    }

    const [{ data: role }, { data: business }] = await Promise.all([
      supabase.from('roles').select('*').eq('id', profile.role_id).single(),
      supabase.from('businesses').select('id, plan_id').eq('id', profile.business_id).single(),
    ]);

    if (!role || !business) {
      res.status(403).json({ error: 'Workspace configuration is incomplete.' });
      return;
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
      (ADMIN_EMAIL.length > 0 && req.authUser.email === ADMIN_EMAIL);

    req.workspace = {
      user: profile as WorkspaceUser,
      businessId: profile.business_id,
      role: role as Role,
      plan,
      isAdmin,
    };

    next();
  } catch {
    res.status(500).json({ error: 'Unable to verify workspace membership.' });
  }
}

export function requirePermission(permission: keyof RolePermissions) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const perms = req.workspace?.role?.permissions;
    if (!perms || perms[permission] !== true) {
      res.status(403).json({
        error: 'You do not have permission to perform this action.',
        code: 'FORBIDDEN_PERMISSION',
      });
      return;
    }
    next();
  };
}

export function requirePlanFeature(feature: keyof PlanFeatures, requiredPlanName: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const features = req.workspace?.plan?.features;
    if (!features || features[feature] !== true) {
      res.status(403).json({
        error: `This feature requires the ${requiredPlanName} plan or higher.`,
        code: 'PLAN_UPGRADE_REQUIRED',
      });
      return;
    }
    next();
  };
}
