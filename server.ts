import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { createServer as createViteServer } from 'vite';

import {
  ADMIN_EMAIL,
  RAZORPAY_KEY_ID,
  getConfigStatus,
  getSupabaseAdmin,
  isRazorpayConfigured,
  isSupabaseConfigured,
} from './server/lib/supabaseAdmin.ts';
import { getRazorpay, verifyRazorpayWebhookSignature } from './server/lib/razorpay.ts';
import { sendEmailNotification } from './server/lib/email.ts';
import { logAudit } from './server/lib/audit.ts';
import {
  businessUpdateSchema,
  computeServerInvoiceTotals,
  contactCreateSchema,
  contactUpdateSchema,
  csvSafeCell,
  interactionCreateSchema,
  inviteCreateSchema,
  invoiceCreateSchema,
  memberUpdateSchema,
  onboardSchema,
  planAdminUpdateSchema,
  roleCreateSchema,
  taskCreateSchema,
  taskUpdateSchema,
  xlsxSafeCell,
} from './server/lib/validation.ts';
import {
  requireAuthUser,
  requirePermission,
  requirePlanFeature,
  requireWorkspace,
  type AuthedRequest,
} from './server/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const STORAGE_BUCKET = 'ordo-documents';
const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function sanitizeNullable(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function dbErrorMessage(fallback: string, err: unknown): string {
  console.error('[api]', fallback, err);
  return fallback;
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // ------------------------------------------------------------------
  // 1. Razorpay Webhook (MUST use raw body BEFORE express.json())
  // ------------------------------------------------------------------
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: '*/*', limit: '2mb' }),
    async (req: Request, res: Response) => {
      if (!isSupabaseConfigured) {
        res.status(503).json({ error: 'Database not configured.' });
        return;
      }

      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(typeof req.body === 'string' ? req.body : '');
      const signature = req.headers['x-razorpay-signature'] as string | undefined;

      if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
        res.status(400).json({ error: 'Invalid webhook signature.' });
        return;
      }

      let eventPayload: Record<string, unknown>;
      try {
        eventPayload = JSON.parse(rawBody.toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Malformed webhook payload.' });
        return;
      }

      const eventType = String(eventPayload.event || '');
      const eventId =
        (req.headers['x-razorpay-event-id'] as string | undefined) ||
        `${eventType}:${crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 24)}`;

      const supabase = getSupabaseAdmin();

      // Idempotency check
      const { data: existingTx } = await supabase
        .from('transactions')
        .select('id')
        .eq('razorpay_event_id', eventId)
        .maybeSingle();

      if (existingTx) {
        res.status(200).json({ received: true, duplicate: true });
        return;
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
              .select('id, business_id, invoice_number, total_amount')
              .eq('razorpay_order_id', orderId)
              .maybeSingle();

            if (invoice) {
              await supabase
                .from('invoices')
                .update({
                  status: 'paid',
                  razorpay_payment_id: paymentId,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', invoice.id);

              await supabase.from('transactions').insert({
                business_id: invoice.business_id,
                invoice_id: invoice.id,
                kind: 'invoice',
                amount: amountPaise > 0 ? amountPaise / 100 : Number(invoice.total_amount),
                currency: 'INR',
                status: 'paid',
                method,
                description: `Invoice ${invoice.invoice_number} payment confirmed`,
                razorpay_order_id: orderId,
                razorpay_payment_id: paymentId,
                razorpay_event_id: eventId,
                recorded_at: new Date().toISOString(),
              });

              await logAudit({
                businessId: invoice.business_id,
                actorId: null,
                actorName: 'Razorpay Webhook',
                action: 'invoice.payment_confirmed',
                entityType: 'invoice',
                entityId: invoice.id,
                metadata: { invoice_number: invoice.invoice_number, payment_id: paymentId },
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
              .select('id, business_id, invoice_number, total_amount')
              .eq('razorpay_order_id', orderId)
              .maybeSingle();

            if (invoice) {
              await supabase
                .from('invoices')
                .update({ status: 'failed', updated_at: new Date().toISOString() })
                .eq('id', invoice.id);

              await supabase.from('transactions').insert({
                business_id: invoice.business_id,
                invoice_id: invoice.id,
                kind: 'invoice',
                amount: amountPaise > 0 ? amountPaise / 100 : Number(invoice.total_amount),
                currency: 'INR',
                status: 'failed',
                method: paymentEntity?.method ? String(paymentEntity.method) : 'razorpay',
                description: `Invoice ${invoice.invoice_number} payment failed`,
                razorpay_order_id: orderId,
                razorpay_payment_id: paymentId,
                razorpay_event_id: eventId,
                recorded_at: new Date().toISOString(),
              });

              await logAudit({
                businessId: invoice.business_id,
                actorId: null,
                actorName: 'Razorpay Webhook',
                action: 'invoice.payment_failed',
                entityType: 'invoice',
                entityId: invoice.id,
                metadata: { invoice_number: invoice.invoice_number, payment_id: paymentId },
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

              await logAudit({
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

                await logAudit({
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

                await logAudit({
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

        res.status(200).json({ received: true });
      } catch (err) {
        console.error('[razorpay webhook] processing failed', err);
        res.status(500).json({ error: 'Failed to process webhook event.' });
      }
    }
  );

  // Standard JSON parser for all remaining routes
  app.use(express.json({ limit: '2mb' }));

  // ------------------------------------------------------------------
  // 2. Public config status & copyable Supabase SQL migration
  // ------------------------------------------------------------------
  app.get('/api/config-status', (_req, res) => {
    res.json(getConfigStatus());
  });

  app.get('/api/setup/schema-sql', (_req, res) => {
    const sqlPath = path.resolve(__dirname, 'supabase', 'schema.sql');
    if (!fs.existsSync(sqlPath)) {
      res.status(404).send('-- schema.sql not found');
      return;
    }
    res.type('text/plain').send(fs.readFileSync(sqlPath, 'utf8'));
  });

  app.get('/api/setup/verify', async (_req, res) => {
    if (!isSupabaseConfigured) {
      res.json({
        connected: false,
        reason: 'Add the required Supabase environment keys first.',
        missingTables: [],
        plansSeeded: false,
        rolesSeeded: false,
        storageBucketReady: false,
      });
      return;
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
      const supabase = getSupabaseAdmin();
      const missingTables: string[] = [];
      let firstTableError: { table: string; code?: string; message?: string; status?: number } | null = null;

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
        storageBucketReady = buckets.some((b) => b.id === STORAGE_BUCKET || b.name === STORAGE_BUCKET);
      }

      const rawUrl = process.env.SUPABASE_URL || '';
      const rawAnon = process.env.SUPABASE_ANON_KEY || '';
      const rawSrk = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

      let urlHasExtraPath = false;
      try {
        const u = new URL(rawUrl);
        urlHasExtraPath = u.pathname !== '/' && u.pathname !== '';
      } catch {
        urlHasExtraPath = false;
      }

      res.json({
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
          urlsMatch: rawUrl === (process.env.VITE_SUPABASE_URL || ''),
          anonKeysMatch: rawAnon === (process.env.VITE_SUPABASE_ANON_KEY || ''),
          serviceKeyMatchesAnon: rawSrk === rawAnon,
          storageError,
        },
      });
    } catch {
      res.json({
        connected: false,
        reason: 'Could not reach Supabase with the provided URL and service role key.',
        missingTables: [],
        plansSeeded: false,
        rolesSeeded: false,
        storageBucketReady: false,
      });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // 3. Workspace Bootstrap, Onboarding & Business Profile
  // ------------------------------------------------------------------
  app.get('/api/workspace/bootstrap', requireAuthUser, async (req: AuthedRequest, res) => {
    const supabase = getSupabaseAdmin();
    const authUser = req.authUser!;

    try {
      const [{ data: plans }, { data: profile }] = await Promise.all([
        supabase.from('plans').select('*').order('sort_order', { ascending: true }),
        supabase
          .from('users')
          .select('id, business_id, role_id, full_name, email, phone, status, is_platform_admin, created_at')
          .eq('id', authUser.id)
          .maybeSingle(),
      ]);

      if (!profile) {
        res.json({
          needsOnboarding: true,
          configStatus: getConfigStatus(),
          user: null,
          business: null,
          role: null,
          plan: null,
          subscription: null,
          usage: { usersCount: 0, contactsCount: 0 },
          plans: plans || [],
          isAdmin: ADMIN_EMAIL.length > 0 && authUser.email === ADMIN_EMAIL,
        });
        return;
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
        (ADMIN_EMAIL.length > 0 && authUser.email === ADMIN_EMAIL);

      res.json({
        needsOnboarding: false,
        configStatus: getConfigStatus(),
        user: profile,
        business,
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
      res.status(500).json({ error: dbErrorMessage('Failed to load workspace.', err) });
    }
  });

  app.post('/api/workspace/onboard', requireAuthUser, async (req: AuthedRequest, res) => {
    const parsed = onboardSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide valid onboarding details.' });
      return;
    }

    const supabase = getSupabaseAdmin();
    const authUser = req.authUser!;

    try {
      const { data: existing } = await supabase
        .from('users')
        .select('id')
        .eq('id', authUser.id)
        .maybeSingle();

      if (existing) {
        res.status(409).json({ error: 'Your account is already linked to a business workspace.' });
        return;
      }

      // Option A: Joining via invite token
      if (parsed.data.inviteToken) {
        const tokenHash = crypto
          .createHash('sha256')
          .update(parsed.data.inviteToken)
          .digest('hex');

        const { data: invite } = await supabase
          .from('team_invites')
          .select('*')
          .eq('token_hash', tokenHash)
          .is('accepted_at', null)
          .gt('expires_at', new Date().toISOString())
          .maybeSingle();

        if (!invite) {
          res.status(400).json({ error: 'Invitation token is invalid or expired.' });
          return;
        }

        if (invite.email.toLowerCase() !== authUser.email) {
          res.status(403).json({ error: 'Sign in with the invited email address to accept this invite.' });
          return;
        }

        const { error: userErr } = await supabase.from('users').insert({
          id: authUser.id,
          business_id: invite.business_id,
          role_id: invite.role_id,
          full_name: parsed.data.fullName,
          email: authUser.email,
          phone: sanitizeNullable(parsed.data.phone),
          status: 'active',
          is_platform_admin: ADMIN_EMAIL.length > 0 && authUser.email === ADMIN_EMAIL,
        });

        if (userErr) {
          res.status(500).json({ error: dbErrorMessage('Failed to join workspace.', userErr) });
          return;
        }

        await supabase
          .from('team_invites')
          .update({ accepted_at: new Date().toISOString() })
          .eq('id', invite.id);

        await logAudit({
          businessId: invite.business_id,
          actorId: authUser.id,
          actorName: parsed.data.fullName,
          action: 'team.invite_accepted',
          entityType: 'user',
          entityId: authUser.id,
          metadata: { email: authUser.email },
        });

        res.status(201).json({ joined: true });
        return;
      }

      // Option B: Creating a brand-new EMPTY workspace (zero sample data)
      if (!parsed.data.businessName) {
        res.status(400).json({ error: 'Business name is required.' });
        return;
      }

      const [{ data: freePlan }, { data: ownerRole }] = await Promise.all([
        supabase.from('plans').select('id').eq('slug', 'free').single(),
        supabase.from('roles').select('id').is('business_id', null).eq('name', 'Owner').single(),
      ]);

      if (!freePlan || !ownerRole) {
        res.status(500).json({
          error: 'Database tables are missing default plans/roles. Run supabase/schema.sql first.',
        });
        return;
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
          plan_id: freePlan.id,
        })
        .select('*')
        .single();

      if (bizErr || !business) {
        res.status(500).json({ error: dbErrorMessage('Failed to create business workspace.', bizErr) });
        return;
      }

      const { error: userErr } = await supabase.from('users').insert({
        id: authUser.id,
        business_id: business.id,
        role_id: ownerRole.id,
        full_name: parsed.data.fullName,
        email: authUser.email,
        phone: sanitizeNullable(parsed.data.phone),
        status: 'active',
        is_platform_admin: ADMIN_EMAIL.length > 0 && authUser.email === ADMIN_EMAIL,
      });

      if (userErr) {
        await supabase.from('businesses').delete().eq('id', business.id);
        res.status(500).json({ error: dbErrorMessage('Failed to initialize workspace owner.', userErr) });
        return;
      }

      await supabase.from('subscriptions').insert({
        business_id: business.id,
        plan_id: freePlan.id,
        status: 'active',
        current_period_start: new Date().toISOString(),
      });

      await logAudit({
        businessId: business.id,
        actorId: authUser.id,
        actorName: parsed.data.fullName,
        action: 'workspace.created',
        entityType: 'business',
        entityId: business.id,
        metadata: { business_name: business.name, plan: 'free' },
      });

      res.status(201).json({ business });
    } catch (err) {
      res.status(500).json({ error: dbErrorMessage('Failed to complete onboarding.', err) });
    }
  });

  app.patch(
    '/api/workspace/business',
    requireAuthUser,
    requireWorkspace,
    requirePermission('billing_manage'),
    async (req: AuthedRequest, res) => {
      const parsed = businessUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid business details.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data, error } = await supabase
        .from('businesses')
        .update({
          name: parsed.data.name,
          gstin: sanitizeNullable(parsed.data.gstin),
          address: sanitizeNullable(parsed.data.address),
          phone: sanitizeNullable(parsed.data.phone),
          email: sanitizeNullable(parsed.data.email),
          updated_at: new Date().toISOString(),
        })
        .eq('id', ws.businessId)
        .select('*')
        .single();

      if (error) {
        res.status(500).json({ error: dbErrorMessage('Failed to update business profile.', error) });
        return;
      }

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'workspace.updated',
        entityType: 'business',
        entityId: ws.businessId,
        metadata: { name: data.name },
      });

      res.json({ business: data });
    }
  );

  // ------------------------------------------------------------------
  // 4. Dashboard & Analytics
  // ------------------------------------------------------------------
  app.get(
    '/api/analytics/summary',
    requireAuthUser,
    requireWorkspace,
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;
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

        res.json({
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
        res.status(500).json({ error: dbErrorMessage('Failed to load dashboard metrics.', err) });
      }
    }
  );

  app.get(
    '/api/analytics/detailed',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('analytics', 'Business'),
    requirePermission('analytics_read'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      try {
        const [{ data: transactions }, { data: invoices }, { data: contacts }, { data: tasks }, { data: members }] =
          await Promise.all([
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

        // Monthly sales trend across last 6 months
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
          const matched = allContacts.filter((c) => c.stage === stage);
          return {
            stage: stage.charAt(0).toUpperCase() + stage.slice(1),
            count: matched.length,
            value: matched.reduce((s, c) => s + Number(c.deal_value || 0), 0),
          };
        });

        const wonContacts = allContacts.filter((c) => c.stage === 'won');
        const conversionRate =
          allContacts.length > 0 ? Math.round((wonContacts.length / allContacts.length) * 1000) / 10 : 0;
        const avgDealValue =
          wonContacts.length > 0
            ? Math.round(
                (wonContacts.reduce((s, c) => s + Number(c.deal_value || 0), 0) / wonContacts.length) *
                  100
              ) / 100
            : 0;

        const allTasks = tasks || [];
        const teamPerformance = (members || []).map((member) => {
          const memberContacts = allContacts.filter((c) => c.owner_id === member.id);
          const memberTasks = allTasks.filter((t) => t.assignee_id === member.id);
          return {
            userId: member.id,
            name: member.full_name,
            leadsCount: memberContacts.length,
            wonCount: memberContacts.filter((c) => c.stage === 'won').length,
            tasksCompleted: memberTasks.filter((t) => t.status === 'done').length,
            tasksTotal: memberTasks.length,
          };
        });

        res.json({
          salesTrends: Array.from(buckets.values()),
          stageFunnel,
          conversionRate,
          avgDealValue,
          teamPerformance,
        });
      } catch (err) {
        res.status(500).json({ error: dbErrorMessage('Failed to compute analytics.', err) });
      }
    }
  );

  // ------------------------------------------------------------------
  // 5. CRM: Contacts & Interactions (Server-enforced contact limit)
  // ------------------------------------------------------------------
  app.get(
    '/api/contacts',
    requireAuthUser,
    requireWorkspace,
    requirePermission('crm_read'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;
      const search = String(req.query.search || '').trim();
      const stage = String(req.query.stage || '').trim();
      const type = String(req.query.type || '').trim();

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
        res.status(500).json({ error: dbErrorMessage('Failed to load contacts.', error) });
        return;
      }
      res.json({ contacts: data || [] });
    }
  );

  app.post(
    '/api/contacts',
    requireAuthUser,
    requireWorkspace,
    requirePermission('crm_write'),
    async (req: AuthedRequest, res) => {
      const parsed = contactCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please check the contact fields and try again.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      // Server-side plan contact quota enforcement
      if (ws.plan.max_contacts !== null) {
        const { count } = await supabase
          .from('contacts')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', ws.businessId);

        if ((count ?? 0) >= ws.plan.max_contacts) {
          res.status(403).json({
            error: `Contact limit reached (${ws.plan.max_contacts} on ${ws.plan.name}). Upgrade your plan to add more contacts.`,
            code: 'PLAN_LIMIT_CONTACTS',
          });
          return;
        }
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
          owner_id: sanitizeNullable(parsed.data.owner_id) || ws.user.id,
          notes: sanitizeNullable(parsed.data.notes),
          source: sanitizeNullable(parsed.data.source),
        })
        .select('*')
        .single();

      if (error || !data) {
        res.status(500).json({ error: dbErrorMessage('Failed to create contact.', error) });
        return;
      }

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'contact.created',
        entityType: 'contact',
        entityId: data.id,
        metadata: { name: data.name, type: data.type, stage: data.stage },
      });

      res.status(201).json({ contact: data });
    }
  );

  app.patch(
    '/api/contacts/:id',
    requireAuthUser,
    requireWorkspace,
    requirePermission('crm_write'),
    async (req: AuthedRequest, res) => {
      const parsed = contactUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid contact update.' });
        return;
      }
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: existing } = await supabase
        .from('contacts')
        .select('id, stage, name')
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .maybeSingle();

      if (!existing) {
        res.status(404).json({ error: 'Contact not found.' });
        return;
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
      if (parsed.data.owner_id !== undefined) updates.owner_id = sanitizeNullable(parsed.data.owner_id);
      if (parsed.data.notes !== undefined) updates.notes = sanitizeNullable(parsed.data.notes);
      if (parsed.data.source !== undefined) updates.source = sanitizeNullable(parsed.data.source);

      const { data, error } = await supabase
        .from('contacts')
        .update(updates)
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .select('*')
        .single();

      if (error || !data) {
        res.status(500).json({ error: dbErrorMessage('Failed to update contact.', error) });
        return;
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

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'contact.updated',
        entityType: 'contact',
        entityId: data.id,
        metadata: { name: data.name, stage: data.stage },
      });

      res.json({ contact: data });
    }
  );

  app.delete(
    '/api/contacts/:id',
    requireAuthUser,
    requireWorkspace,
    requirePermission('crm_write'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: existing } = await supabase
        .from('contacts')
        .select('id, name')
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .maybeSingle();

      if (!existing) {
        res.status(404).json({ error: 'Contact not found.' });
        return;
      }

      const { error } = await supabase
        .from('contacts')
        .delete()
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId);

      if (error) {
        res.status(500).json({ error: dbErrorMessage('Failed to delete contact.', error) });
        return;
      }

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'contact.deleted',
        entityType: 'contact',
        entityId: req.params.id,
        metadata: { name: existing.name },
      });

      res.status(204).end();
    }
  );

  app.get(
    '/api/contacts/:id/interactions',
    requireAuthUser,
    requireWorkspace,
    requirePermission('crm_read'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data, error } = await supabase
        .from('interactions')
        .select('*, author:users(full_name)')
        .eq('business_id', ws.businessId)
        .eq('contact_id', req.params.id)
        .order('occurred_at', { ascending: false });

      if (error) {
        res.status(500).json({ error: dbErrorMessage('Failed to load contact history.', error) });
        return;
      }

      const formatted = (data || []).map((row) => ({
        ...row,
        author_name: (row as { author?: { full_name?: string } | null }).author?.full_name || 'System',
      }));

      res.json({ interactions: formatted });
    }
  );

  app.post(
    '/api/contacts/:id/interactions',
    requireAuthUser,
    requireWorkspace,
    requirePermission('crm_write'),
    async (req: AuthedRequest, res) => {
      const parsed = interactionCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a valid interaction summary.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: contact } = await supabase
        .from('contacts')
        .select('id')
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .maybeSingle();

      if (!contact) {
        res.status(404).json({ error: 'Contact not found.' });
        return;
      }

      const { data, error } = await supabase
        .from('interactions')
        .insert({
          business_id: ws.businessId,
          contact_id: req.params.id,
          author_id: ws.user.id,
          channel: parsed.data.channel,
          summary: parsed.data.summary,
          occurred_at: parsed.data.occurred_at || new Date().toISOString(),
        })
        .select('*')
        .single();

      if (error || !data) {
        res.status(500).json({ error: dbErrorMessage('Failed to save interaction.', error) });
        return;
      }

      res.status(201).json({
        interaction: { ...data, author_name: ws.user.full_name },
      });
    }
  );

  // ------------------------------------------------------------------
  // 6. Tasks & Reminders (Plan-gated to Starter+)
  // ------------------------------------------------------------------
  app.get(
    '/api/tasks',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('tasks', 'Starter'),
    requirePermission('tasks_read'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;
      const status = String(req.query.status || '').trim();
      const priority = String(req.query.priority || '').trim();

      let query = supabase
        .from('tasks')
        .select('*')
        .eq('business_id', ws.businessId)
        .order('due_at', { ascending: true, nullsFirst: false });

      if (status && status !== 'all') query = query.eq('status', status);
      if (priority && priority !== 'all') query = query.eq('priority', priority);

      const { data, error } = await query;
      if (error) {
        res.status(500).json({ error: dbErrorMessage('Failed to load tasks.', error) });
        return;
      }
      res.json({ tasks: data || [] });
    }
  );

  app.post(
    '/api/tasks',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('tasks', 'Starter'),
    requirePermission('tasks_write'),
    async (req: AuthedRequest, res) => {
      const parsed = taskCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide a valid task title and details.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;
      const assigneeId = sanitizeNullable(parsed.data.assignee_id) || ws.user.id;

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
          emailReminderStatus = await sendEmailNotification({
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
          contact_id: sanitizeNullable(parsed.data.contact_id),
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
        res.status(500).json({ error: dbErrorMessage('Failed to create task.', error) });
        return;
      }

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'task.created',
        entityType: 'task',
        entityId: data.id,
        metadata: { title: data.title, priority: data.priority },
      });

      res.status(201).json({ task: data });
    }
  );

  app.patch(
    '/api/tasks/:id',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('tasks', 'Starter'),
    requirePermission('tasks_write'),
    async (req: AuthedRequest, res) => {
      const parsed = taskUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid task update.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (parsed.data.title !== undefined) updates.title = parsed.data.title;
      if (parsed.data.description !== undefined)
        updates.description = sanitizeNullable(parsed.data.description);
      if (parsed.data.contact_id !== undefined)
        updates.contact_id = sanitizeNullable(parsed.data.contact_id);
      if (parsed.data.assignee_id !== undefined)
        updates.assignee_id = sanitizeNullable(parsed.data.assignee_id);
      if (parsed.data.priority !== undefined) updates.priority = parsed.data.priority;
      if (parsed.data.status !== undefined) updates.status = parsed.data.status;
      if (parsed.data.due_at !== undefined) updates.due_at = sanitizeNullable(parsed.data.due_at);
      if (parsed.data.remind_in_app !== undefined) updates.remind_in_app = parsed.data.remind_in_app;
      if (parsed.data.remind_email !== undefined) updates.remind_email = parsed.data.remind_email;

      const { data, error } = await supabase
        .from('tasks')
        .update(updates)
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .select('*')
        .single();

      if (error || !data) {
        res.status(500).json({ error: dbErrorMessage('Failed to update task.', error) });
        return;
      }

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'task.updated',
        entityType: 'task',
        entityId: data.id,
        metadata: { title: data.title, status: data.status },
      });

      res.json({ task: data });
    }
  );

  app.delete(
    '/api/tasks/:id',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('tasks', 'Starter'),
    requirePermission('tasks_write'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { error } = await supabase
        .from('tasks')
        .delete()
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId);

      if (error) {
        res.status(500).json({ error: dbErrorMessage('Failed to delete task.', error) });
        return;
      }

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'task.deleted',
        entityType: 'task',
        entityId: req.params.id,
      });

      res.status(204).end();
    }
  );

  app.get('/api/reminders', requireAuthUser, requireWorkspace, async (req: AuthedRequest, res) => {
    const supabase = getSupabaseAdmin();
    const ws = req.workspace!;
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
      res.status(500).json({ error: dbErrorMessage('Failed to load reminders.', error) });
      return;
    }
    res.json({ reminders: data || [] });
  });

  app.post(
    '/api/tasks/:id/send-reminder',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('tasks', 'Starter'),
    requirePermission('tasks_write'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: task } = await supabase
        .from('tasks')
        .select('*')
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .maybeSingle();

      if (!task) {
        res.status(404).json({ error: 'Task not found.' });
        return;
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
          status = await sendEmailNotification({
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
        .eq('id', task.id);

      res.json({ status });
    }
  );

  // ------------------------------------------------------------------
  // 7. Team, Invites, Roles & Custom Permissions + Audit Log
  // ------------------------------------------------------------------
  app.get(
    '/api/team',
    requireAuthUser,
    requireWorkspace,
    requirePermission('team_read'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const [{ data: members }, { data: invites }, { data: roles }] = await Promise.all([
        supabase
          .from('users')
          .select('id, business_id, role_id, full_name, email, phone, status, is_platform_admin, created_at, role:roles(*)')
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

      res.json({
        members: members || [],
        invites: invites || [],
        roles: roles || [],
      });
    }
  );

  app.post(
    '/api/team/invites',
    requireAuthUser,
    requireWorkspace,
    requirePermission('team_manage'),
    async (req: AuthedRequest, res) => {
      const parsed = inviteCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a valid email address and role.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      // Server-side plan seat limit check (active users + pending invites)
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
          res.status(403).json({
            error: `User limit reached (${ws.plan.max_users} on ${ws.plan.name}). Upgrade your plan to invite more teammates.`,
            code: 'PLAN_LIMIT_USERS',
          });
          return;
        }
      }

      const { data: role } = await supabase
        .from('roles')
        .select('id, name, business_id')
        .eq('id', parsed.data.role_id)
        .maybeSingle();

      if (!role || (role.business_id !== null && role.business_id !== ws.businessId)) {
        res.status(400).json({ error: 'Selected role does not belong to this workspace.' });
        return;
      }

      const rawToken = crypto.randomBytes(24).toString('base64url');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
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
        res.status(500).json({ error: dbErrorMessage('Failed to create invitation.', error) });
        return;
      }

      const emailStatus = await sendEmailNotification({
        to: parsed.data.email,
        subject: `You are invited to join Ordo`,
        text: `You have been invited as ${role.name}. Open the app and enter invite token: ${rawToken}`,
      });

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'team.invite_created',
        entityType: 'team_invite',
        entityId: invite.id,
        metadata: { email: invite.email, role: role.name },
      });

      res.status(201).json({ invite: { ...invite, role }, inviteToken: rawToken, emailStatus });
    }
  );

  app.delete(
    '/api/team/invites/:id',
    requireAuthUser,
    requireWorkspace,
    requirePermission('team_manage'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      await supabase
        .from('team_invites')
        .delete()
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId);

      res.status(204).end();
    }
  );

  app.patch(
    '/api/team/members/:id',
    requireAuthUser,
    requireWorkspace,
    requirePermission('team_manage'),
    async (req: AuthedRequest, res) => {
      const parsed = memberUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid member update.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (parsed.data.role_id !== undefined) updates.role_id = parsed.data.role_id;
      if (parsed.data.status !== undefined) updates.status = parsed.data.status;
      if (parsed.data.full_name !== undefined) updates.full_name = parsed.data.full_name;

      const { data, error } = await supabase
        .from('users')
        .update(updates)
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .select('id, business_id, role_id, full_name, email, phone, status, is_platform_admin, created_at')
        .single();

      if (error || !data) {
        res.status(500).json({ error: dbErrorMessage('Failed to update member.', error) });
        return;
      }

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'team.member_updated',
        entityType: 'user',
        entityId: data.id,
        metadata: { status: data.status, role_id: data.role_id },
      });

      res.json({ member: data });
    }
  );

  app.post(
    '/api/roles',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('custom_permissions', 'Business'),
    requirePermission('team_manage'),
    async (req: AuthedRequest, res) => {
      const parsed = roleCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid custom role details.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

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
        res.status(500).json({ error: dbErrorMessage('Failed to create custom role.', error) });
        return;
      }

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'role.created',
        entityType: 'role',
        entityId: data.id,
        metadata: { name: data.name },
      });

      res.status(201).json({ role: data });
    }
  );

  app.patch(
    '/api/roles/:id',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('custom_permissions', 'Business'),
    requirePermission('team_manage'),
    async (req: AuthedRequest, res) => {
      const parsed = roleCreateSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid role update.' });
        return;
      }
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: existing } = await supabase
        .from('roles')
        .select('id, business_id, is_system')
        .eq('id', req.params.id)
        .maybeSingle();

      if (!existing || existing.is_system || existing.business_id !== ws.businessId) {
        res.status(403).json({ error: 'System roles cannot be edited. Create a custom role instead.' });
        return;
      }

      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (parsed.data.name !== undefined) updates.name = parsed.data.name;
      if (parsed.data.description !== undefined) updates.description = parsed.data.description;
      if (parsed.data.permissions !== undefined) updates.permissions = parsed.data.permissions;

      const { data, error } = await supabase
        .from('roles')
        .update(updates)
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .select('*')
        .single();

      if (error || !data) {
        res.status(500).json({ error: dbErrorMessage('Failed to update role.', error) });
        return;
      }

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'role.updated',
        entityType: 'role',
        entityId: data.id,
        metadata: { name: data.name },
      });

      res.json({ role: data });
    }
  );

  app.get(
    '/api/audit',
    requireAuthUser,
    requireWorkspace,
    requirePermission('audit_read'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .eq('business_id', ws.businessId)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) {
        res.status(500).json({ error: dbErrorMessage('Failed to load audit log.', error) });
        return;
      }
      res.json({ logs: data || [] });
    }
  );

  // ------------------------------------------------------------------
  // 8. Invoices, Storage Attachments, Transactions & Razorpay Checkout
  // ------------------------------------------------------------------
  app.get(
    '/api/invoices',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('invoices', 'Starter'),
    requirePermission('invoices_read'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;
      const status = String(req.query.status || '').trim();

      let query = supabase
        .from('invoices')
        .select('*')
        .eq('business_id', ws.businessId)
        .order('created_at', { ascending: false });

      if (status && status !== 'all') query = query.eq('status', status);

      const { data, error } = await query;
      if (error) {
        res.status(500).json({ error: dbErrorMessage('Failed to load invoices.', error) });
        return;
      }
      res.json({ invoices: data || [] });
    }
  );

  app.post(
    '/api/invoices',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('invoices', 'Starter'),
    requirePermission('invoices_write'),
    async (req: AuthedRequest, res) => {
      const parsed = invoiceCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please complete all required invoice fields.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      // Always recalculate totals on the server — never trust client totals
      const totals = computeServerInvoiceTotals(
        parsed.data.items,
        parsed.data.gst_enabled,
        parsed.data.gst_type
      );

      const { data, error } = await supabase
        .from('invoices')
        .insert({
          business_id: ws.businessId,
          contact_id: sanitizeNullable(parsed.data.contact_id),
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
        const msg =
          error && 'code' in error && error.code === '23505'
            ? 'Invoice number already exists in this workspace.'
            : dbErrorMessage('Failed to create invoice.', error);
        res.status(error && 'code' in error && error.code === '23505' ? 409 : 500).json({ error: msg });
        return;
      }

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'invoice.created',
        entityType: 'invoice',
        entityId: data.id,
        metadata: { invoice_number: data.invoice_number, total_amount: data.total_amount },
      });

      res.status(201).json({ invoice: data });
    }
  );

  app.post(
    '/api/invoices/:id/attachment',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('invoices', 'Starter'),
    requirePermission('invoices_write'),
    upload.single('file'),
    async (req: AuthedRequest, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Select a PDF or image file to upload.' });
        return;
      }
      if (!ALLOWED_UPLOAD_MIMES.has(req.file.mimetype)) {
        res.status(400).json({ error: 'Only PDF, PNG, JPEG, and WebP files are allowed.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: invoice } = await supabase
        .from('invoices')
        .select('id, invoice_number')
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .maybeSingle();

      if (!invoice) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }

      const safeFileName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
      const storagePath = `${ws.businessId}/invoices/${invoice.id}/${Date.now()}_${safeFileName}`;

      const { error: uploadErr } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: true,
        });

      if (uploadErr) {
        res.status(500).json({ error: dbErrorMessage('Failed to upload file to storage.', uploadErr) });
        return;
      }

      await supabase
        .from('invoices')
        .update({
          attachment_path: storagePath,
          attachment_name: req.file.originalname.slice(0, 120),
          updated_at: new Date().toISOString(),
        })
        .eq('id', invoice.id)
        .eq('business_id', ws.businessId);

      res.json({ attachment_path: storagePath, attachment_name: req.file.originalname });
    }
  );

  app.get(
    '/api/invoices/:id/attachment-url',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('invoices', 'Starter'),
    requirePermission('invoices_read'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: invoice } = await supabase
        .from('invoices')
        .select('attachment_path')
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .maybeSingle();

      if (!invoice?.attachment_path) {
        res.status(404).json({ error: 'No attachment found for this invoice.' });
        return;
      }

      const { data, error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(invoice.attachment_path, 60);

      if (error || !data?.signedUrl) {
        res.status(500).json({ error: 'Failed to generate download URL.' });
        return;
      }

      res.json({ url: data.signedUrl });
    }
  );

  app.post(
    '/api/invoices/:id/create-razorpay-order',
    requireAuthUser,
    requireWorkspace,
    requirePlanFeature('invoices', 'Starter'),
    requirePermission('invoices_read'),
    async (req: AuthedRequest, res) => {
      if (!isRazorpayConfigured) {
        res.status(503).json({
          error: 'Razorpay test keys (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured on the server.',
          code: 'RAZORPAY_NOT_CONFIGURED',
        });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: invoice } = await supabase
        .from('invoices')
        .select('*')
        .eq('id', req.params.id)
        .eq('business_id', ws.businessId)
        .maybeSingle();

      if (!invoice) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }
      if (invoice.status === 'paid') {
        res.status(400).json({ error: 'Invoice is already paid.' });
        return;
      }

      const amountPaise = Math.round(Number(invoice.total_amount) * 100);
      if (amountPaise < 100) {
        res.status(400).json({ error: 'Invoice amount must be at least ₹1.00 for Razorpay checkout.' });
        return;
      }

      try {
        const rzp = getRazorpay();
        const order = await rzp.orders.create({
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

        res.json({
          keyId: RAZORPAY_KEY_ID,
          orderId: order.id,
          amount: order.amount,
          currency: order.currency,
          invoiceNumber: invoice.invoice_number,
        });
      } catch (err) {
        res.status(502).json({ error: dbErrorMessage('Unable to create Razorpay order.', err) });
      }
    }
  );

  app.get(
    '/api/transactions',
    requireAuthUser,
    requireWorkspace,
    requirePermission('invoices_read'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;
      const status = String(req.query.status || '').trim();

      let query = supabase
        .from('transactions')
        .select('*')
        .eq('business_id', ws.businessId)
        .order('recorded_at', { ascending: false });

      if (status && status !== 'all') query = query.eq('status', status);

      const { data, error } = await query;
      if (error) {
        res.status(500).json({ error: dbErrorMessage('Failed to load transactions.', error) });
        return;
      }
      res.json({ transactions: data || [] });
    }
  );

  // ------------------------------------------------------------------
  // 9. Plans, Admin Pricing & Razorpay Subscriptions
  // ------------------------------------------------------------------
  app.get('/api/plans', requireAuthUser, async (_req, res) => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('plans')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) {
      res.status(500).json({ error: dbErrorMessage('Failed to load plans.', error) });
      return;
    }
    res.json({ plans: data || [] });
  });

  app.patch(
    '/api/admin/plans/:id',
    requireAuthUser,
    requireWorkspace,
    async (req: AuthedRequest, res) => {
      if (!req.workspace!.isAdmin) {
        res.status(403).json({ error: 'Only platform admins can edit plan pricing and limits.' });
        return;
      }
      const parsed = planAdminUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid plan configuration values.' });
        return;
      }

      const supabase = getSupabaseAdmin();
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
        .eq('id', req.params.id)
        .select('*')
        .single();

      if (error || !data) {
        res.status(500).json({ error: dbErrorMessage('Failed to update plan.', error) });
        return;
      }

      await logAudit({
        businessId: req.workspace!.businessId,
        actorId: req.workspace!.user.id,
        actorName: req.workspace!.user.full_name,
        action: 'admin.plan_updated',
        entityType: 'plan',
        entityId: data.id,
        metadata: { slug: data.slug, price_inr_monthly: data.price_inr_monthly },
      });

      res.json({ plan: data });
    }
  );

  app.post(
    '/api/billing/subscribe',
    requireAuthUser,
    requireWorkspace,
    requirePermission('billing_manage'),
    async (req: AuthedRequest, res) => {
      const planId = String(req.body?.planId || '').trim();
      if (!planId) {
        res.status(400).json({ error: 'Select a subscription plan.' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: targetPlan } = await supabase
        .from('plans')
        .select('*')
        .eq('id', planId)
        .maybeSingle();

      if (!targetPlan) {
        res.status(404).json({ error: 'Plan not found.' });
        return;
      }

      // Free downgrade does not need Razorpay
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

        await logAudit({
          businessId: ws.businessId,
          actorId: ws.user.id,
          actorName: ws.user.full_name,
          action: 'subscription.changed_to_free',
          entityType: 'subscription',
          entityId: sub?.id || null,
          metadata: { plan: targetPlan.slug },
        });

        res.json({ immediate: true, subscription: sub });
        return;
      }

      if (!isRazorpayConfigured) {
        res.status(503).json({
          error: 'Razorpay test keys are not configured on the server.',
          code: 'RAZORPAY_NOT_CONFIGURED',
        });
        return;
      }

      if (!targetPlan.razorpay_plan_id) {
        res.status(400).json({
          error: `Add a Razorpay Plan ID for "${targetPlan.name}" in the Admin Plan Editor before subscribing.`,
          code: 'RAZORPAY_PLAN_ID_MISSING',
        });
        return;
      }

      try {
        const rzp = getRazorpay();
        const rzpSub = await rzp.subscriptions.create({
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

        await logAudit({
          businessId: ws.businessId,
          actorId: ws.user.id,
          actorName: ws.user.full_name,
          action: 'subscription.checkout_started',
          entityType: 'subscription',
          entityId: sub?.id || null,
          metadata: { plan: targetPlan.slug, razorpay_subscription_id: rzpSub.id },
        });

        res.json({
          immediate: false,
          keyId: RAZORPAY_KEY_ID,
          subscriptionId: rzpSub.id,
          planName: targetPlan.name,
          subscription: sub,
        });
      } catch (err) {
        res.status(502).json({ error: dbErrorMessage('Unable to start Razorpay subscription.', err) });
      }
    }
  );

  app.post(
    '/api/billing/cancel',
    requireAuthUser,
    requireWorkspace,
    requirePermission('billing_manage'),
    async (req: AuthedRequest, res) => {
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: activeSub } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('business_id', ws.businessId)
        .in('status', ['active', 'pending'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!activeSub) {
        res.status(404).json({ error: 'No active subscription to cancel.' });
        return;
      }

      if (activeSub.razorpay_subscription_id && isRazorpayConfigured) {
        try {
          const rzp = getRazorpay();
          await rzp.subscriptions.cancel(activeSub.razorpay_subscription_id, true);
        } catch (err) {
          res.status(502).json({ error: dbErrorMessage('Failed to cancel subscription with Razorpay.', err) });
          return;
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

      await logAudit({
        businessId: ws.businessId,
        actorId: ws.user.id,
        actorName: ws.user.full_name,
        action: 'subscription.cancel_requested',
        entityType: 'subscription',
        entityId: activeSub.id,
      });

      res.json({ subscription: updated });
    }
  );

  // ------------------------------------------------------------------
  // 10. Server-Side CSV / Excel Exports (Formula-Injection Safe)
  // ------------------------------------------------------------------
  app.get(
    '/api/exports/contacts',
    requireAuthUser,
    requireWorkspace,
    requirePermission('exports_download'),
    async (req: AuthedRequest, res) => {
      const format = String(req.query.format || 'csv').toLowerCase();
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: contacts, error } = await supabase
        .from('contacts')
        .select('*')
        .eq('business_id', ws.businessId)
        .order('created_at', { ascending: false });

      if (error) {
        res.status(500).json({ error: dbErrorMessage('Failed to export contacts.', error) });
        return;
      }

      const rows = (contacts || []).map((c) => ({
        Name: c.name,
        Type: c.type,
        Company: c.company || '',
        Email: c.email || '',
        Phone: c.phone || '',
        GSTIN: c.gstin || '',
        Stage: c.stage,
        'Deal Value (INR)': Number(c.deal_value || 0),
        Source: c.source || '',
        Notes: c.notes || '',
        Created: c.created_at,
      }));

      if (format === 'xlsx') {
        const safeRows = rows.map((r) =>
          Object.fromEntries(Object.entries(r).map(([k, v]) => [k, xlsxSafeCell(v)]))
        );
        const wb = XLSX.utils.book_new();
        const wsSheet = XLSX.utils.json_to_sheet(safeRows);
        XLSX.utils.book_append_sheet(wb, wsSheet, 'Contacts');
        const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        res
          .setHeader(
            'Content-Type',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          )
          .setHeader('Content-Disposition', 'attachment; filename="ordo-contacts.xlsx"')
          .send(buffer);
        return;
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
      res
        .setHeader('Content-Type', 'text/csv; charset=utf-8')
        .setHeader('Content-Disposition', 'attachment; filename="ordo-contacts.csv"')
        .send(lines.join('\n'));
    }
  );

  app.get(
    '/api/exports/transactions',
    requireAuthUser,
    requireWorkspace,
    requirePermission('exports_download'),
    async (req: AuthedRequest, res) => {
      const format = String(req.query.format || 'csv').toLowerCase();
      const supabase = getSupabaseAdmin();
      const ws = req.workspace!;

      const { data: txs, error } = await supabase
        .from('transactions')
        .select('*')
        .eq('business_id', ws.businessId)
        .order('recorded_at', { ascending: false });

      if (error) {
        res.status(500).json({ error: dbErrorMessage('Failed to export transactions.', error) });
        return;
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

      if (format === 'xlsx') {
        const safeRows = rows.map((r) =>
          Object.fromEntries(Object.entries(r).map(([k, v]) => [k, xlsxSafeCell(v)]))
        );
        const wb = XLSX.utils.book_new();
        const wsSheet = XLSX.utils.json_to_sheet(safeRows);
        XLSX.utils.book_append_sheet(wb, wsSheet, 'Transactions');
        const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        res
          .setHeader(
            'Content-Type',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          )
          .setHeader('Content-Disposition', 'attachment; filename="ordo-transactions.xlsx"')
          .send(buffer);
        return;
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
      res
        .setHeader('Content-Type', 'text/csv; charset=utf-8')
        .setHeader('Content-Disposition', 'attachment; filename="ordo-transactions.csv"')
        .send(lines.join('\n'));
    }
  );

  // ------------------------------------------------------------------
  // 11. Vite Dev Middleware / Production Static Assets
  // ------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    // Serve a WebSocket-free /@vite/client shim so disabled HMR never throws
    // "WebSocket closed without opened." behind the preview proxy.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const idx = url.indexOf('?');
  const path = idx === -1 ? url : url.slice(0, idx);
  const query = idx === -1 ? '' : url.slice(idx + 1);
  return path + '?' + queryToInject + (query ? '&' + query : '');
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ordo server running on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start Ordo server:', err);
  process.exit(1);
});
