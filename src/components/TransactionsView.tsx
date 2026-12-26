import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Download, FileText, Paperclip, Plus, Receipt, Trash2 } from 'lucide-react';
import type {
  Contact,
  GstType,
  Invoice,
  InvoiceItem,
  ModuleTab,
  Transaction,
  WorkspaceBootstrap,
} from '../shared/types.ts';
import { apiDownload, apiFetch } from '../lib/api.ts';
import {
  calculateInvoiceTotals,
  formatDate,
  formatDateTime,
  formatINR,
  formatInvoiceNumber,
} from '../lib/format.ts';
import { downloadInvoicePDF, fetchLogoDataUrl } from '../lib/pdf.ts';
import { loadRazorpayCheckout } from '../lib/razorpayClient.ts';
import {
  EmptyState,
  ErrorState,
  FolderTabs,
  LoadingRows,
  Modal,
  PageHeader,
  PlanGateBanner,
  StatusText,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  tableHeadClass,
  tableRowClass,
  tableWrapClass,
} from './ui.tsx';

function defaultDueDate(): string {
  const d = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function TransactionsView({
  workspace,
  onNavigate,
  onToast,
}: {
  workspace: WorkspaceBootstrap;
  onNavigate: (tab: ModuleTab) => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const hasInvoices = Boolean(workspace.plan?.features.invoices);
  const canWrite = Boolean(workspace.role?.permissions.invoices_write);
  const canExport = Boolean(workspace.role?.permissions.exports_download);
  const razorpayReady = Boolean(workspace.configStatus.razorpayConfigured);

  const [subTab, setSubTab] = useState<'invoices' | 'ledger'>(hasInvoices ? 'invoices' : 'ledger');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [invNumber, setInvNumber] = useState('');
  const [contactId, setContactId] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(defaultDueDate());
  const [gstEnabled, setGstEnabled] = useState(Boolean(workspace.business?.gstin));
  const [gstType, setGstType] = useState<GstType>('intra_state');
  const [sellerGstin, setSellerGstin] = useState(workspace.business?.gstin || '');
  const [buyerGstin, setBuyerGstin] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<InvoiceItem[]>([
    { description: '', hsn_sac: '', quantity: 1, unit_price: 0, gst_rate: 18 },
  ]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
      const txRes = await apiFetch<{ transactions: Transaction[] }>(`/api/transactions${qs}`);
      setTransactions(txRes.transactions);

      if (hasInvoices) {
        const invRes = await apiFetch<{ invoices: Invoice[] }>(`/api/invoices${qs}`);
        setInvoices(invRes.invoices);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load invoices and payments.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [hasInvoices, onToast, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    apiFetch<{ contacts: Contact[] }>('/api/contacts')
      .then((d) => setContacts(d.contacts))
      .catch(() => {});
  }, []);

  const contactMap = new Map(contacts.map((c) => [c.id, c]));
  const previewTotals = calculateInvoiceTotals(items, gstEnabled, gstType);

  const openCreateInvoice = () => {
    const suggested = formatInvoiceNumber(
      workspace.business?.invoice_prefix,
      workspace.business?.invoice_include_year,
      workspace.business?.invoice_next_number ?? invoices.length + 1
    );
    setInvNumber(suggested);
    setContactId('');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate(defaultDueDate());
    setGstEnabled(Boolean(workspace.business?.gstin));
    setGstType('intra_state');
    setSellerGstin(workspace.business?.gstin || '');
    setBuyerGstin('');
    setNotes('');
    setItems([{ description: '', hsn_sac: '', quantity: 1, unit_price: 0, gst_rate: 18 }]);
    setModalOpen(true);

    apiFetch<{ nextInvoiceNumber: string }>('/api/invoices/next-number')
      .then((res) => {
        if (res?.nextInvoiceNumber) setInvNumber(res.nextInvoiceNumber);
      })
      .catch(() => {});
  };

  const handleDownloadPDF = async (invoice: Invoice, client: Contact | null) => {
    if (!workspace.business) return;
    const logoDataUrl = await fetchLogoDataUrl(workspace.business.logo_url);
    downloadInvoicePDF(invoice, workspace.business, client, logoDataUrl);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/invoices', {
        method: 'POST',
        body: JSON.stringify({
          invoice_number: invNumber,
          contact_id: contactId,
          issue_date: issueDate,
          due_date: dueDate,
          gst_enabled: gstEnabled,
          gst_type: gstType,
          seller_gstin: sellerGstin,
          buyer_gstin: buyerGstin,
          notes,
          items,
        }),
      });
      setModalOpen(false);
      await loadData();
      onToast('Invoice created.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create invoice.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAttachment = async (invoiceId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    try {
      await apiFetch(`/api/invoices/${invoiceId}/attachment`, {
        method: 'POST',
        body: form,
      });
      await loadData();
      onToast('File attached to invoice.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    }
  };

  const handleOpenAttachment = async (invoiceId: string) => {
    try {
      const res = await apiFetch<{ url: string }>(`/api/invoices/${invoiceId}/attachment-url`);
      const a = document.createElement('a');
      a.href = res.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to open file.', 'error');
    }
  };

  const handlePayInvoice = async (invoice: Invoice) => {
    try {
      const order = await apiFetch<{
        keyId: string;
        orderId: string;
        amount: number;
        currency: string;
        invoiceNumber: string;
      }>(`/api/invoices/${invoice.id}/create-razorpay-order`, { method: 'POST' });

      const ready = await loadRazorpayCheckout();
      if (!ready || !window.Razorpay) {
        onToast('Unable to open Razorpay checkout right now.', 'error');
        return;
      }

      const contact = invoice.contact_id ? contactMap.get(invoice.contact_id) : null;
      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: workspace.business?.name || 'Ordo',
        description: `Invoice ${order.invoiceNumber}`,
        order_id: order.orderId,
        prefill: {
          name: contact?.name || workspace.user?.full_name || '',
          email: contact?.email || workspace.user?.email || '',
          contact: contact?.phone || '',
        },
        theme: { color: '#10B981' },
        handler: () => {
          onToast(
            'Payment received by checkout. The status will update to paid once confirmed automatically.',
            'info'
          );
          setTimeout(() => {
            loadData();
          }, 3000);
        },
      });
      rzp.on('payment.failed', () => {
        onToast('Payment was not completed.', 'error');
      });
      rzp.open();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to start payment.', 'error');
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx') => {
    try {
      await apiDownload(`/api/exports/transactions?format=${format}`, `ordo-transactions.${format}`);
      onToast(`Downloaded payments as ${format.toUpperCase()}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Download failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        meta="Rupee invoices, optional GST breakdown, PDF receipts, and payment records"
        title="Invoices & payments"
        subtitle="Create clear bills for clients and keep every payment in one ledger."
        actions={
          <>
            {canExport && (
              <>
                <button
                  type="button"
                  onClick={() => handleExport('csv')}
                  className={secondaryButtonClass}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('xlsx')}
                  className={secondaryButtonClass}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Excel</span>
                </button>
              </>
            )}
            {hasInvoices && canWrite && (
              <button
                type="button"
                onClick={openCreateInvoice}
                className={primaryButtonClass}
              >
                <Plus className="h-4 w-4" />
                <span>Create invoice</span>
              </button>
            )}
          </>
        }
      />

      {!razorpayReady && (
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface-sunken)]/60 px-4 py-3 text-xs leading-relaxed text-[var(--ink-muted)]">
          Online payments are paused until Razorpay is connected. You can still create invoices, attach files, and download PDFs — new invoices will stay marked <strong>pending</strong> until online payments are turned on.
        </div>
      )}

      <FolderTabs
        tabs={[
          { id: 'invoices', label: 'Invoices', count: invoices.length },
          { id: 'ledger', label: 'Payment history', count: transactions.length },
        ]}
        value={subTab}
        onChange={setSubTab}
        rightSlot={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={`${inputClass} w-auto py-1.5 text-xs`}
          >
            <option value="all">All statuses</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </select>
        }
      />

      {subTab === 'invoices' && !hasInvoices ? (
        <PlanGateBanner
          featureName="Invoicing & GST bills"
          requiredPlan="Starter"
          currentPlan={workspace.plan?.name || 'Free'}
          onUpgrade={() => onNavigate('billing')}
        />
      ) : loading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorState
          title="Could not load invoices or payments"
          message={error}
          onRetry={loadData}
        />
      ) : subTab === 'invoices' ? (
        invoices.length === 0 ? (
          <EmptyState
            icon={<Receipt className="h-5 w-5" />}
            title="No invoices created yet"
            description="Create rupee invoices with optional GST, attach supporting bills or receipts, and download clean PDF copies for your clients."
            actionLabel={canWrite ? 'Create invoice' : undefined}
            onAction={canWrite ? openCreateInvoice : undefined}
          />
        ) : (
          <div className={tableWrapClass}>
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className={tableHeadClass}>
                <tr>
                  <th className="px-4 py-2.5">Invoice</th>
                  <th className="px-4 py-2.5">Client</th>
                  <th className="px-4 py-2.5">Due date</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => {
                  const client = inv.contact_id ? contactMap.get(inv.contact_id) ?? null : null;
                  return (
                    <tr key={inv.id} className={tableRowClass}>
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-medium text-[var(--ink)]">
                          {inv.invoice_number}
                        </p>
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          Issued <span className="tabular-nums">{formatDate(inv.issue_date)}</span>
                          {inv.gst_enabled
                            ? ` · GST (${inv.gst_type === 'intra_state' ? 'CGST+SGST' : 'IGST'})`
                            : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--ink)]">
                        {client ? client.name : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                        {formatDate(inv.due_date)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-medium tabular-nums text-[var(--ink)]">
                        {formatINR(Number(inv.total_amount))}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={inv.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3 text-xs">
                          {inv.status !== 'paid' && inv.status !== 'refunded' &&
                            (razorpayReady ? (
                              <button
                                type="button"
                                onClick={() => handlePayInvoice(inv)}
                                className="inline-flex items-center gap-1 font-medium text-[var(--accent-text)] hover:underline"
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                <span>Pay</span>
                              </button>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 text-[var(--ink-muted)] opacity-85"
                                title="Connect Razorpay to accept online payment"
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                <span>Payments paused</span>
                              </span>
                            ))}
                          <button
                            type="button"
                            onClick={() => handleDownloadPDF(inv, client)}
                            className="inline-flex items-center gap-1 font-medium text-[var(--ink)] hover:underline"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>PDF</span>
                          </button>
                          {inv.attachment_path ? (
                            <button
                              type="button"
                              onClick={() => handleOpenAttachment(inv.id)}
                              className="inline-flex items-center gap-1 text-[var(--ink-muted)] hover:underline"
                              title={inv.attachment_name || 'Open file'}
                            >
                              <Paperclip className="h-3.5 w-3.5" />
                              <span>File</span>
                            </button>
                          ) : (
                            canWrite && (
                              <label className="inline-flex items-center gap-1 cursor-pointer text-[var(--ink-muted)] hover:text-[var(--ink)]">
                                <Paperclip className="h-3.5 w-3.5" />
                                <span>Attach</span>
                                <input
                                  type="file"
                                  accept=".pdf,image/png,image/jpeg,image/webp"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) handleUploadAttachment(inv.id, file);
                                  }}
                                />
                              </label>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : transactions.length === 0 ? (
        <EmptyState
          icon={<CreditCard className="h-5 w-5" />}
          title="No payments recorded yet"
          description="Confirmed invoice payments, refunds, and plan charges will show up here automatically once online payments are active."
        />
      ) : (
        <div className={tableWrapClass}>
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead className={tableHeadClass}>
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5">Method</th>
                <th className="px-4 py-2.5">Reference</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => (
                <tr key={tx.id} className={tableRowClass}>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--ink-muted)] whitespace-nowrap">
                    {formatDateTime(tx.recorded_at)}
                  </td>
                  <td className="px-4 py-3 text-xs text-[var(--ink)]">
                    {tx.description || tx.kind}
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-[var(--ink-muted)]">
                    {tx.method || '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--ink-muted)]">
                    {tx.razorpay_payment_id || '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-medium tabular-nums text-[var(--ink)]">
                    {formatINR(Number(tx.amount))}
                  </td>
                  <td className="px-4 py-3">
                    <StatusText status={tx.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Invoice Modal */}
      <Modal
        open={modalOpen}
        title="Create invoice (INR)"
        description="Subtotals and GST amounts are double-checked automatically when saved."
        maxWidth="max-w-2xl"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className={labelClass}>Invoice number *</label>
              <input
                required
                value={invNumber}
                onChange={(e) => setInvNumber(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Issue date</label>
              <input
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Due date</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Client</label>
              <select
                value={contactId}
                onChange={(e) => {
                  const id = e.target.value;
                  setContactId(id);
                  const found = contactMap.get(id);
                  if (found?.gstin) setBuyerGstin(found.gstin);
                }}
                className={inputClass}
              >
                <option value="">Select client (optional)</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company ? `${c.name} (${c.company})` : c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-end gap-3 pb-1.5">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)]">
                <input
                  type="checkbox"
                  checked={gstEnabled}
                  onChange={(e) => setGstEnabled(e.target.checked)}
                  className="accent-[#10B981]"
                />
                Include GST
              </label>
              {gstEnabled && (
                <select
                  value={gstType}
                  onChange={(e) => setGstType(e.target.value as GstType)}
                  className={`${inputClass} w-auto py-1 text-xs`}
                >
                  <option value="intra_state">Same state (CGST + SGST)</option>
                  <option value="inter_state">Different state (IGST)</option>
                </select>
              )}
            </div>
          </div>

          {gstEnabled && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Your GST number</label>
                <input
                  value={sellerGstin}
                  onChange={(e) => setSellerGstin(e.target.value.toUpperCase())}
                  className={`${inputClass} font-mono`}
                  placeholder="22AAAAA0000A1Z5"
                />
              </div>
              <div>
                <label className={labelClass}>Client GST number</label>
                <input
                  value={buyerGstin}
                  onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())}
                  className={`${inputClass} font-mono`}
                  placeholder="Optional"
                />
              </div>
            </div>
          )}

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ink)]">
                Line items
              </span>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { description: '', hsn_sac: '', quantity: 1, unit_price: 0, gst_rate: 18 },
                  ])
                }
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                + Add line
              </button>
            </div>

            <div className="space-y-2">
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center gap-2">
                  <input
                    required
                    placeholder="Item or service"
                    value={item.description}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, description: e.target.value } : it
                        )
                      )
                    }
                    className={`${inputClass} col-span-5 text-xs`}
                  />
                  <input
                    placeholder="HSN/SAC"
                    value={item.hsn_sac || ''}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, hsn_sac: e.target.value } : it))
                      )
                    }
                    className={`${inputClass} col-span-2 font-mono text-xs`}
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, quantity: Number(e.target.value) } : it
                        )
                      )
                    }
                    className={`${inputClass} col-span-1 px-2 font-mono text-xs tabular-nums`}
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    placeholder="Rate"
                    value={item.unit_price}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, unit_price: Number(e.target.value) } : it
                        )
                      )
                    }
                    className={`${inputClass} col-span-2 font-mono text-xs tabular-nums`}
                  />
                  {gstEnabled ? (
                    <select
                      value={item.gst_rate}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, gst_rate: Number(e.target.value) } : it
                          )
                        )
                      }
                      className={`${inputClass} col-span-1 px-1 font-mono text-xs`}
                    >
                      {[0, 5, 12, 18, 28].map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="col-span-1" />
                  )}
                  <button
                    type="button"
                    disabled={items.length === 1}
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex justify-center text-[var(--ink-muted)] hover:text-rose-700 dark:text-rose-400 disabled:opacity-30"
                    aria-label="Remove line item"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1 border-t border-[var(--border-subtle)] pt-3 font-mono text-xs tabular-nums">
            <div className="flex w-56 justify-between text-[var(--ink-muted)]">
              <span>Subtotal</span>
              <span>{formatINR(previewTotals.subtotal)}</span>
            </div>
            {gstEnabled && gstType === 'intra_state' && (
              <>
                <div className="flex w-56 justify-between text-[var(--ink-muted)]">
                  <span>CGST</span>
                  <span>{formatINR(previewTotals.cgst_amount)}</span>
                </div>
                <div className="flex w-56 justify-between text-[var(--ink-muted)]">
                  <span>SGST</span>
                  <span>{formatINR(previewTotals.sgst_amount)}</span>
                </div>
              </>
            )}
            {gstEnabled && gstType === 'inter_state' && (
              <div className="flex w-56 justify-between text-[var(--ink-muted)]">
                <span>IGST</span>
                <span>{formatINR(previewTotals.igst_amount)}</span>
              </div>
            )}
            <div className="flex w-56 justify-between border-t border-[var(--border)] pt-1.5 text-sm font-semibold text-[var(--ink)]">
              <span>Total</span>
              <span>{formatINR(previewTotals.total_amount)}</span>
            </div>
          </div>

          <div>
            <label className={labelClass}>Notes or payment terms</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className={secondaryButtonClass}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryButtonClass}>
              {saving ? 'Creating...' : 'Create invoice'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
