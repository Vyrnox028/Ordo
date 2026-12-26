import type { GstType, InvoiceItem } from '../shared/types.ts';

export function formatINR(amount: number, showDecimals = true): string {
  const value = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(value);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function calculateInvoiceTotals(
  items: InvoiceItem[],
  gstEnabled: boolean,
  gstType: GstType
) {
  let subtotal = 0;
  let totalTax = 0;

  for (const item of items) {
    const lineBase = Math.max(0, Number(item.quantity) || 0) * Math.max(0, Number(item.unit_price) || 0);
    subtotal += lineBase;
    if (gstEnabled) {
      const rate = Math.max(0, Number(item.gst_rate) || 0);
      totalTax += (lineBase * rate) / 100;
    }
  }

  subtotal = Math.round(subtotal * 100) / 100;
  totalTax = Math.round(totalTax * 100) / 100;

  const cgst = gstEnabled && gstType === 'intra_state' ? Math.round((totalTax / 2) * 100) / 100 : 0;
  const sgst = gstEnabled && gstType === 'intra_state' ? Math.round((totalTax - cgst) * 100) / 100 : 0;
  const igst = gstEnabled && gstType === 'inter_state' ? totalTax : 0;
  const total = Math.round((subtotal + cgst + sgst + igst) * 100) / 100;

  return {
    subtotal,
    cgst_amount: cgst,
    sgst_amount: sgst,
    igst_amount: igst,
    total_amount: total,
  };
}

export function safeTextCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

export function formatLimit(limit: number | null): string {
  return limit === null ? 'Unlimited' : limit.toLocaleString('en-IN');
}

export function capitalize(value: string): string {
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'O';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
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
  const shouldIncludeYear = includeYear !== false;
  return shouldIncludeYear ? `${cleanPrefix}-${year}-${padded}` : `${cleanPrefix}-${padded}`;
}

export function formatActivityAction(action: string): string {
  const map: Record<string, string> = {
    'workspace.created': 'Created the workspace',
    'workspace.updated': 'Updated business details',
    'workspace.logo_updated': 'Updated business logo',
    'business.updated': 'Updated business details',
    'contact.created': 'Added a new contact',
    'contact.updated': 'Updated a contact',
    'contact.deleted': 'Removed a contact',
    'interaction.created': 'Logged a follow-up note',
    'task.created': 'Created a task',
    'task.updated': 'Updated a task',
    'task.deleted': 'Removed a task',
    'task.reminder_sent': 'Sent a task reminder',
    'team.invite_created': 'Invited a team member',
    'team.invite_accepted': 'Joined the team via invite',
    'team.invite_revoked': 'Cancelled a team invite',
    'team.member_updated': 'Updated team member access',
    'team.role_created': 'Created a custom role',
    'team.role_updated': 'Updated role permissions',
    'role.created': 'Created a custom role',
    'role.updated': 'Updated role permissions',
    'invoice.created': 'Created an invoice',
    'invoice.updated': 'Updated an invoice',
    'invoice.attachment_uploaded': 'Attached a receipt to an invoice',
    'invoice.payment_confirmed': 'Confirmed an invoice payment',
    'invoice.payment_failed': 'Recorded a failed invoice payment',
    'invoice.refunded': 'Recorded an invoice refund',
    'payment.verified': 'Confirmed a payment',
    'subscription.activated': 'Activated a plan',
    'subscription.charged': 'Renewed subscription payment',
    'subscription.halted': 'Paused subscription due to payment issue',
    'subscription.cancelled': 'Cancelled subscription',
    'subscription.cancel_requested': 'Requested subscription cancellation',
    'subscription.changed_to_free': 'Switched to Free plan',
    'subscription.checkout_started': 'Started plan upgrade checkout',
    'admin.plan_updated': 'Updated plan settings',
    'plan.updated': 'Updated plan settings',
    'export.contacts': 'Exported contacts report',
    'export.transactions': 'Exported transactions report',
  };
  if (map[action]) return map[action];
  const cleaned = action.replaceAll('.', ' — ').replaceAll('_', ' ');
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

