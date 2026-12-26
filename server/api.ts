import { Hono } from 'hono';
import * as XLSX from 'xlsx';

import { resolveEnv, type HonoAppEnv } from './lib/env.ts';
import { getConfigStatus, getSupabaseAdmin } from './lib/supabaseAdmin.ts';
import {
  randomTokenBase64Url,
  razorpayCancelSubscription,
  razorpayCreateOrder,
  razorpayCreateSubscription,
  sha256Hex,
  verifyRazorpayWebhookSignature,
} from './lib/razorpay.ts';
import { sendEmailNotification } from './lib/email.ts';
import { logAudit } from './lib/audit.ts';
import {
  businessUpdateSchema,
  computeServerInvoiceTotals,
  contactCreateSchema,
  contactUpdateSchema,
  csvSafeCell,
  formatInvoiceNumber,
  interactionCreateSchema,
  inviteCreateSchema,
  invoiceCreateSchema,
  memberUpdateSchema,
  onboardSchema,
  planAdminUpdateSchema,
  resolveInvoiceStatusFromWebhook,
  roleCreateSchema,
  taskCreateSchema,
  taskUpdateSchema,
  xlsxSafeCell,
} from './lib/validation.ts';
import {
  requireAuthUser,
  requirePermission,
  requirePlanFeature,
  requireWorkspace,
} from './middleware/auth.ts';

const STORAGE_BUCKET = 'ordo-documents';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const MAX_WEBHOOK_BYTES = 2 * 1024 * 1024;
const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);
const ALLOWED_LOGO_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const SCHEMA_SETUP_INSTRUCTIONS = [
  'Ordo Supabase Database Setup Instructions',
  '========================================',
  '',
  '1. Open your Supabase project dashboard.',
  '2. Go to SQL Editor -> New query.',
  '3. Copy the full contents of supabase/schema.sql from this repository and run it once.',
  '   This creates all 12 tables, tenant Row-Level Security (RLS) policies, the 3 plan definitions,',
  '   the 3 system roles (Owner, Manager, Staff), and the private "ordo-documents" storage bucket',
  '   with zero sample or demo business records.',
  '4. Go to Authentication -> Providers and enable Email and Google.',
  '5. Go to Authentication -> URL Configuration and add your app URL (origin) to Site URL and Redirect URLs.',
  '6. In Cloudflare Workers Dashboard -> Settings -> Variables and Secrets, configure:',
  '   - SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (runtime)',
  '   - VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY (build variables AND runtime if needed)',
  '   - Optional: ADMIN_EMAIL, RESEND_API_KEY, EMAIL_FROM',
  '   - Later for payments: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET',
  '7. Return here and click "Verify connection & schema".',
].join('\n');

