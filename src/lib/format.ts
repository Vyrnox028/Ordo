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
