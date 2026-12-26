import React, { useEffect, useState } from 'react';
import { Building2, ImagePlus, LogOut, Moon, Smartphone, Sun, User } from 'lucide-react';
import type { WorkspaceBootstrap } from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatInvoiceNumber, formatLimit, getInitials } from '../lib/format.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import {
  FolderTabs,
  PageHeader,
  dangerButtonClass,
  inputClass,
  labelClass,
  primaryButtonClass,
} from './ui.tsx';

export function SettingsView({
  workspace,
  darkMode,
  onToggleDark,
  onWorkspaceChanged,
  onSignOut,
  onToast,
}: {
  workspace: WorkspaceBootstrap;
  darkMode: boolean;
  onToggleDark: () => void;
  onWorkspaceChanged: () => void;
  onSignOut: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [subTab, setSubTab] = useState<'business' | 'appearance' | 'account'>('business');
  const canManageBusiness = Boolean(workspace.role?.permissions.billing_manage);

  const [bizName, setBizName] = useState(workspace.business?.name || '');
  const [bizGstin, setBizGstin] = useState(workspace.business?.gstin || '');
  const [bizPhone, setBizPhone] = useState(workspace.business?.phone || '');
  const [bizEmail, setBizEmail] = useState(workspace.business?.email || '');
  const [bizAddress, setBizAddress] = useState(workspace.business?.address || '');
  const [invoicePrefix, setInvoicePrefix] = useState(workspace.business?.invoice_prefix || 'INV');
  const [invoiceIncludeYear, setInvoiceIncludeYear] = useState(
    workspace.business?.invoice_include_year !== false
  );
  const [invoiceNextNumber, setInvoiceNextNumber] = useState(
    String(workspace.business?.invoice_next_number || 1)
  );
  const [savingBiz, setSavingBiz] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => {
    setBizName(workspace.business?.name || '');
    setBizGstin(workspace.business?.gstin || '');
    setBizPhone(workspace.business?.phone || '');
    setBizEmail(workspace.business?.email || '');
    setBizAddress(workspace.business?.address || '');
    setInvoicePrefix(workspace.business?.invoice_prefix || 'INV');
    setInvoiceIncludeYear(workspace.business?.invoice_include_year !== false);
    setInvoiceNextNumber(String(workspace.business?.invoice_next_number || 1));
  }, [workspace.business]);

  const previewInvoiceNumber = formatInvoiceNumber(
    invoicePrefix,
    invoiceIncludeYear,
    Number(invoiceNextNumber) || 1
  );

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageBusiness) return;
    setSavingBiz(true);
    try {
      await apiFetch('/api/workspace/business', {
        method: 'PATCH',
        body: JSON.stringify({
          name: bizName,
          gstin: bizGstin,
          phone: bizPhone,
          email: bizEmail,
          address: bizAddress,
          invoice_prefix: invoicePrefix.trim().toUpperCase() || 'INV',
          invoice_include_year: invoiceIncludeYear,
          invoice_next_number: Math.max(1, Math.floor(Number(invoiceNextNumber) || 1)),
        }),
      });
      onWorkspaceChanged();
      onToast('Business details and invoice numbering saved.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save business details.', 'error');
    } finally {
      setSavingBiz(false);
    }
  };

  const handleUploadLogo = async (file: File) => {
    if (!canManageBusiness) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onToast('Please upload a PNG, JPEG, or WebP logo.', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onToast('Logo must be 2 MB or smaller.', 'error');
      return;
    }
    setUploadingLogo(true);
    try {
      const form = new FormData();
      form.append('file', file);
      await apiFetch('/api/workspace/business/logo', {
        method: 'POST',
        body: form,
      });
      onWorkspaceChanged();
      onToast('Business logo updated.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to upload logo.', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        meta={`${workspace.business?.name} · ${workspace.role?.name}`}
        title="Settings"
        subtitle="Manage your business profile, logo, invoice numbering, theme, and account."
      />

      <FolderTabs
        tabs={[
          { id: 'business', label: 'Business details' },
          { id: 'appearance', label: 'Appearance & app' },
          { id: 'account', label: 'Account' },
        ]}
        value={subTab}
        onChange={setSubTab}
      />

      {subTab === 'business' && (
        <section className="max-w-2xl space-y-6">
          <div className="flex flex-wrap items-center gap-4 rounded-md border border-[var(--border)] bg-[var(--surface-sunken)] p-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
              {workspace.business?.logo_url ? (
                <img
                  src={workspace.business.logo_url}
                  alt={`${workspace.business.name} logo`}
                  className="h-full w-full object-contain p-1"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="font-mono text-base font-semibold text-[var(--ink-muted)]">
                  {getInitials(workspace.business?.name || 'O')}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--ink)]">Business logo</p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                PNG, JPEG, or WebP up to 2 MB. Appears in your sidebar and downloaded PDF invoices.
              </p>
            </div>
            {canManageBusiness && (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] transition-colors whitespace-nowrap shrink-0">
                <ImagePlus className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>{uploadingLogo ? 'Uploading...' : workspace.business?.logo_url ? 'Change logo' : 'Upload logo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  disabled={uploadingLogo}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleUploadLogo(file);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>

          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-sunken)] text-[var(--accent-text)]">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--ink)]">
                Business profile, GST &amp; invoice numbering
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                {canManageBusiness
                  ? 'These details appear on every PDF invoice you download or share with clients.'
                  : 'Shown on your invoices. Only workspace owners can edit these details.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveBusiness} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Business name</label>
                <input
                  required
                  disabled={!canManageBusiness}
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  className={`${inputClass} disabled:opacity-65`}
                />
              </div>
              <div>
                <label className={labelClass}>GST number (optional)</label>
                <input
                  disabled={!canManageBusiness}
                  value={bizGstin}
                  onChange={(e) => setBizGstin(e.target.value.toUpperCase())}
                  className={`${inputClass} font-mono disabled:opacity-65`}
                  placeholder="22AAAAA0000A1Z5"
                />
              </div>
              <div>
                <label className={labelClass}>Business email</label>
                <input
                  type="email"
                  disabled={!canManageBusiness}
                  value={bizEmail}
                  onChange={(e) => setBizEmail(e.target.value)}
                  className={`${inputClass} disabled:opacity-65`}
                />
              </div>
              <div>
                <label className={labelClass}>Phone number</label>
                <input
                  disabled={!canManageBusiness}
                  value={bizPhone}
                  onChange={(e) => setBizPhone(e.target.value)}
                  className={`${inputClass} disabled:opacity-65`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Registered office address</label>
                <input
                  disabled={!canManageBusiness}
                  value={bizAddress}
                  onChange={(e) => setBizAddress(e.target.value)}
                  className={`${inputClass} disabled:opacity-65`}
                />
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ink)]">Invoice numbering</h3>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    Used to prefill each new invoice automatically.
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[var(--ink-muted)]">Next invoice</p>
                  <p className="font-mono text-sm font-semibold tabular-nums text-[var(--accent-text)]">
                    {previewInvoiceNumber}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className={labelClass}>Prefix</label>
                  <input
                    disabled={!canManageBusiness}
                    value={invoicePrefix}
                    maxLength={12}
                    onChange={(e) =>
                      setInvoicePrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, ''))
                    }
                    className={`${inputClass} font-mono disabled:opacity-65`}
                    placeholder="INV"
                  />
                </div>
                <div>
                  <label className={labelClass}>Next number</label>
                  <input
                    type="number"
                    min={1}
                    max={9999999}
                    disabled={!canManageBusiness}
                    value={invoiceNextNumber}
                    onChange={(e) => setInvoiceNextNumber(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums disabled:opacity-65`}
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManageBusiness}
                      checked={invoiceIncludeYear}
                      onChange={(e) => setInvoiceIncludeYear(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    Include current year
                  </label>
                </div>
              </div>
            </div>

            {canManageBusiness && (
              <div className="pt-1">
                <button type="submit" disabled={savingBiz} className={primaryButtonClass}>
                  {savingBiz ? 'Saving...' : 'Save business details'}
                </button>
              </div>
            )}
          </form>
        </section>
      )}

      {subTab === 'appearance' && (
        <div className="max-w-2xl space-y-8">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-[var(--ink)]">
              Workspace theme
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Dark navy is the default look across Ordo. You can switch anytime on this device.
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  if (!darkMode) onToggleDark();
                }}
                className={`flex items-start gap-3 rounded-md border p-4 text-left transition-colors ${
                  darkMode
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                    : 'border-[var(--border)] bg-[var(--surface-sunken)]/50 text-[var(--ink-muted)] hover:border-[var(--accent)]/60'
                }`}
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#22324F] bg-[#090F1D] text-[#34D399]">
                  <Moon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--ink)]">
                    Dark navy (Default)
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    Deep navy desk with bright emerald accents.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (darkMode) onToggleDark();
                }}
                className={`flex items-start gap-3 rounded-md border p-4 text-left transition-colors ${
                  !darkMode
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                    : 'border-[var(--border)] bg-[var(--surface-sunken)]/50 text-[var(--ink-muted)] hover:border-[var(--accent)]/60'
                }`}
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#D4CEC0] bg-[#F8F6F1] text-[#111C33]">
                  <Sun className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--ink)]">
                    Warm paper (Light)
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    Crisp paper sheet with high-contrast navy ink.
                  </p>
                </div>
              </button>
            </div>
          </section>

          <section className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-6">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-sunken)] text-[var(--accent-text)]">
                <Smartphone className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[var(--ink)]">
                  Install Ordo on your phone or desktop
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  Launch Ordo directly from your home screen or taskbar like a regular app.
                </p>
              </div>
            </div>
            <PWAInstallButton label="Install Ordo" />
          </section>
        </div>
      )}

      {subTab === 'account' && (
        <div className="max-w-2xl space-y-6">
          <section className="rounded-md border border-[var(--border)] bg-[var(--surface-sunken)]/50 divide-y divide-[var(--border-subtle)]">
            <div className="flex items-center gap-3 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--accent-text)]">
                <User className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--ink)]">
                  {workspace.user?.full_name}
                </p>
                <p className="truncate text-xs text-[var(--ink-muted)]">
                  {workspace.user?.email}
                </p>
              </div>
            </div>

            <div className="grid gap-4 p-4 sm:grid-cols-3 text-xs">
              <div>
                <p className="text-[var(--ink-muted)]">Your role</p>
                <p className="mt-0.5 font-medium text-[var(--ink)]">
                  {workspace.role?.name}
                </p>
              </div>
              <div>
                <p className="text-[var(--ink-muted)]">Workspace plan</p>
                <p className="mt-0.5 font-medium text-[var(--ink)]">
                  {workspace.plan?.name}
                </p>
              </div>
              <div>
                <p className="text-[var(--ink-muted)]">Usage</p>
                <p className="mt-0.5 font-mono tabular-nums text-[var(--ink)]">
                  {workspace.usage.usersCount}/{formatLimit(workspace.plan?.max_users ?? null)} seats ·{' '}
                  {workspace.usage.contactsCount}/{formatLimit(workspace.plan?.max_contacts ?? null)} contacts
                </p>
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-5">
            <div>
              <p className="text-sm font-medium text-[var(--ink)]">
                Sign out of Ordo
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                You can sign back in anytime with your email or Google account.
              </p>
            </div>
            <button type="button" onClick={onSignOut} className={dangerButtonClass}>
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