function sanitizeNullable(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function dbErrorMessage(fallback: string, err: unknown): string {
  console.error('[api]', fallback, err);
  return fallback;
}

type AdminClient = ReturnType<typeof getSupabaseAdmin>;

async function ensureUserInBusiness(
  supabase: AdminClient,
  userId: string,
  businessId: string
): Promise<boolean> {
  const { data } = await supabase
    .from('users')
    .select('id')
    .eq('id', userId)
    .eq('business_id', businessId)
    .maybeSingle();
  return Boolean(data);
}

async function ensureContactInBusiness(
  supabase: AdminClient,
  contactId: string,
  businessId: string
): Promise<boolean> {
  const { data } = await supabase
    .from('contacts')
    .select('id')
    .eq('id', contactId)
    .eq('business_id', businessId)
    .maybeSingle();
  return Boolean(data);
}

async function signLogoUrl(
  supabase: AdminClient,
  logoPath: string | null | undefined,
  expiresInSeconds = 3600
): Promise<string | null> {
  if (!logoPath) return null;
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(logoPath, expiresInSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

function normalizeBusiness(
  business: Record<string, unknown> | null,
  logoUrl: string | null
) {
  if (!business) return null;
  return {
    ...business,
    logo_url: logoUrl,
    invoice_prefix: typeof business.invoice_prefix === 'string' ? business.invoice_prefix : 'INV',
    invoice_include_year:
      typeof business.invoice_include_year === 'boolean' ? business.invoice_include_year : true,
    invoice_next_number:
      typeof business.invoice_next_number === 'number' && business.invoice_next_number >= 1
        ? business.invoice_next_number
        : 1,
  };
}

async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export const apiApp = new Hono<HonoAppEnv>();

apiApp.onError((err, c) => {
  console.error('[api] unhandled error', err);
  return c.json({ error: 'Internal server error.' }, 500);
});

apiApp.notFound((c) => {
  return c.json({ error: 'API route not found.' }, 404);
});

// ------------------------------------------------------------------
// 1. Razorpay Webhook (raw bytes verified via Web Crypto HMAC-SHA256)
// ------------------------------------------------------------------
apiApp.post('/api/webhooks/razorpay', async (c) => {
  const env = resolveEnv(c.env);
  if (!env.isSupabaseConfigured) {
    return c.json({ error: 'Database not configured.' }, 503);
  }

  const rawBuffer = await c.req.arrayBuffer();
  if (rawBuffer.byteLength > MAX_WEBHOOK_BYTES) {
    return c.json({ error: 'Webhook payload too large.' }, 413);
  }

  const rawBytes = new Uint8Array(rawBuffer);
  const signature = c.req.header('x-razorpay-signature');

  const isValid = await verifyRazorpayWebhookSignature(
    rawBytes,
    signature,
    env.razorpayWebhookSecret
  );
  if (!isValid) {
    return c.json({ error: 'Invalid webhook signature.' }, 400);
  }

  let eventPayload: Record<string, unknown>;
  try {
    eventPayload = JSON.parse(new TextDecoder().decode(rawBytes));
  } catch {
    return c.json({ error: 'Malformed webhook payload.' }, 400);
  }

  const eventType = String(eventPayload.event || '');
  const headerEventId = c.req.header('x-razorpay-event-id');
  const eventId =
    headerEventId || `${eventType}:${(await sha256Hex(rawBytes)).slice(0, 24)}`;

  const supabase = getSupabaseAdmin(c.env);

  // Idempotency check
  const { data: existingTx } = await supabase
    .from('transactions')
    .select('id')
    .eq('razorpay_event_id', eventId)
    .maybeSingle();

  if (existingTx) {
    return c.json({ received: true, duplicate: true }, 200);
  }

  try {
    const payload = (eventPayload.payload || {}) as Record<string, unknown>;
    const paymentEntity = ((payload.payment as Record<string, unknown> | undefined)?.entity ||
      null) as Record<string, unknown> | null;
    const orderEntity = ((payload.order as Record<string, unknown> | undefined)?.entity ||
      null) as Record<string, unknown> | null;
    const refundEntity = ((payload.refund as Record<string, unknown> | undefined)?.entity ||
      null) as Record<string, unknown> | null;
    const subscriptionEntity = ((payload.subscription as Record<string, unknown> | undefined)
      ?.entity || null) as Record<string, unknown> | null;

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const orderId = String(paymentEntity?.order_id || orderEntity?.id || '');
      const paymentId = paymentEntity?.id ? String(paymentEntity.id) : null;
      const amountPaise = Number(paymentEntity?.amount || orderEntity?.amount || 0);
      const method = paymentEntity?.method ? String(paymentEntity.method) : 'razorpay';

      if (orderId) {
        const { data: invoice } = await supabase
          .from('invoices')
          .select('id, business_id, invoice_number, total_amount, status')
          .eq('razorpay_order_id', orderId)
          .maybeSingle();

        if (invoice) {
          const nextStatus = resolveInvoiceStatusFromWebhook(invoice.status, eventType);
          if (nextStatus) {
            await supabase
              .from('invoices')
              .update({
                status: nextStatus,
                razorpay_payment_id: paymentId,
                updated_at: new Date().toISOString(),
              })
              .eq('id', invoice.id);
          }

          await supabase.from('transactions').insert({
            business_id: invoice.business_id,
            invoice_id: invoice.id,
            kind: 'invoice',
            amount: amountPaise > 0 ? amountPaise / 100 : Number(invoice.total_amount),
            currency: 'INR',
            status: 'paid',
            method,
            description: nextStatus
              ? `Invoice ${invoice.invoice_number} payment confirmed`
              : `Invoice ${invoice.invoice_number} late payment confirmation received (kept ${invoice.status})`,
            razorpay_order_id: orderId,
            razorpay_payment_id: paymentId,
            razorpay_event_id: eventId,
            recorded_at: new Date().toISOString(),
          });

          await logAudit(c.env, {
            businessId: invoice.business_id,
            actorId: null,
            actorName: 'Razorpay Webhook',
            action: 'invoice.payment_confirmed',
            entityType: 'invoice',
            entityId: invoice.id,
            metadata: {
              invoice_number: invoice.invoice_number,
              payment_id: paymentId,
              previous_status: invoice.status,
              status_updated: Boolean(nextStatus),
            },
          });
        }
      }
    } else if (eventType === 'payment.failed') {
      const orderId = String(paymentEntity?.order_id || '');
      const paymentId = paymentEntity?.id ? String(paymentEntity.id) : null;
      const amountPaise = Number(paymentEntity?.amount || 0);

      if (orderId) {
        const { data: invoice } = await supabase
          .from('invoices')
          .select('id, business_id, invoice_number, total_amount, status')
          .eq('razorpay_order_id', orderId)
          .maybeSingle();

        if (invoice) {
          const nextStatus = resolveInvoiceStatusFromWebhook(invoice.status, eventType);
          if (nextStatus) {
            await supabase
              .from('invoices')
              .update({ status: nextStatus, updated_at: new Date().toISOString() })
              .eq('id', invoice.id);
          }

          await supabase.from('transactions').insert({
            business_id: invoice.business_id,
            invoice_id: invoice.id,
            kind: 'invoice',
            amount: amountPaise > 0 ? amountPaise / 100 : Number(invoice.total_amount),
            currency: 'INR',
            status: 'failed',
            method: paymentEntity?.method ? String(paymentEntity.method) : 'razorpay',
            description: nextStatus
              ? `Invoice ${invoice.invoice_number} payment failed`
              : `Invoice ${invoice.invoice_number} failed attempt recorded (kept ${invoice.status})`,
            razorpay_order_id: orderId,
            razorpay_payment_id: paymentId,
            razorpay_event_id: eventId,
            recorded_at: new Date().toISOString(),
          });

          await logAudit(c.env, {
            businessId: invoice.business_id,
            actorId: null,
            actorName: 'Razorpay Webhook',
            action: 'invoice.payment_failed',
            entityType: 'invoice',
            entityId: invoice.id,
            metadata: {
              invoice_number: invoice.invoice_number,
              payment_id: paymentId,
              previous_status: invoice.status,
              status_updated: Boolean(nextStatus),
            },
          });
        }
      }
    } else if (eventType === 'refund.created' || eventType === 'refund.processed') {
      const paymentId = String(refundEntity?.payment_id || paymentEntity?.id || '');
      const amountPaise = Number(refundEntity?.amount || 0);

      if (paymentId) {
        const { data: invoice } = await supabase
          .from('invoices')
          .select('id, business_id, invoice_number, total_amount, razorpay_order_id')
          .eq('razorpay_payment_id', paymentId)
          .maybeSingle();

        if (invoice) {
          await supabase
            .from('invoices')
            .update({ status: 'refunded', updated_at: new Date().toISOString() })
            .eq('id', invoice.id);

          await supabase.from('transactions').insert({
            business_id: invoice.business_id,
            invoice_id: invoice.id,
            kind: 'invoice',
            amount: amountPaise > 0 ? amountPaise / 100 : Number(invoice.total_amount),
            currency: 'INR',
            status: 'refunded',
            method: 'razorpay_refund',
            description: `Invoice ${invoice.invoice_number} refunded`,
            razorpay_order_id: invoice.razorpay_order_id,
            razorpay_payment_id: paymentId,
            razorpay_event_id: eventId,
            recorded_at: new Date().toISOString(),
          });

          await logAudit(c.env, {
            businessId: invoice.business_id,
            actorId: null,
            actorName: 'Razorpay Webhook',
            action: 'invoice.refunded',
            entityType: 'invoice',
            entityId: invoice.id,
            metadata: { invoice_number: invoice.invoice_number, payment_id: paymentId },
          });
        }
      }
    } else if (
      eventType === 'subscription.activated' ||
      eventType === 'subscription.charged' ||
      eventType === 'subscription.cancelled' ||
      eventType === 'subscription.halted'
    ) {
      const rzpSubId = String(subscriptionEntity?.id || '');
      if (rzpSubId) {
        const { data: sub } = await supabase
          .from('subscriptions')
          .select('id, business_id, plan_id')
          .eq('razorpay_subscription_id', rzpSubId)
          .maybeSingle();

        if (sub) {
          const periodStart = subscriptionEntity?.current_start
            ? new Date(Number(subscriptionEntity.current_start) * 1000).toISOString()
            : null;
          const periodEnd = subscriptionEntity?.current_end
            ? new Date(Number(subscriptionEntity.current_end) * 1000).toISOString()
            : null;

          if (eventType === 'subscription.activated' || eventType === 'subscription.charged') {
            await supabase
              .from('subscriptions')
              .update({
                status: 'active',
                current_period_start: periodStart,
                current_period_end: periodEnd,
                cancel_at_period_end: false,
                updated_at: new Date().toISOString(),
              })
              .eq('id', sub.id);

            await supabase
              .from('businesses')
              .update({ plan_id: sub.plan_id, updated_at: new Date().toISOString() })
              .eq('id', sub.business_id);

            const amountPaise = Number(paymentEntity?.amount || 0);
            if (eventType === 'subscription.charged' && amountPaise > 0) {
              await supabase.from('transactions').insert({
                business_id: sub.business_id,
                subscription_id: sub.id,
                kind: 'subscription',
                amount: amountPaise / 100,
                currency: 'INR',
                status: 'paid',
                method: paymentEntity?.method ? String(paymentEntity.method) : 'razorpay',
                description: 'Ordo subscription renewal confirmed',
                razorpay_payment_id: paymentEntity?.id ? String(paymentEntity.id) : null,
                razorpay_event_id: eventId,
                recorded_at: new Date().toISOString(),
              });
            }

            await logAudit(c.env, {
              businessId: sub.business_id,
              actorId: null,
              actorName: 'Razorpay Webhook',
              action: `subscription.${eventType.split('.')[1]}`,
              entityType: 'subscription',
              entityId: sub.id,
              metadata: { razorpay_subscription_id: rzpSubId },
            });
          } else {
            const nextStatus = eventType === 'subscription.halted' ? 'halted' : 'cancelled';
            await supabase
              .from('subscriptions')
              .update({
                status: nextStatus,
                updated_at: new Date().toISOString(),
              })
              .eq('id', sub.id);

            if (nextStatus === 'cancelled') {
              const { data: freePlan } = await supabase
                .from('plans')
                .select('id')
                .eq('slug', 'free')
                .single();
              if (freePlan) {
                await supabase
                  .from('businesses')
                  .update({ plan_id: freePlan.id, updated_at: new Date().toISOString() })
                  .eq('id', sub.business_id);
              }
            }

            await logAudit(c.env, {
              businessId: sub.business_id,
              actorId: null,
              actorName: 'Razorpay Webhook',
              action: `subscription.${nextStatus}`,
              entityType: 'subscription',
              entityId: sub.id,
              metadata: { razorpay_subscription_id: rzpSubId },
            });
          }
        }
      }
    }

    return c.json({ received: true }, 200);
  } catch (err) {
    console.error('[razorpay webhook] processing failed', err);
    return c.json({ error: 'Failed to process webhook event.' }, 500);
  }
});

// ------------------------------------------------------------------
// 2. Public config status & Supabase setup instructions (no disk I/O)
// ------------------------------------------------------------------
apiApp.get('/api/config-status', (c) => {
  return c.json(getConfigStatus(c.env));
});

apiApp.get('/api/setup/schema-sql', (c) => {
  return c.text(SCHEMA_SETUP_INSTRUCTIONS, 200, {
    'Content-Type': 'text/plain; charset=utf-8',
  });
});

apiApp.get('/api/setup/verify', async (c) => {
  const env = resolveEnv(c.env);
  if (!env.isSupabaseConfigured) {
    return c.json({
      connected: false,
      reason: 'Add the required Supabase environment keys first.',
      missingTables: [],
      plansSeeded: false,
      rolesSeeded: false,
      storageBucketReady: false,
    });
  }

  const expectedTables = [
    'plans',
    'businesses',
    'roles',
    'users',
    'team_invites',
    'subscriptions',
    'contacts',
    'interactions',
    'tasks',
    'invoices',
    'transactions',
    'audit_logs',
  ];

  try {
    const supabase = getSupabaseAdmin(c.env);
    const missingTables: string[] = [];
    let firstTableError: {
      table: string;
      code?: string;
      message?: string;
      status?: number;
    } | null = null;

    for (const table of expectedTables) {
      const { error, status } = await supabase.from(table).select('id').limit(1);
      if (error || status >= 400) {
        missingTables.push(table);
        if (!firstTableError) {
          firstTableError = {
            table,
            code: error?.code,
            message: error?.message,
            status,
          };
        }
      }
    }

    let plansSeeded = false;
    if (!missingTables.includes('plans')) {
      const { data: planRows } = await supabase.from('plans').select('id').limit(10);
      plansSeeded = Array.isArray(planRows) && planRows.length >= 3;
    }

    let rolesSeeded = false;
    if (!missingTables.includes('roles')) {
      const { data: roleRows } = await supabase
        .from('roles')
        .select('id')
        .is('business_id', null)
        .limit(10);
      rolesSeeded = Array.isArray(roleRows) && roleRows.length >= 3;
    }

    let storageBucketReady = false;
    let storageError: string | null = null;
    const { data: buckets, error: bErr } = await supabase.storage.listBuckets();
    if (bErr) {
      storageError = bErr.message;
    } else if (Array.isArray(buckets)) {
      storageBucketReady = buckets.some(
        (b) => b.id === STORAGE_BUCKET || b.name === STORAGE_BUCKET
      );
    }

    let urlHasExtraPath = false;
    try {
      const u = new URL(env.rawSupabaseUrl || env.supabaseUrl);
      urlHasExtraPath = u.pathname !== '/' && u.pathname !== '';
    } catch {
      urlHasExtraPath = false;
    }

    return c.json({
      connected: missingTables.length === 0,
      reason:
        missingTables.length === 0
          ? 'Connected to Supabase.'
          : firstTableError?.message
          ? `Database check failed on "${firstTableError.table}" (${firstTableError.code || firstTableError.status}): ${firstTableError.message}`
          : 'Some database tables are missing. Run the SQL migration in Supabase SQL Editor.',
      missingTables,
      plansSeeded,
      rolesSeeded,
      storageBucketReady,
      diagnostics: {
        urlHasExtraPath,
        urlsMatch: env.rawSupabaseUrl === env.rawViteSupabaseUrl,
        anonKeysMatch: env.rawSupabaseAnonKey === env.rawViteSupabaseAnonKey,
        serviceKeyMatchesAnon: env.supabaseServiceRoleKey === env.rawSupabaseAnonKey,
        storageError,
      },
    });
  } catch {
    return c.json({
      connected: false,
      reason: 'Could not reach Supabase with the provided URL and service role key.',
      missingTables: [],
      plansSeeded: false,
      rolesSeeded: false,
      storageBucketReady: false,
    });
  }
});

apiApp.get('/api/health', (c) => {
  return c.json({ ok: true });
});

// ------------------------------------------------------------------
// 3. Workspace Bootstrap, Onboarding & Business Profile
// ------------------------------------------------------------------
apiApp.get('/api/workspace/bootstrap', requireAuthUser, async (c) => {
  const env = resolveEnv(c.env);
  const supabase = getSupabaseAdmin(c.env);
  const authUser = c.get('authUser');

  try {
    const [{ data: plans }, { data: profile }] = await Promise.all([
      supabase.from('plans').select('*').order('sort_order', { ascending: true }),
      supabase
        .from('users')
        .select(
          'id, business_id, role_id, full_name, email, phone, status, is_platform_admin, created_at'
        )
        .eq('id', authUser.id)
        .maybeSingle(),
    ]);

    if (!profile) {
      return c.json({
        needsOnboarding: true,
        configStatus: getConfigStatus(c.env),
        user: null,
        business: null,
        role: null,
        plan: null,
        subscription: null,
        usage: { usersCount: 0, contactsCount: 0 },
        plans: plans || [],
        isAdmin: env.adminEmail.length > 0 && authUser.email === env.adminEmail,
      });
    }

    const [
      { data: business },
      { data: role },
      { data: subscription },
      usersCountRes,
      contactsCountRes,
    ] = await Promise.all([
      supabase.from('businesses').select('*').eq('id', profile.business_id).single(),
      supabase.from('roles').select('*').eq('id', profile.role_id).single(),
      supabase
        .from('subscriptions')
        .select('*, plan:plans(*)')
        .eq('business_id', profile.business_id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('users')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', profile.business_id)
        .eq('status', 'active'),
      supabase
        .from('contacts')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', profile.business_id),
    ]);

    const activePlan =
      (plans || []).find((p) => p.id === business?.plan_id) ||
      (plans || []).find((p) => p.slug === 'free') ||
      null;

    const isAdmin =
      Boolean(profile.is_platform_admin) ||
      (env.adminEmail.length > 0 && authUser.email === env.adminEmail);

    const logoUrl = await signLogoUrl(supabase, business?.logo_path);

    return c.json({
      needsOnboarding: false,
      configStatus: getConfigStatus(c.env),
      user: profile,
      business: normalizeBusiness(business as Record<string, unknown> | null, logoUrl),
      role,
      plan: activePlan,
      subscription: subscription || null,
      usage: {
        usersCount: usersCountRes.count ?? 0,
        contactsCount: contactsCountRes.count ?? 0,
      },
      plans: plans || [],
      isAdmin,
    });
  } catch (err) {
    return c.json({ error: dbErrorMessage('Failed to load workspace.', err) }, 500);
  }
});

apiApp.post('/api/workspace/onboard', requireAuthUser, async (c) => {
  const body = await readJsonBody(c.req.raw);
  const parsed = onboardSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Please provide valid onboarding details.' }, 400);
  }

  const env = resolveEnv(c.env);
  const supabase = getSupabaseAdmin(c.env);
  const authUser = c.get('authUser');

  try {
    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .eq('id', authUser.id)
      .maybeSingle();

    if (existing) {
      return c.json({ error: 'Your account is already linked to a business workspace.' }, 409);
    }

    // Option A: Joining via invite token
    if (parsed.data.inviteToken) {
      const tokenHash = await sha256Hex(parsed.data.inviteToken);

      const { data: invite } = await supabase
        .from('team_invites')
        .select('*')
        .eq('token_hash', tokenHash)
        .is('accepted_at', null)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();

      if (!invite) {
        return c.json({ error: 'Invitation token is invalid or expired.' }, 400);
      }

      if (invite.email.toLowerCase() !== authUser.email) {
        return c.json(
          { error: 'Sign in with the invited email address to accept this invite.' },
          403
        );
      }

      const { error: userErr } = await supabase.from('users').insert({
        id: authUser.id,
        business_id: invite.business_id,
        role_id: invite.role_id,
        full_name: parsed.data.fullName,
        email: authUser.email,
        phone: sanitizeNullable(parsed.data.phone),
        status: 'active',
        is_platform_admin: env.adminEmail.length > 0 && authUser.email === env.adminEmail,
      });

      if (userErr) {
        return c.json({ error: dbErrorMessage('Failed to join workspace.', userErr) }, 500);
      }

      await supabase
        .from('team_invites')
        .update({ accepted_at: new Date().toISOString() })
        .eq('id', invite.id);

      await logAudit(c.env, {
        businessId: invite.business_id,
        actorId: authUser.id,
        actorName: parsed.data.fullName,
        action: 'team.invite_accepted',
        entityType: 'user',
        entityId: authUser.id,
        metadata: { email: authUser.email },
      });

      return c.json({ joined: true }, 201);
    }

    // Option B: Creating a brand-new EMPTY workspace (zero sample data)
    if (!parsed.data.businessName) {
      return c.json({ error: 'Business name is required.' }, 400);
    }

    const [{ data: freePlan }, { data: ownerRole }] = await Promise.all([
      supabase.from('plans').select('id').eq('slug', 'free').single(),
      supabase.from('roles').select('id').is('business_id', null).eq('name', 'Owner').single(),
    ]);

    if (!freePlan || !ownerRole) {
      return c.json(
        { error: 'Database tables are missing default plans/roles. Run supabase/schema.sql first.' },
        500
      );
    }

    const { data: business, error: bizErr } = await supabase
      .from('businesses')
      .insert({
        name: parsed.data.businessName,
        gstin: sanitizeNullable(parsed.data.gstin),
        address: sanitizeNullable(parsed.data.address),
        phone: sanitizeNullable(parsed.data.phone),
        email: authUser.email,
        currency: 'INR',
        invoice_prefix: (parsed.data.invoice_prefix || 'INV').toUpperCase(),
        invoice_include_year: parsed.data.invoice_include_year ?? true,
        invoice_next_number: parsed.data.invoice_next_number ?? 1,
        plan_id: freePlan.id,
      })
      .select('*')
      .single();

    if (bizErr || !business) {
      return c.json({ error: dbErrorMessage('Failed to create business workspace.', bizErr) }, 500);
    }

    const { error: userErr } = await supabase.from('users').insert({
      id: authUser.id,
      business_id: business.id,
      role_id: ownerRole.id,
      full_name: parsed.data.fullName,
      email: authUser.email,
      phone: sanitizeNullable(parsed.data.phone),
      status: 'active',
      is_platform_admin: env.adminEmail.length > 0 && authUser.email === env.adminEmail,
    });

    if (userErr) {
      await supabase.from('businesses').delete().eq('id', business.id);
      return c.json(
        { error: dbErrorMessage('Failed to initialize workspace owner.', userErr) },
        500
      );
    }

    await supabase.from('subscriptions').insert({
      business_id: business.id,
      plan_id: freePlan.id,
      status: 'active',
      current_period_start: new Date().toISOString(),
    });

    await logAudit(c.env, {
      businessId: business.id,
      actorId: authUser.id,
      actorName: parsed.data.fullName,
      action: 'workspace.created',
      entityType: 'business',
      entityId: business.id,
      metadata: { business_name: business.name, plan: 'free' },
    });

    return c.json({ business }, 201);
  } catch (err) {
    return c.json({ error: dbErrorMessage('Failed to complete onboarding.', err) }, 500);
  }
});

apiApp.patch(
  '/api/workspace/business',
  requireAuthUser,
  requireWorkspace,
  requirePermission('billing_manage'),
  async (c) => {
    const parsed = businessUpdateSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Invalid business details.' }, 400);
    }

    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const updates: Record<string, unknown> = {
      name: parsed.data.name,
      gstin: sanitizeNullable(parsed.data.gstin),
      address: sanitizeNullable(parsed.data.address),
      phone: sanitizeNullable(parsed.data.phone),
      email: sanitizeNullable(parsed.data.email),
      updated_at: new Date().toISOString(),
    };
    if (parsed.data.invoice_prefix !== undefined) {
      updates.invoice_prefix = parsed.data.invoice_prefix.toUpperCase();
    }
    if (parsed.data.invoice_include_year !== undefined) {
      updates.invoice_include_year = parsed.data.invoice_include_year;
    }
    if (parsed.data.invoice_next_number !== undefined) {
      updates.invoice_next_number = parsed.data.invoice_next_number;
    }

    const { data, error } = await supabase
      .from('businesses')
      .update(updates)
      .eq('id', ws.businessId)
      .select('*')
      .single();

    if (error) {
      return c.json({ error: dbErrorMessage('Failed to update business profile.', error) }, 500);
    }

    const logoUrl = await signLogoUrl(supabase, data.logo_path);

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'workspace.updated',
      entityType: 'business',
      entityId: ws.businessId,
      metadata: {
        name: data.name,
        invoice_prefix: data.invoice_prefix,
        invoice_next_number: data.invoice_next_number,
      },
    });

    return c.json({ business: normalizeBusiness(data as Record<string, unknown>, logoUrl) });
  }
);

