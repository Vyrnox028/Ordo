import React, { useEffect, useState } from 'react';
import { CreditCard, Download, FileText, Paperclip, Plus, Trash2 } from 'lucide-react';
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
import { calculateInvoiceTotals, formatDate, formatDateTime, formatINR } from '../lib/format.ts';
import { downloadInvoicePDF } from '../lib/pdf.ts';
import { loadRazorpayCheckout } from '../lib/razorpayClient.ts';
import {
  EmptyState,
  LoadingRows,
  Modal,
  PlanGateBanner,
  StatusText,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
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

  const loadData = async () => {
    setLoading(true);
    try {
      const qs = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
      const txRes = await apiFetch<{ transactions: Transaction[] }>(`/api/transactions${qs}`);
      setTransactions(txRes.transactions);

      if (hasInvoices) {
        const invRes = await apiFetch<{ invoices: Invoice[] }>(`/api/invoices${qs}`);
        setInvoices(invRes.invoices);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load financial records.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, hasInvoices]);

  useEffect(() => {
    apiFetch<{ contacts: Contact[] }>('/api/contacts')
      .then((d) => setContacts(d.contacts))
      .catch(() => {});
  }, []);

  const contactMap = new Map(contacts.map((c) => [c.id, c]));
  const previewTotals = calculateInvoiceTotals(items, gstEnabled, gstType);

  const openCreateInvoice = () => {
    const seq = String(invoices.length + 1).padStart(4, '0');
    const year = new Date().getFullYear();
    setInvNumber(`INV-${year}-${seq}`);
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
      onToast('Attachment uploaded to secure storage.', 'success');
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
        onToast('Unable to load Razorpay Checkout script.', 'error');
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
        theme: { color: '#2F6652' },
        handler: () => {
          // Never mark paid from the browser alone — wait for server webhook confirmation
          onToast(
            'Payment submitted. Status will turn paid once our server verifies the Razorpay webhook.',
            'info'
          );
          setTimeout(() => {
            loadData();
          }, 3000);
        },
      });
      rzp.on('payment.failed', () => {
        onToast('Payment was not completed. Server will log failure if notified.', 'error');
      });
      rzp.open();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to start Razorpay checkout.', 'error');
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx') => {
    try {
      await apiDownload(`/api/exports/transactions?format=${format}`, `ordo-transactions.${format}`);
      onToast(`Downloaded transactions as ${format.toUpperCase()}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-5">
        <div>
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">
            INR invoices with optional GST, Razorpay test payments &amp; PDF receipts
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#14213D] dark:text-[#E8EDF5]">
            Transactions &amp; invoices
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button type="button" onClick={() => handleExport('csv')} className={secondaryButtonClass}>
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
              <button type="button" onClick={() => handleExport('xlsx')} className={secondaryButtonClass}>
                <Download className="h-3.5 w-3.5" />
                <span>Excel</span>
              </button>
            </>
          )}
          {hasInvoices && canWrite && (
            <button type="button" onClick={openCreateInvoice} className={primaryButtonClass}>
              <Plus className="h-4 w-4" />
              <span>Create invoice</span>
            </button>
          )}
        </div>
      </div>

      {!razorpayReady && (
        <div className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/50 px-4 py-3 text-xs text-[#52607A] dark:text-[#9AA7BE]">
          Razorpay test keys are not configured yet. Invoices will remain strictly <strong>pending</strong> until you add <code className="font-mono">RAZORPAY_KEY_ID</code>, <code className="font-mono">RAZORPAY_KEY_SECRET</code>, and <code className="font-mono">RAZORPAY_WEBHOOK_SECRET</code>. PDF downloads and file attachments work normally.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5] dark:bg-[#0E1524] p-0.5">
          <button
            type="button"
            onClick={() => setSubTab('invoices')}
            className={`rounded px-3 py-1.5 text-xs font-medium ${
              subTab === 'invoices'
                ? 'bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5] border border-[#DDD9CE] dark:border-[#27344E]'
                : 'text-[#52607A] dark:text-[#9AA7BE]'
            }`}
          >
            Invoices
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`rounded px-3 py-1.5 text-xs font-medium ${
              subTab === 'ledger'
                ? 'bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5] border border-[#DDD9CE] dark:border-[#27344E]'
                : 'text-[#52607A] dark:text-[#9AA7BE]'
            }`}
          >
            Payments ledger
          </button>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${inputClass} w-auto`}
        >
          <option value="all">All statuses</option>
          <option value="paid">Paid</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      {subTab === 'invoices' && !hasInvoices ? (
        <PlanGateBanner
          featureName="Invoicing & GST receipts"
          requiredPlan="Starter"
          currentPlan={workspace.plan?.name || 'Free'}
          onUpgrade={() => onNavigate('billing')}
        />
      ) : loading ? (
        <LoadingRows rows={5} />
      ) : subTab === 'invoices' ? (
        invoices.length === 0 ? (
          <EmptyState
            title="No invoices issued yet"
            description="Create GST-optional INR invoices, attach supporting documents, accept verified Razorpay payments, and download PDF receipts."
            actionLabel={canWrite ? 'Create invoice' : undefined}
            onAction={canWrite ? openCreateInvoice : undefined}
          />
        ) : (
          <div className="overflow-x-auto rounded-md border border-[#DDD9CE] dark:border-[#27344E]">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/60 text-xs font-medium text-[#52607A] dark:text-[#9AA7BE]">
                <tr>
                  <th className="px-4 py-2.5">Invoice</th>
                  <th className="px-4 py-2.5">Client</th>
                  <th className="px-4 py-2.5">Due date</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
                {invoices.map((inv) => {
                  const client = inv.contact_id ? contactMap.get(inv.contact_id) ?? null : null;
                  return (
                    <tr key={inv.id} className="hover:bg-[#FAF9F5] dark:hover:bg-[#1B2740]/40">
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-medium text-[#14213D] dark:text-[#E8EDF5]">
                          {inv.invoice_number}
                        </p>
                        <p className="text-[11px] text-[#52607A] dark:text-[#9AA7BE]">
                          Issued {formatDate(inv.issue_date)}
                          {inv.gst_enabled ? ` · GST (${inv.gst_type === 'intra_state' ? 'CGST+SGST' : 'IGST'})` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#14213D] dark:text-[#E8EDF5]">
                        {client ? client.name : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#52607A] dark:text-[#9AA7BE]">
                        {formatDate(inv.due_date)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-medium tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
                        {formatINR(Number(inv.total_amount))}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={inv.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3 text-xs">
                          {inv.status !== 'paid' && inv.status !== 'refunded' && (
                            razorpayReady ? (
                              <button
                                type="button"
                                onClick={() => handlePayInvoice(inv)}
                                className="inline-flex items-center gap-1 font-medium text-[#2F6652] dark:text-[#4F9B7F] hover:underline"
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                Pay
                              </button>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 text-[#7D899E] dark:text-[#667691]"
                                title="Connect Razorpay test keys to enable online payment"
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                Awaiting Razorpay
                              </span>
                            )
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              workspace.business &&
                              downloadInvoicePDF(inv, workspace.business, client)
                            }
                            className="inline-flex items-center gap-1 text-[#14213D] dark:text-[#E8EDF5] hover:underline"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            PDF
                          </button>
                          {inv.attachment_path ? (
                            <button
                              type="button"
                              onClick={() => handleOpenAttachment(inv.id)}
                              className="inline-flex items-center gap-1 text-[#52607A] dark:text-[#9AA7BE] hover:underline"
                              title={inv.attachment_name || 'Download attachment'}
                            >
                              <Paperclip className="h-3.5 w-3.5" />
                              File
                            </button>
                          ) : (
                            canWrite && (
                              <label className="inline-flex items-center gap-1 cursor-pointer text-[#52607A] dark:text-[#9AA7BE] hover:text-[#14213D] dark:hover:text-[#E8EDF5]">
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
          title="No confirmed payments yet"
          description="Razorpay invoice payments, refunds, and subscription charges appear here automatically once verified by the server webhook."
        />
      ) : (
        <div className="overflow-x-auto rounded-md border border-[#DDD9CE] dark:border-[#27344E]">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead className="border-b border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/60 text-xs font-medium text-[#52607A] dark:text-[#9AA7BE]">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5">Method</th>
                <th className="px-4 py-2.5">Payment ref</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="px-4 py-3 font-mono text-xs text-[#52607A] dark:text-[#9AA7BE] whitespace-nowrap">
                    {formatDateTime(tx.recorded_at)}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#14213D] dark:text-[#E8EDF5]">
                    {tx.description || tx.kind}
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-[#52607A] dark:text-[#9AA7BE]">
                    {tx.method || '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[#52607A] dark:text-[#9AA7BE]">
                    {tx.razorpay_payment_id || '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-medium tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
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
        description="Totals and GST taxes are recalculated authoritatively on the server."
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
              <label className={labelClass}>Client / contact</label>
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
            <div className="flex items-end gap-4 pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#14213D] dark:text-[#E8EDF5]">
                <input
                  type="checkbox"
                  checked={gstEnabled}
                  onChange={(e) => setGstEnabled(e.target.checked)}
                  className="accent-[#2F6652]"
                />
                Include GST
              </label>
              {gstEnabled && (
                <select
                  value={gstType}
                  onChange={(e) => setGstType(e.target.value as GstType)}
                  className={`${inputClass} w-auto py-1 text-xs`}
                >
                  <option value="intra_state">Intra-state (CGST + SGST)</option>
                  <option value="inter_state">Inter-state (IGST)</option>
                </select>
              )}
            </div>
          </div>

          {gstEnabled && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Seller GSTIN</label>
                <input
                  value={sellerGstin}
                  onChange={(e) => setSellerGstin(e.target.value.toUpperCase())}
                  className={`${inputClass} font-mono`}
                  placeholder="22AAAAA0000A1Z5"
                />
              </div>
              <div>
                <label className={labelClass}>Buyer GSTIN</label>
                <input
                  value={buyerGstin}
                  onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())}
                  className={`${inputClass} font-mono`}
                  placeholder="Optional"
                />
              </div>
            </div>
          )}

          <div className="border-t border-[#DDD9CE] dark:border-[#27344E] pt-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#14213D] dark:text-[#E8EDF5]">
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
                className="text-xs font-medium text-[#2F6652] dark:text-[#4F9B7F] hover:underline"
              >
                + Add line
              </button>
            </div>

            <div className="space-y-2">
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    required
                    placeholder="Description"
                    value={item.description}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))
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
                    className={`${inputClass} col-span-1 font-mono text-xs px-2`}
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
                    className={`${inputClass} col-span-2 font-mono text-xs`}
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
                      className={`${inputClass} col-span-1 px-1 text-xs font-mono`}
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
                    className="col-span-1 flex justify-center text-[#7D899E] hover:text-[#B42318] disabled:opacity-30"
                    aria-label="Remove line"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1 border-t border-[#DDD9CE] dark:border-[#27344E] pt-3 text-xs font-mono tabular-nums">
            <div className="flex w-56 justify-between text-[#52607A] dark:text-[#9AA7BE]">
              <span>Subtotal</span>
              <span>{formatINR(previewTotals.subtotal)}</span>
            </div>
            {gstEnabled && gstType === 'intra_state' && (
              <>
                <div className="flex w-56 justify-between text-[#52607A] dark:text-[#9AA7BE]">
                  <span>CGST</span>
                  <span>{formatINR(previewTotals.cgst_amount)}</span>
                </div>
                <div className="flex w-56 justify-between text-[#52607A] dark:text-[#9AA7BE]">
                  <span>SGST</span>
                  <span>{formatINR(previewTotals.sgst_amount)}</span>
                </div>
              </>
            )}
            {gstEnabled && gstType === 'inter_state' && (
              <div className="flex w-56 justify-between text-[#52607A] dark:text-[#9AA7BE]">
                <span>IGST</span>
                <span>{formatINR(previewTotals.igst_amount)}</span>
              </div>
            )}
            <div className="flex w-56 justify-between border-t border-[#DDD9CE] dark:border-[#27344E] pt-1.5 text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5]">
              <span>Total</span>
              <span>{formatINR(previewTotals.total_amount)}</span>
            </div>
          </div>

          <div>
            <label className={labelClass}>Notes / payment terms</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryButtonClass}>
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
