import { z } from 'zod';

const invoicePrefixSchema = z
  .string()
  .trim()
  .min(1)
  .max(12)
  .regex(/^[A-Za-z0-9/-]+$/, 'Prefix may only contain letters, numbers, hyphens, or slashes.');

export const onboardSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  businessName: z.string().trim().min(2).max(160).optional(),
  gstin: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(400).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  invoice_prefix: invoicePrefixSchema.optional(),
  invoice_include_year: z.boolean().optional(),
  invoice_next_number: z.coerce.number().int().min(1).max(9999999).optional(),
  inviteToken: z.string().trim().min(10).max(200).optional().nullable(),
});

export const businessUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  gstin: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(400).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().max(180).optional().nullable().or(z.literal('')),
  invoice_prefix: invoicePrefixSchema.optional(),
  invoice_include_year: z.boolean().optional(),
  invoice_next_number: z.coerce.number().int().min(1).max(9999999).optional(),
});

export const contactCreateSchema = z.object({
  type: z.enum(['lead', 'customer']).default('lead'),
  name: z.string().trim().min(1).max(160),
  company: z.string().trim().max(160).optional().nullable(),
  email: z.string().trim().email().max(180).optional().nullable().or(z.literal('')),
  phone: z.string().trim().max(30).optional().nullable(),
  gstin: z.string().trim().max(20).optional().nullable(),
  stage: z.enum(['new', 'contacted', 'qualified', 'proposal', 'won', 'lost']).default('new'),
  deal_value: z.coerce.number().min(0).max(999999999).default(0),
  owner_id: z.string().uuid().optional().nullable().or(z.literal('')),
  notes: z.string().trim().max(2000).optional().nullable(),
  source: z.string().trim().max(120).optional().nullable(),
});

export const contactUpdateSchema = contactCreateSchema.partial();

export const interactionCreateSchema = z.object({
  channel: z.enum(['call', 'email', 'meeting', 'note', 'status_change']).default('note'),
  summary: z.string().trim().min(1).max(2000),
  occurred_at: z.string().datetime().optional(),
});

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  contact_id: z.string().uuid().optional().nullable().or(z.literal('')),
  assignee_id: z.string().uuid().optional().nullable().or(z.literal('')),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  status: z.enum(['todo', 'in_progress', 'done']).default('todo'),
  due_at: z.string().optional().nullable(),
  remind_in_app: z.boolean().default(true),
  remind_email: z.boolean().default(false),
});

export const taskUpdateSchema = taskCreateSchema.partial();

export const inviteCreateSchema = z.object({
  email: z.string().trim().email().max(180),
  role_id: z.string().uuid(),
});

export const memberUpdateSchema = z.object({
  role_id: z.string().uuid().optional(),
  status: z.enum(['active', 'disabled']).optional(),
  full_name: z.string().trim().min(2).max(120).optional(),
});

export const rolePermissionsSchema = z.object({
  crm_read: z.boolean(),
  crm_write: z.boolean(),
  tasks_read: z.boolean(),
  tasks_write: z.boolean(),
  team_read: z.boolean(),
  team_manage: z.boolean(),
  invoices_read: z.boolean(),
  invoices_write: z.boolean(),
  analytics_read: z.boolean(),
  billing_manage: z.boolean(),
  audit_read: z.boolean(),
  exports_download: z.boolean(),
});

export const roleCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(240).default(''),
  permissions: rolePermissionsSchema,
});

export const invoiceItemSchema = z.object({
  description: z.string().trim().min(1).max(300),
  hsn_sac: z.string().trim().max(20).optional().default(''),
  quantity: z.coerce.number().positive().max(100000),
  unit_price: z.coerce.number().min(0).max(99999999),
  gst_rate: z.coerce.number().min(0).max(28).default(18),
});

export const invoiceCreateSchema = z.object({
  contact_id: z.string().uuid().optional().nullable().or(z.literal('')),
  invoice_number: z.string().trim().min(1).max(60),
  issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z.array(invoiceItemSchema).min(1).max(50),
  gst_enabled: z.boolean().default(false),
  gst_type: z.enum(['intra_state', 'inter_state']).default('intra_state'),
  seller_gstin: z.string().trim().max(20).optional().nullable(),
  buyer_gstin: z.string().trim().max(20).optional().nullable(),
  notes: z.string().trim().max(1500).optional().nullable(),
});

export const planAdminUpdateSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  tagline: z.string().trim().max(200).optional(),
  price_inr_monthly: z.coerce.number().int().min(0).max(999999).optional(),
  razorpay_plan_id: z.string().trim().max(100).optional().nullable(),
  max_users: z.coerce.number().int().positive().nullable().optional(),
  max_contacts: z.coerce.number().int().positive().nullable().optional(),
  is_active: z.boolean().optional(),
});

export function computeServerInvoiceTotals(
  items: Array<{ quantity: number; unit_price: number; gst_rate: number }>,
  gstEnabled: boolean,
  gstType: 'intra_state' | 'inter_state'
) {
  let subtotal = 0;
  let totalTax = 0;
  for (const item of items) {
    const base = item.quantity * item.unit_price;
    subtotal += base;
    if (gstEnabled) {
      totalTax += (base * item.gst_rate) / 100;
    }
  }
  subtotal = Math.round(subtotal * 100) / 100;
  totalTax = Math.round(totalTax * 100) / 100;
  const cgst = gstEnabled && gstType === 'intra_state' ? Math.round((totalTax / 2) * 100) / 100 : 0;
  const sgst = gstEnabled && gstType === 'intra_state' ? Math.round((totalTax - cgst) * 100) / 100 : 0;
  const igst = gstEnabled && gstType === 'inter_state' ? totalTax : 0;
  const total = Math.round((subtotal + cgst + sgst + igst) * 100) / 100;

  return { subtotal, cgst_amount: cgst, sgst_amount: sgst, igst_amount: igst, total_amount: total };
}

export function csvSafeCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function xlsxSafeCell(value: unknown): string | number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const s = value == null ? '' : String(value);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function formatInvoiceNumber(
  prefix: string | null | undefined,
  includeYear: boolean | null | undefined,
  nextNumber: number | null | undefined,
  year = new Date().getFullYear()
): string {
  const cleanPrefix = (prefix || 'INV')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9/-]/g, '')
    .slice(0, 12) || 'INV';
  const seq = Math.max(1, Math.floor(Number(nextNumber) || 1));
  const padded = String(seq).padStart(4, '0');
  return includeYear !== false ? `${cleanPrefix}-${year}-${padded}` : `${cleanPrefix}-${padded}`;
}

export type InvoiceLifecycleStatus = 'draft' | 'pending' | 'paid' | 'failed' | 'refunded';

/**
 * Pure out-of-order-safe state transition helper for Razorpay invoice webhooks.
 * Returns null when the incoming webhook must NOT overwrite the current status.
 */
export function resolveInvoiceStatusFromWebhook(
  currentStatus: string,
  eventType: string
): InvoiceLifecycleStatus | null {
  const current = currentStatus as InvoiceLifecycleStatus;
  if (eventType === 'payment.captured' || eventType === 'order.paid') {
    if (current === 'refunded') return null;
    return 'paid';
  }
  if (eventType === 'payment.failed') {
    if (current === 'paid' || current === 'refunded') return null;
    return 'failed';
  }
  if (eventType === 'refund.created' || eventType === 'refund.processed') {
    return 'refunded';
  }
  return null;
}