apiApp.post(
  '/api/workspace/business/logo',
  requireAuthUser,
  requireWorkspace,
  requirePermission('billing_manage'),
  async (c) => {
    let formData: Record<string, string | File>;
    try {
      formData = (await c.req.parseBody()) as Record<string, string | File>;
    } catch {
      return c.json({ error: 'Invalid logo upload request.' }, 400);
    }

    const uploaded = formData.file;
    if (!uploaded || typeof uploaded === 'string') {
      return c.json({ error: 'Choose a PNG, JPEG, or WebP logo file.' }, 400);
    }
    if (uploaded.size > MAX_LOGO_BYTES) {
      return c.json({ error: 'Logo must be 2 MB or smaller.' }, 413);
    }
    if (!ALLOWED_LOGO_MIMES.has(uploaded.type)) {
      return c.json({ error: 'Only PNG, JPEG, and WebP logos are allowed.' }, 400);
    }

    const ext =
      uploaded.type === 'image/png' ? 'png' : uploaded.type === 'image/webp' ? 'webp' : 'jpg';
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: currentBiz } = await supabase
      .from('businesses')
      .select('logo_path')
      .eq('id', ws.businessId)
      .maybeSingle();

    const storagePath = `${ws.businessId}/branding/logo_${Date.now()}.${ext}`;
    const bytes = new Uint8Array(await uploaded.arrayBuffer());

    const { error: uploadErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, bytes, {
        contentType: uploaded.type,
        upsert: true,
      });

    if (uploadErr) {
      return c.json({ error: dbErrorMessage('Failed to upload logo.', uploadErr) }, 500);
    }

    const { data: updated, error: updateErr } = await supabase
      .from('businesses')
      .update({
        logo_path: storagePath,
        updated_at: new Date().toISOString(),
      })
      .eq('id', ws.businessId)
      .select('*')
      .single();

    if (updateErr || !updated) {
      return c.json({ error: dbErrorMessage('Failed to save logo reference.', updateErr) }, 500);
    }

    if (currentBiz?.logo_path && currentBiz.logo_path !== storagePath) {
      await supabase.storage.from(STORAGE_BUCKET).remove([currentBiz.logo_path]).catch(() => {});
    }

    const logoUrl = await signLogoUrl(supabase, storagePath);

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'workspace.logo_updated',
      entityType: 'business',
      entityId: ws.businessId,
      metadata: { mime_type: uploaded.type },
    });

    return c.json({
      business: normalizeBusiness(updated as Record<string, unknown>, logoUrl),
      logo_url: logoUrl,
    });
  }
);

