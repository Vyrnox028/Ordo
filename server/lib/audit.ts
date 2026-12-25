import type { AppBindings } from './env.ts';
import { getSupabaseAdmin } from './supabaseAdmin.ts';

export async function logAudit(
  bindings: AppBindings,
  params: {
    businessId: string;
    actorId: string | null;
    actorName: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    const supabase = getSupabaseAdmin(bindings);
    await supabase.from('audit_logs').insert({
      business_id: params.businessId,
      actor_id: params.actorId,
      actor_name: params.actorName,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      metadata: params.metadata ?? {},
    });
  } catch (err) {
    console.error('[audit] failed to record audit event', err);
  }
}
