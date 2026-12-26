import React, { useEffect, useState } from 'react';
import { Building2, LogOut, Moon, Smartphone, Sun, User } from 'lucide-react';
import type { WorkspaceBootstrap } from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatLimit } from '../lib/format.ts';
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
  const [savingBiz, setSavingBiz] = useState(false);

  useEffect(() => {
    setBizName(workspace.business?.name || '');
    setBizGstin(workspace.business?.gstin || '');
    setBizPhone(workspace.business?.phone || '');
    setBizEmail(workspace.business?.email || '');
    setBizAddress(workspace.business?.address || '');
  }, [workspace.business]);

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
        }),
      });
      onWorkspaceChanged();
      onToast('Business details saved.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save business details.', 'error');
    } finally {
      setSavingBiz(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        meta={`${workspace.business?.name} · ${workspace.role?.name}`}
        title="Settings"
        subtitle="Update your business profile, choose light or dark paper, and manage your account."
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
        <section className="max-w-2xl space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE] dark:bg-[#0D1422] text-[#2C6550] dark:text-[#56A789]">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                Business profile &amp; GST details
              </h2>
              <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                {canManageBusiness
                  ? 'These details appear on every PDF invoice you download or share with clients.'
                  : 'Shown on your invoices. Only owners or managers can edit these details.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveBusiness} className="grid gap-4 sm:grid-cols-2">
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

            {canManageBusiness && (
              <div className="sm:col-span-2 pt-1">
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
            <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
              Paper theme
            </h2>
            <p className="text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
              Choose how Ordo looks on this device.
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  if (darkMode) onToggleDark();
                }}
                className={`flex items-start gap-3 rounded-md border p-4 text-left transition-colors ${
                  !darkMode
                    ? 'border-[#2C6550] bg-[#EBF4F0]/60 text-[#14213D]'
                    : 'border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/40 dark:bg-[#0D1422]/40 text-[#4F5E78] dark:text-[#9AA8C0] hover:border-[#2C6550]/60'
                }`}
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#DDD6C7] bg-[#F8F5EE] text-[#14213D]">
                  <Sun className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                    Warm paper (Light)
                  </p>
                  <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                    Cream ledger sheet with deep navy ink.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!darkMode) onToggleDark();
                }}
                className={`flex items-start gap-3 rounded-md border p-4 text-left transition-colors ${
                  darkMode
                    ? 'border-[#56A789] bg-[#142B24]/55 text-[#E9EEF6]'
                    : 'border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/40 dark:bg-[#0D1422]/40 text-[#4F5E78] dark:text-[#9AA8C0] hover:border-[#2C6550]/60'
                }`}
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#26324A] bg-[#0D1422] text-[#E9EEF6]">
                  <Moon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                    Midnight ledger (Dark)
                  </p>
                  <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                    Calm slate surface for low-light desks.
                  </p>
                </div>
              </button>
            </div>
          </section>

          <section className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E9E3D6] dark:border-[#1E293F] pt-6">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE] dark:bg-[#0D1422] text-[#2C6550] dark:text-[#56A789]">
                <Smartphone className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                  Install Ordo on your phone or desktop
                </h2>
                <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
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
          <section className="rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/50 dark:bg-[#0D1422]/45 divide-y divide-[#E9E3D6] dark:divide-[#1E293F]">
            <div className="flex items-center gap-3 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] text-[#2C6550] dark:text-[#56A789]">
                <User className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                  {workspace.user?.full_name}
                </p>
                <p className="truncate text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                  {workspace.user?.email}
                </p>
              </div>
            </div>

            <div className="grid gap-4 p-4 sm:grid-cols-3 text-xs">
              <div>
                <p className="text-[#4F5E78] dark:text-[#9AA8C0]">Your role</p>
                <p className="mt-0.5 font-medium text-[#14213D] dark:text-[#E9EEF6]">
                  {workspace.role?.name}
                </p>
              </div>
              <div>
                <p className="text-[#4F5E78] dark:text-[#9AA8C0]">Workspace plan</p>
                <p className="mt-0.5 font-medium text-[#14213D] dark:text-[#E9EEF6]">
                  {workspace.plan?.name}
                </p>
              </div>
              <div>
                <p className="text-[#4F5E78] dark:text-[#9AA8C0]">Usage</p>
                <p className="mt-0.5 font-mono tabular-nums text-[#14213D] dark:text-[#E9EEF6]">
                  {workspace.usage.usersCount}/{formatLimit(workspace.plan?.max_users ?? null)} seats ·{' '}
                  {workspace.usage.contactsCount}/{formatLimit(workspace.plan?.max_contacts ?? null)} contacts
                </p>
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E9E3D6] dark:border-[#1E293F] pt-5">
            <div>
              <p className="text-sm font-medium text-[#14213D] dark:text-[#E9EEF6]">
                Sign out of Ordo
              </p>
              <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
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