apiApp.get('/api/workspace/business/logo-url', requireAuthUser, requireWorkspace, async (c) => {
  const supabase = getSupabaseAdmin(c.env);
  const ws = c.get('workspace');

  const { data: biz } = await supabase
    .from('businesses')
    .select('logo_path')
    .eq('id', ws.businessId)
    .maybeSingle();

  if (!biz?.logo_path) {
    return c.json({ url: null });
  }

  const url = await signLogoUrl(supabase, biz.logo_path, 300);
  return c.json({ url });
});

// ------------------------------------------------------------------
// 4. Dashboard & Analytics
// ------------------------------------------------------------------
apiApp.get('/api/analytics/summary', requireAuthUser, requireWorkspace, async (c) => {
  const supabase = getSupabaseAdmin(c.env);
  const ws = c.get('workspace');
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  try {
    const [
      paidTxRes,
      pendingInvRes,
      newLeadsRes,
      totalContactsRes,
      totalInvoicesRes,
      tasksRes,
      auditRes,
    ] = await Promise.all([
      supabase
        .from('transactions')
        .select('amount')
        .eq('business_id', ws.businessId)
        .eq('kind', 'invoice')
        .eq('status', 'paid'),
      supabase
        .from('invoices')
        .select('total_amount')
        .eq('business_id', ws.businessId)
        .eq('status', 'pending'),
      supabase
        .from('contacts')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', ws.businessId)
        .eq('type', 'lead')
        .gte('created_at', thirtyDaysAgo),
      supabase
        .from('contacts')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', ws.businessId),
      supabase
        .from('invoices')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', ws.businessId),
      supabase
        .from('tasks')
        .select('*')
        .eq('business_id', ws.businessId)
        .neq('status', 'done')
        .order('due_at', { ascending: true, nullsFirst: false })
        .limit(8),
      supabase
        .from('audit_logs')
        .select('*')
        .eq('business_id', ws.businessId)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

    const revenueCollected = (paidTxRes.data || []).reduce(
      (sum, row) => sum + Number(row.amount || 0),
      0
    );
    const pendingPayments = (pendingInvRes.data || []).reduce(
      (sum, row) => sum + Number(row.total_amount || 0),
      0
    );
    const openTasks = tasksRes.data || [];
    const overdueTasks = openTasks.filter(
      (t) => t.due_at && new Date(t.due_at).getTime() < now.getTime()
    ).length;

    return c.json({
      revenueCollected: Math.round(revenueCollected * 100) / 100,
      pendingPayments: Math.round(pendingPayments * 100) / 100,
      newLeads: newLeadsRes.count ?? 0,
      tasksDue: openTasks.length,
      overdueTasks,
      totalContacts: totalContactsRes.count ?? 0,
      totalInvoices: totalInvoicesRes.count ?? 0,
      recentActivity: auditRes.data || [],
      upcomingTasks: openTasks,
    });
  } catch (err) {
    return c.json({ error: dbErrorMessage('Failed to load dashboard metrics.', err) }, 500);
  }
});

apiApp.get(
  '/api/analytics/detailed',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('analytics', 'Business'),
  requirePermission('analytics_read'),
  async (c) => {
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    try {
      const [
        { data: transactions },
        { data: invoices },
        { data: contacts },
        { data: tasks },
        { data: members },
      ] = await Promise.all([
        supabase
          .from('transactions')
          .select('amount, status, recorded_at, kind')
          .eq('business_id', ws.businessId)
          .eq('kind', 'invoice'),
        supabase
          .from('invoices')
          .select('total_amount, status, issue_date')
          .eq('business_id', ws.businessId),
        supabase
          .from('contacts')
          .select('id, stage, deal_value, owner_id, type')
          .eq('business_id', ws.businessId),
        supabase
          .from('tasks')
          .select('id, assignee_id, status')
          .eq('business_id', ws.businessId),
        supabase
          .from('users')
          .select('id, full_name')
          .eq('business_id', ws.businessId)
          .eq('status', 'active'),
      ]);

      const buckets = new Map<string, { month: string; paid: number; pending: number }>();
      const now = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
        buckets.set(key, { month: label, paid: 0, pending: 0 });
      }

      for (const tx of transactions || []) {
        if (tx.status !== 'paid') continue;
        const d = new Date(tx.recorded_at);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const b = buckets.get(key);
        if (b) b.paid = Math.round((b.paid + Number(tx.amount || 0)) * 100) / 100;
      }
      for (const inv of invoices || []) {
        if (inv.status !== 'pending') continue;
        const d = new Date(inv.issue_date);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const b = buckets.get(key);
        if (b) b.pending = Math.round((b.pending + Number(inv.total_amount || 0)) * 100) / 100;
      }

      const stages = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'];
      const allContacts = contacts || [];
      const stageFunnel = stages.map((stage) => {
        const matched = allContacts.filter((ct) => ct.stage === stage);
        return {
          stage: stage.charAt(0).toUpperCase() + stage.slice(1),
          count: matched.length,
          value: matched.reduce((s, ct) => s + Number(ct.deal_value || 0), 0),
        };
      });

      const wonContacts = allContacts.filter((ct) => ct.stage === 'won');
      const conversionRate =
        allContacts.length > 0
          ? Math.round((wonContacts.length / allContacts.length) * 1000) / 10
          : 0;
      const avgDealValue =
        wonContacts.length > 0
          ? Math.round(
              (wonContacts.reduce((s, ct) => s + Number(ct.deal_value || 0), 0) /
                wonContacts.length) *
                100
            ) / 100
          : 0;

      const allTasks = tasks || [];
      const teamPerformance = (members || []).map((member) => {
        const memberContacts = allContacts.filter((ct) => ct.owner_id === member.id);
        const memberTasks = allTasks.filter((t) => t.assignee_id === member.id);
        return {
          userId: member.id,
          name: member.full_name,
          leadsCount: memberContacts.length,
          wonCount: memberContacts.filter((ct) => ct.stage === 'won').length,
          tasksCompleted: memberTasks.filter((t) => t.status === 'done').length,
          tasksTotal: memberTasks.length,
        };
      });

      return c.json({
        salesTrends: Array.from(buckets.values()),
        stageFunnel,
        conversionRate,
        avgDealValue,
        teamPerformance,
      });
    } catch (err) {
      return c.json({ error: dbErrorMessage('Failed to compute analytics.', err) }, 500);
    }
  }
);

// ------------------------------------------------------------------
// 5. CRM: Contacts & Interactions (Server-enforced contact limit)
// ------------------------------------------------------------------
apiApp.get(
  '/api/contacts',
  requireAuthUser,
  requireWorkspace,
  requirePermission('crm_read'),
  async (c) => {
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');
    const search = (c.req.query('search') || '').trim();
    const stage = (c.req.query('stage') || '').trim();
    const type = (c.req.query('type') || '').trim();

    let query = supabase
      .from('contacts')
      .select('*')
      .eq('business_id', ws.businessId)
      .order('updated_at', { ascending: false });

    if (stage && stage !== 'all') query = query.eq('stage', stage);
    if (type && type !== 'all') query = query.eq('type', type);
    if (search) {
      const escaped = search.replace(/[%,()]/g, '');
      query = query.or(
        `name.ilike.%${escaped}%,company.ilike.%${escaped}%,email.ilike.%${escaped}%,phone.ilike.%${escaped}%`
      );
    }

    const { data, error } = await query;
    if (error) {
      return c.json({ error: dbErrorMessage('Failed to load contacts.', error) }, 500);
    }
    return c.json({ contacts: data || [] });
  }
);

apiApp.post(
  '/api/contacts',
  requireAuthUser,
  requireWorkspace,
  requirePermission('crm_write'),
  async (c) => {
    const parsed = contactCreateSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Please check the contact fields and try again.' }, 400);
    }

    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    if (ws.plan.max_contacts !== null) {
      const { count } = await supabase
        .from('contacts')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', ws.businessId);

      if ((count ?? 0) >= ws.plan.max_contacts) {
        return c.json(
          {
            error: `Contact limit reached (${ws.plan.max_contacts} on ${ws.plan.name}). Upgrade your plan to add more contacts.`,
            code: 'PLAN_LIMIT_CONTACTS',
          },
          403
        );
      }
    }

    const ownerId = sanitizeNullable(parsed.data.owner_id) || ws.user.id;
    if (ownerId !== ws.user.id && !(await ensureUserInBusiness(supabase, ownerId, ws.businessId))) {
      return c.json({ error: 'Selected owner does not belong to this workspace.' }, 400);
    }

    const { data, error } = await supabase
      .from('contacts')
      .insert({
        business_id: ws.businessId,
        type: parsed.data.type,
        name: parsed.data.name,
        company: sanitizeNullable(parsed.data.company),
        email: sanitizeNullable(parsed.data.email),
        phone: sanitizeNullable(parsed.data.phone),
        gstin: sanitizeNullable(parsed.data.gstin),
        stage: parsed.data.stage,
        deal_value: parsed.data.deal_value,
        owner_id: ownerId,
        notes: sanitizeNullable(parsed.data.notes),
        source: sanitizeNullable(parsed.data.source),
      })
      .select('*')
      .single();

    if (error || !data) {
      return c.json({ error: dbErrorMessage('Failed to create contact.', error) }, 500);
    }

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'contact.created',
      entityType: 'contact',
      entityId: data.id,
      metadata: { name: data.name, type: data.type, stage: data.stage },
    });

    return c.json({ contact: data }, 201);
  }
);

apiApp.patch(
  '/api/contacts/:id',
  requireAuthUser,
  requireWorkspace,
  requirePermission('crm_write'),
  async (c) => {
    const parsed = contactUpdateSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Invalid contact update.' }, 400);
    }
    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: existing } = await supabase
      .from('contacts')
      .select('id, stage, name')
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .maybeSingle();

    if (!existing) {
      return c.json({ error: 'Contact not found.' }, 404);
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (parsed.data.type !== undefined) updates.type = parsed.data.type;
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.company !== undefined) updates.company = sanitizeNullable(parsed.data.company);
    if (parsed.data.email !== undefined) updates.email = sanitizeNullable(parsed.data.email);
    if (parsed.data.phone !== undefined) updates.phone = sanitizeNullable(parsed.data.phone);
    if (parsed.data.gstin !== undefined) updates.gstin = sanitizeNullable(parsed.data.gstin);
    if (parsed.data.stage !== undefined) updates.stage = parsed.data.stage;
    if (parsed.data.deal_value !== undefined) updates.deal_value = parsed.data.deal_value;
    if (parsed.data.owner_id !== undefined) {
      const nextOwner = sanitizeNullable(parsed.data.owner_id);
      if (nextOwner && !(await ensureUserInBusiness(supabase, nextOwner, ws.businessId))) {
        return c.json({ error: 'Selected owner does not belong to this workspace.' }, 400);
      }
      updates.owner_id = nextOwner;
    }
    if (parsed.data.notes !== undefined) updates.notes = sanitizeNullable(parsed.data.notes);
    if (parsed.data.source !== undefined) updates.source = sanitizeNullable(parsed.data.source);

    const { data, error } = await supabase
      .from('contacts')
      .update(updates)
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .select('*')
      .single();

    if (error || !data) {
      return c.json({ error: dbErrorMessage('Failed to update contact.', error) }, 500);
    }

    if (parsed.data.stage && parsed.data.stage !== existing.stage) {
      await supabase.from('interactions').insert({
        business_id: ws.businessId,
        contact_id: data.id,
        author_id: ws.user.id,
        channel: 'status_change',
        summary: `Stage moved from ${existing.stage} to ${parsed.data.stage}.`,
      });
    }

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'contact.updated',
      entityType: 'contact',
      entityId: data.id,
      metadata: { name: data.name, stage: data.stage },
    });

    return c.json({ contact: data });
  }
);

apiApp.delete(
  '/api/contacts/:id',
  requireAuthUser,
  requireWorkspace,
  requirePermission('crm_write'),
  async (c) => {
    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: existing } = await supabase
      .from('contacts')
      .select('id, name')
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .maybeSingle();

    if (!existing) {
      return c.json({ error: 'Contact not found.' }, 404);
    }

    const { error } = await supabase
      .from('contacts')
      .delete()
      .eq('id', id)
      .eq('business_id', ws.businessId);

    if (error) {
      return c.json({ error: dbErrorMessage('Failed to delete contact.', error) }, 500);
    }

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'contact.deleted',
      entityType: 'contact',
      entityId: id,
      metadata: { name: existing.name },
    });

    return c.body(null, 204);
  }
);

apiApp.get(
  '/api/contacts/:id/interactions',
  requireAuthUser,
  requireWorkspace,
  requirePermission('crm_read'),
  async (c) => {
    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data, error } = await supabase
      .from('interactions')
      .select('*, author:users(full_name)')
      .eq('business_id', ws.businessId)
      .eq('contact_id', id)
      .order('occurred_at', { ascending: false });

    if (error) {
      return c.json({ error: dbErrorMessage('Failed to load contact history.', error) }, 500);
    }

    const formatted = (data || []).map((row) => ({
      ...row,
      author_name:
        (row as { author?: { full_name?: string } | null }).author?.full_name || 'System',
    }));

    return c.json({ interactions: formatted });
  }
);

apiApp.post(
  '/api/contacts/:id/interactions',
  requireAuthUser,
  requireWorkspace,
  requirePermission('crm_write'),
  async (c) => {
    const parsed = interactionCreateSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Please enter a valid interaction summary.' }, 400);
    }

    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: contact } = await supabase
      .from('contacts')
      .select('id')
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .maybeSingle();

    if (!contact) {
      return c.json({ error: 'Contact not found.' }, 404);
    }

    const { data, error } = await supabase
      .from('interactions')
      .insert({
        business_id: ws.businessId,
        contact_id: id,
        author_id: ws.user.id,
        channel: parsed.data.channel,
        summary: parsed.data.summary,
        occurred_at: parsed.data.occurred_at || new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error || !data) {
      return c.json({ error: dbErrorMessage('Failed to save interaction.', error) }, 500);
    }

    return c.json({ interaction: { ...data, author_name: ws.user.full_name } }, 201);
  }
);

// ------------------------------------------------------------------
// 6. Tasks & Reminders (Plan-gated to Starter+)
// ------------------------------------------------------------------
apiApp.get(
  '/api/tasks',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('tasks', 'Starter'),
  requirePermission('tasks_read'),
  async (c) => {
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');
    const status = (c.req.query('status') || '').trim();
    const priority = (c.req.query('priority') || '').trim();

    let query = supabase
      .from('tasks')
      .select('*')
      .eq('business_id', ws.businessId)
      .order('due_at', { ascending: true, nullsFirst: false });

    if (status && status !== 'all') query = query.eq('status', status);
    if (priority && priority !== 'all') query = query.eq('priority', priority);

    const { data, error } = await query;
    if (error) {
      return c.json({ error: dbErrorMessage('Failed to load tasks.', error) }, 500);
    }
    return c.json({ tasks: data || [] });
  }
);

apiApp.post(
  '/api/tasks',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('tasks', 'Starter'),
  requirePermission('tasks_write'),
  async (c) => {
    const parsed = taskCreateSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Please provide a valid task title and details.' }, 400);
    }

    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');
    const assigneeId = sanitizeNullable(parsed.data.assignee_id) || ws.user.id;
    const contactId = sanitizeNullable(parsed.data.contact_id);

    if (
      assigneeId !== ws.user.id &&
      !(await ensureUserInBusiness(supabase, assigneeId, ws.businessId))
    ) {
      return c.json({ error: 'Selected assignee does not belong to this workspace.' }, 400);
    }
    if (contactId && !(await ensureContactInBusiness(supabase, contactId, ws.businessId))) {
      return c.json({ error: 'Selected contact does not belong to this workspace.' }, 400);
    }

    let emailReminderStatus: 'none' | 'pending' | 'sent' | 'skipped_unconfigured' | 'failed' =
      'none';
    if (parsed.data.remind_email) {
      const { data: assignee } = await supabase
        .from('users')
        .select('email, full_name')
        .eq('id', assigneeId)
        .eq('business_id', ws.businessId)
        .maybeSingle();

      if (assignee?.email) {
        emailReminderStatus = await sendEmailNotification(c.env, {
          to: assignee.email,
          subject: `Task assigned: ${parsed.data.title}`,
          text: `Hello ${assignee.full_name},\n\nYou have been assigned a task in Ordo:\n${parsed.data.title}\nDue: ${parsed.data.due_at || 'Not set'}\nPriority: ${parsed.data.priority}\n`,
        });
      }
    }

    const { data, error } = await supabase
      .from('tasks')
      .insert({
        business_id: ws.businessId,
        contact_id: contactId,
        assignee_id: assigneeId,
        created_by: ws.user.id,
        title: parsed.data.title,
        description: sanitizeNullable(parsed.data.description),
        priority: parsed.data.priority,
        status: parsed.data.status,
        due_at: sanitizeNullable(parsed.data.due_at),
        remind_in_app: parsed.data.remind_in_app,
        remind_email: parsed.data.remind_email,
        email_reminder_status: emailReminderStatus,
      })
      .select('*')
      .single();

    if (error || !data) {
      return c.json({ error: dbErrorMessage('Failed to create task.', error) }, 500);
    }

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'task.created',
      entityType: 'task',
      entityId: data.id,
      metadata: { title: data.title, priority: data.priority },
    });

    return c.json({ task: data }, 201);
  }
);

apiApp.patch(
  '/api/tasks/:id',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('tasks', 'Starter'),
  requirePermission('tasks_write'),
  async (c) => {
    const parsed = taskUpdateSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Invalid task update.' }, 400);
    }

    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (parsed.data.title !== undefined) updates.title = parsed.data.title;
    if (parsed.data.description !== undefined)
      updates.description = sanitizeNullable(parsed.data.description);
    if (parsed.data.contact_id !== undefined) {
      const nextContact = sanitizeNullable(parsed.data.contact_id);
      if (nextContact && !(await ensureContactInBusiness(supabase, nextContact, ws.businessId))) {
        return c.json({ error: 'Selected contact does not belong to this workspace.' }, 400);
      }
      updates.contact_id = nextContact;
    }
    if (parsed.data.assignee_id !== undefined) {
      const nextAssignee = sanitizeNullable(parsed.data.assignee_id);
      if (nextAssignee && !(await ensureUserInBusiness(supabase, nextAssignee, ws.businessId))) {
        return c.json({ error: 'Selected assignee does not belong to this workspace.' }, 400);
      }
      updates.assignee_id = nextAssignee;
    }
    if (parsed.data.priority !== undefined) updates.priority = parsed.data.priority;
    if (parsed.data.status !== undefined) updates.status = parsed.data.status;
    if (parsed.data.due_at !== undefined) updates.due_at = sanitizeNullable(parsed.data.due_at);
    if (parsed.data.remind_in_app !== undefined) updates.remind_in_app = parsed.data.remind_in_app;
    if (parsed.data.remind_email !== undefined) updates.remind_email = parsed.data.remind_email;

    const { data, error } = await supabase
      .from('tasks')
      .update(updates)
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .select('*')
      .single();

    if (error || !data) {
      return c.json({ error: dbErrorMessage('Failed to update task.', error) }, 500);
    }

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'task.updated',
      entityType: 'task',
      entityId: data.id,
      metadata: { title: data.title, status: data.status },
    });

    return c.json({ task: data });
  }
);

apiApp.delete(
  '/api/tasks/:id',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('tasks', 'Starter'),
  requirePermission('tasks_write'),
  async (c) => {
    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { error } = await supabase
      .from('tasks')
      .delete()
      .eq('id', id)
      .eq('business_id', ws.businessId);

    if (error) {
      return c.json({ error: dbErrorMessage('Failed to delete task.', error) }, 500);
    }

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'task.deleted',
      entityType: 'task',
      entityId: id,
    });

    return c.body(null, 204);
  }
);

apiApp.get('/api/reminders', requireAuthUser, requireWorkspace, async (c) => {
  const supabase = getSupabaseAdmin(c.env);
  const ws = c.get('workspace');
  const soonIso = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .eq('business_id', ws.businessId)
    .eq('remind_in_app', true)
    .neq('status', 'done')
    .not('due_at', 'is', null)
    .lte('due_at', soonIso)
    .order('due_at', { ascending: true })
    .limit(20);

  if (error) {
    return c.json({ error: dbErrorMessage('Failed to load reminders.', error) }, 500);
  }
  return c.json({ reminders: data || [] });
});

apiApp.post(
  '/api/tasks/:id/send-reminder',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('tasks', 'Starter'),
  requirePermission('tasks_write'),
  async (c) => {
    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: task } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .maybeSingle();

    if (!task) {
      return c.json({ error: 'Task not found.' }, 404);
    }

    let status: 'sent' | 'skipped_unconfigured' | 'failed' = 'skipped_unconfigured';
    if (task.assignee_id) {
      const { data: assignee } = await supabase
        .from('users')
        .select('email, full_name')
        .eq('id', task.assignee_id)
        .eq('business_id', ws.businessId)
        .maybeSingle();

      if (assignee?.email) {
        status = await sendEmailNotification(c.env, {
          to: assignee.email,
          subject: `Reminder: ${task.title}`,
          text: `Hello ${assignee.full_name},\n\nThis is a reminder for your task in Ordo:\n${task.title}\nDue: ${task.due_at || 'Not set'}\nPriority: ${task.priority}\n`,
        });
      }
    }

    await supabase
      .from('tasks')
      .update({
        reminded_at: new Date().toISOString(),
        email_reminder_status: status,
      })
      .eq('id', task.id)
      .eq('business_id', ws.businessId);

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'task.reminder_sent',
      entityType: 'task',
      entityId: task.id,
      metadata: { title: task.title, status },
    });

    return c.json({ status });
  }
);

// ------------------------------------------------------------------
// 7. Team, Invites, Roles & Custom Permissions + Audit Log
// ------------------------------------------------------------------
apiApp.get(
  '/api/team',
  requireAuthUser,
  requireWorkspace,
  requirePermission('team_read'),
  async (c) => {
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const [{ data: members }, { data: invites }, { data: roles }] = await Promise.all([
      supabase
        .from('users')
        .select(
          'id, business_id, role_id, full_name, email, phone, status, is_platform_admin, created_at, role:roles(*)'
        )
        .eq('business_id', ws.businessId)
        .order('created_at', { ascending: true }),
      supabase
        .from('team_invites')
        .select('id, business_id, email, role_id, expires_at, accepted_at, created_at, role:roles(*)')
        .eq('business_id', ws.businessId)
        .is('accepted_at', null)
        .order('created_at', { ascending: false }),
      supabase
        .from('roles')
        .select('*')
        .or(`business_id.is.null,business_id.eq.${ws.businessId}`)
        .order('is_system', { ascending: false }),
    ]);

    return c.json({
      members: members || [],
      invites: invites || [],
      roles: roles || [],
    });
  }
);

apiApp.post(
  '/api/team/invites',
  requireAuthUser,
  requireWorkspace,
  requirePermission('team_manage'),
  async (c) => {
    const parsed = inviteCreateSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Provide a valid email address and role.' }, 400);
    }

    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    if (ws.plan.max_users !== null) {
      const [{ count: activeCount }, { count: pendingCount }] = await Promise.all([
        supabase
          .from('users')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', ws.businessId)
          .eq('status', 'active'),
        supabase
          .from('team_invites')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', ws.businessId)
          .is('accepted_at', null)
          .gt('expires_at', new Date().toISOString()),
      ]);

      if ((activeCount ?? 0) + (pendingCount ?? 0) >= ws.plan.max_users) {
        return c.json(
          {
            error: `User limit reached (${ws.plan.max_users} on ${ws.plan.name}). Upgrade your plan to invite more teammates.`,
            code: 'PLAN_LIMIT_USERS',
          },
          403
        );
      }
    }

    const { data: role } = await supabase
      .from('roles')
      .select('id, name, business_id')
      .eq('id', parsed.data.role_id)
      .maybeSingle();

    if (!role || (role.business_id !== null && role.business_id !== ws.businessId)) {
      return c.json({ error: 'Selected role does not belong to this workspace.' }, 400);
    }

    const rawToken = randomTokenBase64Url(24);
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data: invite, error } = await supabase
      .from('team_invites')
      .insert({
        business_id: ws.businessId,
        email: parsed.data.email.toLowerCase(),
        role_id: role.id,
        invited_by: ws.user.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
      })
      .select('id, business_id, email, role_id, expires_at, accepted_at, created_at')
      .single();

    if (error || !invite) {
      return c.json({ error: dbErrorMessage('Failed to create invitation.', error) }, 500);
    }

    const emailStatus = await sendEmailNotification(c.env, {
      to: parsed.data.email,
      subject: `You are invited to join Ordo`,
      text: `You have been invited as ${role.name}. Open the app and enter invite token: ${rawToken}`,
    });

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'team.invite_created',
      entityType: 'team_invite',
      entityId: invite.id,
      metadata: { email: invite.email, role: role.name },
    });

    return c.json({ invite: { ...invite, role }, inviteToken: rawToken, emailStatus }, 201);
  }
);

apiApp.delete(
  '/api/team/invites/:id',
  requireAuthUser,
  requireWorkspace,
  requirePermission('team_manage'),
  async (c) => {
    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: existingInvite } = await supabase
      .from('team_invites')
      .select('id, email')
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .maybeSingle();

    await supabase
      .from('team_invites')
      .delete()
      .eq('id', id)
      .eq('business_id', ws.businessId);

    if (existingInvite) {
      await logAudit(c.env, {
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'team.invite_revoked',
        entityType: 'team_invite',
        entityId: id,
        metadata: { email: existingInvite.email },
      });
    }

    return c.body(null, 204);
  }
);

apiApp.patch(
  '/api/team/members/:id',
  requireAuthUser,
  requireWorkspace,
  requirePermission('team_manage'),
  async (c) => {
    const parsed = memberUpdateSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Invalid member update.' }, 400);
    }

    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: targetMember } = await supabase
      .from('users')
      .select('id, role_id, status')
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .maybeSingle();

    if (!targetMember) {
      return c.json({ error: 'Team member not found in this workspace.' }, 404);
    }

    if (parsed.data.role_id !== undefined) {
      const { data: role } = await supabase
        .from('roles')
        .select('id, business_id, name')
        .eq('id', parsed.data.role_id)
        .maybeSingle();

      if (!role || (role.business_id !== null && role.business_id !== ws.businessId)) {
        return c.json({ error: 'Selected role does not belong to this workspace.' }, 400);
      }
    }

    // Prevent locking out the workspace by demoting or disabling the last active Owner
    if (parsed.data.status === 'disabled' || (parsed.data.role_id && parsed.data.role_id !== targetMember.role_id)) {
      const { data: ownerRole } = await supabase
        .from('roles')
        .select('id')
        .is('business_id', null)
        .eq('name', 'Owner')
        .maybeSingle();
      if (ownerRole && targetMember.role_id === ownerRole.id && targetMember.status === 'active') {
        const { count: ownerCount } = await supabase
          .from('users')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', ws.businessId)
          .eq('role_id', ownerRole.id)
          .eq('status', 'active');
        if ((ownerCount ?? 0) <= 1) {
          return c.json({ error: 'A workspace must have at least one active Owner.' }, 400);
        }
      }
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (parsed.data.role_id !== undefined) updates.role_id = parsed.data.role_id;
    if (parsed.data.status !== undefined) updates.status = parsed.data.status;
    if (parsed.data.full_name !== undefined) updates.full_name = parsed.data.full_name;

    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .select(
        'id, business_id, role_id, full_name, email, phone, status, is_platform_admin, created_at'
      )
      .single();

    if (error || !data) {
      return c.json({ error: dbErrorMessage('Failed to update member.', error) }, 500);
    }

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'team.member_updated',
      entityType: 'user',
      entityId: data.id,
      metadata: { status: data.status, role_id: data.role_id },
    });

    return c.json({ member: data });
  }
);

apiApp.post(
  '/api/roles',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('custom_permissions', 'Business'),
  requirePermission('team_manage'),
  async (c) => {
    const parsed = roleCreateSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Invalid custom role details.' }, 400);
    }

    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data, error } = await supabase
      .from('roles')
      .insert({
        business_id: ws.businessId,
        name: parsed.data.name,
        description: parsed.data.description,
        permissions: parsed.data.permissions,
        is_system: false,
      })
      .select('*')
      .single();

    if (error || !data) {
      return c.json({ error: dbErrorMessage('Failed to create custom role.', error) }, 500);
    }

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'role.created',
      entityType: 'role',
      entityId: data.id,
      metadata: { name: data.name },
    });

    return c.json({ role: data }, 201);
  }
);

apiApp.patch(
  '/api/roles/:id',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('custom_permissions', 'Business'),
  requirePermission('team_manage'),
  async (c) => {
    const parsed = roleCreateSchema.partial().safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Invalid role update.' }, 400);
    }
    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: existing } = await supabase
      .from('roles')
      .select('id, business_id, is_system')
      .eq('id', id)
      .maybeSingle();

    if (!existing || existing.is_system || existing.business_id !== ws.businessId) {
      return c.json(
        { error: 'System roles cannot be edited. Create a custom role instead.' },
        403
      );
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.description !== undefined) updates.description = parsed.data.description;
    if (parsed.data.permissions !== undefined) updates.permissions = parsed.data.permissions;

    const { data, error } = await supabase
      .from('roles')
      .update(updates)
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .select('*')
      .single();

    if (error || !data) {
      return c.json({ error: dbErrorMessage('Failed to update role.', error) }, 500);
    }

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'role.updated',
      entityType: 'role',
      entityId: data.id,
      metadata: { name: data.name },
    });

    return c.json({ role: data });
  }
);

apiApp.get(
  '/api/audit',
  requireAuthUser,
  requireWorkspace,
  requirePermission('audit_read'),
  async (c) => {
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('business_id', ws.businessId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      return c.json({ error: dbErrorMessage('Failed to load audit log.', error) }, 500);
    }
    return c.json({ logs: data || [] });
  }
);

// ------------------------------------------------------------------
// 8. Invoices, Storage Attachments, Transactions & Razorpay Checkout
// ------------------------------------------------------------------
apiApp.get(
  '/api/invoices',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('invoices', 'Starter'),
  requirePermission('invoices_read'),
  async (c) => {
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');
    const status = (c.req.query('status') || '').trim();

    let query = supabase
      .from('invoices')
      .select('*')
      .eq('business_id', ws.businessId)
      .order('created_at', { ascending: false });

    if (status && status !== 'all') query = query.eq('status', status);

    const { data, error } = await query;
    if (error) {
      return c.json({ error: dbErrorMessage('Failed to load invoices.', error) }, 500);
    }
    return c.json({ invoices: data || [] });
  }
);

apiApp.get(
  '/api/invoices/next-number',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('invoices', 'Starter'),
  requirePermission('invoices_read'),
  async (c) => {
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: biz } = await supabase
      .from('businesses')
      .select('invoice_prefix, invoice_include_year, invoice_next_number')
      .eq('id', ws.businessId)
      .single();

    const prefix = biz?.invoice_prefix || 'INV';
    const includeYear = biz?.invoice_include_year !== false;
    const nextSeq = Math.max(1, Number(biz?.invoice_next_number || 1));

    return c.json({
      invoice_prefix: prefix,
      invoice_include_year: includeYear,
      invoice_next_number: nextSeq,
      nextInvoiceNumber: formatInvoiceNumber(prefix, includeYear, nextSeq),
    });
  }
);

apiApp.post(
  '/api/invoices',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('invoices', 'Starter'),
  requirePermission('invoices_write'),
  async (c) => {
    const parsed = invoiceCreateSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) {
      return c.json({ error: 'Please complete all required invoice fields.' }, 400);
    }

    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');
    const contactId = sanitizeNullable(parsed.data.contact_id);

    if (contactId && !(await ensureContactInBusiness(supabase, contactId, ws.businessId))) {
      return c.json({ error: 'Selected customer does not belong to this workspace.' }, 400);
    }

    const totals = computeServerInvoiceTotals(
      parsed.data.items,
      parsed.data.gst_enabled,
      parsed.data.gst_type
    );

    const { data: biz } = await supabase
      .from('businesses')
      .select('invoice_prefix, invoice_include_year, invoice_next_number')
      .eq('id', ws.businessId)
      .maybeSingle();

    const currentSeq = Math.max(1, Number(biz?.invoice_next_number || 1));
    const expectedFormatted = formatInvoiceNumber(
      biz?.invoice_prefix,
      biz?.invoice_include_year,
      currentSeq
    );

    const { data, error } = await supabase
      .from('invoices')
      .insert({
        business_id: ws.businessId,
        contact_id: contactId,
        invoice_number: parsed.data.invoice_number,
        issue_date: parsed.data.issue_date,
        due_date: parsed.data.due_date,
        items: parsed.data.items,
        subtotal: totals.subtotal,
        gst_enabled: parsed.data.gst_enabled,
        gst_type: parsed.data.gst_type,
        seller_gstin: sanitizeNullable(parsed.data.seller_gstin),
        buyer_gstin: sanitizeNullable(parsed.data.buyer_gstin),
        cgst_amount: totals.cgst_amount,
        sgst_amount: totals.sgst_amount,
        igst_amount: totals.igst_amount,
        total_amount: totals.total_amount,
        status: 'pending',
        notes: sanitizeNullable(parsed.data.notes),
        created_by: ws.user.id,
      })
      .select('*')
      .single();

    if (error || !data) {
      const isConflict = Boolean(error && 'code' in error && error.code === '23505');
      const msg = isConflict
        ? 'Invoice number already exists in this workspace.'
        : dbErrorMessage('Failed to create invoice.', error);
      return c.json({ error: msg }, isConflict ? 409 : 500);
    }

    let nextInvoiceNumber = expectedFormatted;
    if (parsed.data.invoice_number.trim().toUpperCase() === expectedFormatted.toUpperCase()) {
      const bumpedSeq = currentSeq + 1;
      await supabase
        .from('businesses')
        .update({ invoice_next_number: bumpedSeq, updated_at: new Date().toISOString() })
        .eq('id', ws.businessId);
      nextInvoiceNumber = formatInvoiceNumber(
        biz?.invoice_prefix,
        biz?.invoice_include_year,
        bumpedSeq
      );
    }

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'invoice.created',
      entityType: 'invoice',
      entityId: data.id,
      metadata: { invoice_number: data.invoice_number, total_amount: data.total_amount },
    });

    return c.json({ invoice: data, nextInvoiceNumber }, 201);
  }
);

apiApp.post(
  '/api/invoices/:id/attachment',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('invoices', 'Starter'),
  requirePermission('invoices_write'),
  async (c) => {
    const id = c.req.param('id');
    let formData: Record<string, string | File>;
    try {
      formData = (await c.req.parseBody()) as Record<string, string | File>;
    } catch {
      return c.json({ error: 'Invalid upload request.' }, 400);
    }

    const uploaded = formData.file;
    if (!uploaded || typeof uploaded === 'string') {
      return c.json({ error: 'Select a PDF or image file to upload.' }, 400);
    }
    if (uploaded.size > MAX_UPLOAD_BYTES) {
      return c.json({ error: 'File must be 10 MB or smaller.' }, 413);
    }
    if (!ALLOWED_UPLOAD_MIMES.has(uploaded.type)) {
      return c.json({ error: 'Only PDF, PNG, JPEG, and WebP files are allowed.' }, 400);
    }

    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: invoice } = await supabase
      .from('invoices')
      .select('id, invoice_number')
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .maybeSingle();

    if (!invoice) {
      return c.json({ error: 'Invoice not found.' }, 404);
    }

    const safeFileName = uploaded.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'file';
    const storagePath = `${ws.businessId}/invoices/${invoice.id}/${Date.now()}_${safeFileName}`;
    const bytes = new Uint8Array(await uploaded.arrayBuffer());

    const { error: uploadErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, bytes, {
        contentType: uploaded.type,
        upsert: true,
      });

    if (uploadErr) {
      return c.json({ error: dbErrorMessage('Failed to upload file to storage.', uploadErr) }, 500);
    }

    await supabase
      .from('invoices')
      .update({
        attachment_path: storagePath,
        attachment_name: uploaded.name.slice(0, 120),
        updated_at: new Date().toISOString(),
      })
      .eq('id', invoice.id)
      .eq('business_id', ws.businessId);

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'invoice.attachment_uploaded',
      entityType: 'invoice',
      entityId: invoice.id,
      metadata: { invoice_number: invoice.invoice_number, file_name: uploaded.name.slice(0, 120) },
    });

    return c.json({ attachment_path: storagePath, attachment_name: uploaded.name });
  }
);

apiApp.get(
  '/api/invoices/:id/attachment-url',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('invoices', 'Starter'),
  requirePermission('invoices_read'),
  async (c) => {
    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: invoice } = await supabase
      .from('invoices')
      .select('attachment_path')
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .maybeSingle();

    if (!invoice?.attachment_path) {
      return c.json({ error: 'No attachment found for this invoice.' }, 404);
    }

    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(invoice.attachment_path, 60);

    if (error || !data?.signedUrl) {
      return c.json({ error: 'Failed to generate download URL.' }, 500);
    }

    return c.json({ url: data.signedUrl });
  }
);

apiApp.post(
  '/api/invoices/:id/create-razorpay-order',
  requireAuthUser,
  requireWorkspace,
  requirePlanFeature('invoices', 'Starter'),
  requirePermission('invoices_read'),
  async (c) => {
    const env = resolveEnv(c.env);
    if (!env.isRazorpayConfigured) {
      return c.json(
        {
          error:
            'Razorpay test keys (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured on the server.',
          code: 'RAZORPAY_NOT_CONFIGURED',
        },
        503
      );
    }

    const id = c.req.param('id');
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: invoice } = await supabase
      .from('invoices')
      .select('*')
      .eq('id', id)
      .eq('business_id', ws.businessId)
      .maybeSingle();

    if (!invoice) {
      return c.json({ error: 'Invoice not found.' }, 404);
    }
    if (invoice.status === 'paid') {
      return c.json({ error: 'Invoice is already paid.' }, 400);
    }
    if (invoice.status === 'refunded') {
      return c.json({ error: 'Refunded invoices cannot be charged again.' }, 400);
    }

    const amountPaise = Math.round(Number(invoice.total_amount) * 100);
    if (amountPaise < 100) {
      return c.json(
        { error: 'Invoice amount must be at least ₹1.00 for Razorpay checkout.' },
        400
      );
    }

    try {
      const order = await razorpayCreateOrder(c.env, {
        amount: amountPaise,
        currency: 'INR',
        receipt: invoice.invoice_number.slice(0, 40),
        notes: {
          business_id: ws.businessId,
          invoice_id: invoice.id,
          invoice_number: invoice.invoice_number,
        },
      });

      await supabase
        .from('invoices')
        .update({ razorpay_order_id: order.id, updated_at: new Date().toISOString() })
        .eq('id', invoice.id)
        .eq('business_id', ws.businessId);

      return c.json({
        keyId: env.razorpayKeyId,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        invoiceNumber: invoice.invoice_number,
      });
    } catch (err) {
      return c.json({ error: dbErrorMessage('Unable to create Razorpay order.', err) }, 502);
    }
  }
);

apiApp.get(
  '/api/transactions',
  requireAuthUser,
  requireWorkspace,
  requirePermission('invoices_read'),
  async (c) => {
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');
    const status = (c.req.query('status') || '').trim();

    let query = supabase
      .from('transactions')
      .select('*')
      .eq('business_id', ws.businessId)
      .order('recorded_at', { ascending: false });

    if (status && status !== 'all') query = query.eq('status', status);

    const { data, error } = await query;
    if (error) {
      return c.json({ error: dbErrorMessage('Failed to load transactions.', error) }, 500);
    }
    return c.json({ transactions: data || [] });
  }
);

// ------------------------------------------------------------------
// 9. Plans, Admin Pricing & Razorpay Subscriptions
// ------------------------------------------------------------------
apiApp.get('/api/plans', requireAuthUser, async (c) => {
  const supabase = getSupabaseAdmin(c.env);
  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) {
    return c.json({ error: dbErrorMessage('Failed to load plans.', error) }, 500);
  }
  return c.json({ plans: data || [] });
});

apiApp.patch('/api/admin/plans/:id', requireAuthUser, requireWorkspace, async (c) => {
  const ws = c.get('workspace');
  if (!ws.isAdmin) {
    return c.json({ error: 'Only platform admins can edit plan pricing and limits.' }, 403);
  }
  const parsed = planAdminUpdateSchema.safeParse(await readJsonBody(c.req.raw));
  if (!parsed.success) {
    return c.json({ error: 'Invalid plan configuration values.' }, 400);
  }

  const id = c.req.param('id');
  const supabase = getSupabaseAdmin(c.env);
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.tagline !== undefined) updates.tagline = parsed.data.tagline;
  if (parsed.data.price_inr_monthly !== undefined)
    updates.price_inr_monthly = parsed.data.price_inr_monthly;
  if (parsed.data.razorpay_plan_id !== undefined)
    updates.razorpay_plan_id = sanitizeNullable(parsed.data.razorpay_plan_id);
  if (parsed.data.max_users !== undefined) updates.max_users = parsed.data.max_users;
  if (parsed.data.max_contacts !== undefined) updates.max_contacts = parsed.data.max_contacts;
  if (parsed.data.is_active !== undefined) updates.is_active = parsed.data.is_active;

  const { data, error } = await supabase
    .from('plans')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    return c.json({ error: dbErrorMessage('Failed to update plan.', error) }, 500);
  }

  await logAudit(c.env, {
    businessId: ws.businessId,
    actorId: ws.user.id,
    actorName: ws.user.full_name,
    action: 'admin.plan_updated',
    entityType: 'plan',
    entityId: data.id,
    metadata: { slug: data.slug, price_inr_monthly: data.price_inr_monthly },
  });

  return c.json({ plan: data });
});

apiApp.post(
  '/api/billing/subscribe',
  requireAuthUser,
  requireWorkspace,
  requirePermission('billing_manage'),
  async (c) => {
    const body = (await readJsonBody(c.req.raw)) as Record<string, unknown> | null;
    const planId = String(body?.planId || '').trim();
    if (!planId) {
      return c.json({ error: 'Select a subscription plan.' }, 400);
    }

    const env = resolveEnv(c.env);
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: targetPlan } = await supabase
      .from('plans')
      .select('*')
      .eq('id', planId)
      .maybeSingle();

    if (!targetPlan) {
      return c.json({ error: 'Plan not found.' }, 404);
    }

    if (targetPlan.slug === 'free' || Number(targetPlan.price_inr_monthly) === 0) {
      await supabase
        .from('businesses')
        .update({ plan_id: targetPlan.id, updated_at: new Date().toISOString() })
        .eq('id', ws.businessId);

      const { data: sub } = await supabase
        .from('subscriptions')
        .insert({
          business_id: ws.businessId,
          plan_id: targetPlan.id,
          status: 'active',
          current_period_start: new Date().toISOString(),
        })
        .select('*, plan:plans(*)')
        .single();

      await logAudit(c.env, {
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'subscription.changed_to_free',
        entityType: 'subscription',
        entityId: sub?.id || null,
        metadata: { plan: targetPlan.slug },
      });

      return c.json({ immediate: true, subscription: sub });
    }

    if (!env.isRazorpayConfigured) {
      return c.json(
        {
          error: 'Razorpay test keys are not configured on the server.',
          code: 'RAZORPAY_NOT_CONFIGURED',
        },
        503
      );
    }

    if (!targetPlan.razorpay_plan_id) {
      return c.json(
        {
          error: `Add a Razorpay Plan ID for "${targetPlan.name}" in the Admin Plan Editor before subscribing.`,
          code: 'RAZORPAY_PLAN_ID_MISSING',
        },
        400
      );
    }

    try {
      const rzpSub = await razorpayCreateSubscription(c.env, {
        plan_id: targetPlan.razorpay_plan_id,
        total_count: 120,
        quantity: 1,
        customer_notify: 1,
        notes: {
          business_id: ws.businessId,
          plan_slug: targetPlan.slug,
        },
      });

      const { data: sub } = await supabase
        .from('subscriptions')
        .insert({
          business_id: ws.businessId,
          plan_id: targetPlan.id,
          status: 'pending',
          razorpay_subscription_id: rzpSub.id,
        })
        .select('*, plan:plans(*)')
        .single();

      await logAudit(c.env, {
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'subscription.checkout_started',
        entityType: 'subscription',
        entityId: sub?.id || null,
        metadata: { plan: targetPlan.slug, razorpay_subscription_id: rzpSub.id },
      });

      return c.json({
        immediate: false,
        keyId: env.razorpayKeyId,
        subscriptionId: rzpSub.id,
        planName: targetPlan.name,
        subscription: sub,
      });
    } catch (err) {
      return c.json({ error: dbErrorMessage('Unable to start Razorpay subscription.', err) }, 502);
    }
  }
);

apiApp.post(
  '/api/billing/cancel',
  requireAuthUser,
  requireWorkspace,
  requirePermission('billing_manage'),
  async (c) => {
    const env = resolveEnv(c.env);
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: activeSub } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('business_id', ws.businessId)
      .in('status', ['active', 'pending'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!activeSub) {
      return c.json({ error: 'No active subscription to cancel.' }, 404);
    }

    if (activeSub.razorpay_subscription_id && env.isRazorpayConfigured) {
      try {
        await razorpayCancelSubscription(c.env, activeSub.razorpay_subscription_id, true);
      } catch (err) {
        return c.json(
          { error: dbErrorMessage('Failed to cancel subscription with Razorpay.', err) },
          502
        );
      }
    }

    const { data: updated } = await supabase
      .from('subscriptions')
      .update({
        cancel_at_period_end: true,
        status: activeSub.razorpay_subscription_id ? activeSub.status : 'cancelled',
        updated_at: new Date().toISOString(),
      })
      .eq('id', activeSub.id)
      .select('*, plan:plans(*)')
      .single();

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'subscription.cancel_requested',
      entityType: 'subscription',
      entityId: activeSub.id,
    });

    return c.json({ subscription: updated });
  }
);

// ------------------------------------------------------------------
// 10. Server-Side CSV / Excel Exports (Formula-Injection Safe)
// ------------------------------------------------------------------
apiApp.get(
  '/api/exports/contacts',
  requireAuthUser,
  requireWorkspace,
  requirePermission('exports_download'),
  async (c) => {
    const format = (c.req.query('format') || 'csv').toLowerCase();
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: contacts, error } = await supabase
      .from('contacts')
      .select('*')
      .eq('business_id', ws.businessId)
      .order('created_at', { ascending: false });

    if (error) {
      return c.json({ error: dbErrorMessage('Failed to export contacts.', error) }, 500);
    }

    const rows = (contacts || []).map((ct) => ({
      Name: ct.name,
      Type: ct.type,
      Company: ct.company || '',
      Email: ct.email || '',
      Phone: ct.phone || '',
      GSTIN: ct.gstin || '',
      Stage: ct.stage,
      'Deal Value (INR)': Number(ct.deal_value || 0),
      Source: ct.source || '',
      Notes: ct.notes || '',
      Created: ct.created_at,
    }));

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'export.contacts',
      entityType: 'export',
      entityId: null,
      metadata: { format: format === 'xlsx' ? 'xlsx' : 'csv', row_count: rows.length },
    });

    if (format === 'xlsx') {
      const safeRows = rows.map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, xlsxSafeCell(v)]))
      );
      const wb = XLSX.utils.book_new();
      const wsSheet = XLSX.utils.json_to_sheet(safeRows);
      XLSX.utils.book_append_sheet(wb, wsSheet, 'Contacts');
      const output = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
      return new Response(output, {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="ordo-contacts.xlsx"',
        },
      });
    }

    const headers = [
      'Name',
      'Type',
      'Company',
      'Email',
      'Phone',
      'GSTIN',
      'Stage',
      'Deal Value (INR)',
      'Source',
      'Notes',
      'Created',
    ];
    const lines = [
      headers.map((h) => csvSafeCell(h)).join(','),
      ...rows.map((r) =>
        headers.map((h) => csvSafeCell((r as Record<string, unknown>)[h])).join(',')
      ),
    ];
    return new Response(lines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="ordo-contacts.csv"',
      },
    });
  }
);

apiApp.get(
  '/api/exports/transactions',
  requireAuthUser,
  requireWorkspace,
  requirePermission('exports_download'),
  async (c) => {
    const format = (c.req.query('format') || 'csv').toLowerCase();
    const supabase = getSupabaseAdmin(c.env);
    const ws = c.get('workspace');

    const { data: txs, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('business_id', ws.businessId)
      .order('recorded_at', { ascending: false });

    if (error) {
      return c.json({ error: dbErrorMessage('Failed to export transactions.', error) }, 500);
    }

    const rows = (txs || []).map((t) => ({
      Date: t.recorded_at,
      Kind: t.kind,
      Description: t.description || '',
      'Amount (INR)': Number(t.amount || 0),
      Currency: t.currency,
      Status: t.status,
      Method: t.method || '',
      'Razorpay Payment ID': t.razorpay_payment_id || '',
    }));

    await logAudit(c.env, {
      businessId: ws.businessId,
      actorId: ws.user.id,
      actorName: ws.user.full_name,
      action: 'export.transactions',
      entityType: 'export',
      entityId: null,
      metadata: { format: format === 'xlsx' ? 'xlsx' : 'csv', row_count: rows.length },
    });

    if (format === 'xlsx') {
      const safeRows = rows.map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, xlsxSafeCell(v)]))
      );
      const wb = XLSX.utils.book_new();
      const wsSheet = XLSX.utils.json_to_sheet(safeRows);
      XLSX.utils.book_append_sheet(wb, wsSheet, 'Transactions');
      const output = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
      return new Response(output, {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="ordo-transactions.xlsx"',
        },
      });
    }

    const headers = [
      'Date',
      'Kind',
      'Description',
      'Amount (INR)',
      'Currency',
      'Status',
      'Method',
      'Razorpay Payment ID',
    ];
    const lines = [
      headers.map((h) => csvSafeCell(h)).join(','),
      ...rows.map((r) =>
        headers.map((h) => csvSafeCell((r as Record<string, unknown>)[h])).join(',')
      ),
    ];
    return new Response(lines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="ordo-transactions.csv"',
      },
    });
  }
);
