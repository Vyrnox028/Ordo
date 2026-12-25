import React, { useEffect, useState } from 'react';
import { Check, Pencil } from 'lucide-react';
import type { Plan, Transaction, WorkspaceBootstrap } from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateTime, formatINR, formatLimit } from '../lib/format.ts';
import { loadRazorpayCheckout } from '../lib/razorpayClient.ts';
import {
  Modal,
  StatusText,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './ui.tsx';

export function BillingView({
  workspace,
  onWorkspaceChanged,
  onToast,
}: {
  workspace: WorkspaceBootstrap;
  onWorkspaceChanged: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [billingHistory, setBillingHistory] = useState<Transaction[]>([]);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // Business profile form
  const [bizName, setBizName] = useState(workspace.business?.name || '');
  const [bizGstin, setBizGstin] = useState(workspace.business?.gstin || '');
  const [bizPhone, setBizPhone] = useState(workspace.business?.phone || '');
  const [bizEmail, setBizEmail] = useState(workspace.business?.email || '');
  const [bizAddress, setBizAddress] = useState(workspace.business?.address || '');
  const [savingBiz, setSavingBiz] = useState(false);

  // Admin plan editor fields
  const [planName, setPlanName] = useState('');
  const [planTagline, setPlanTagline] = useState('');
  const [planPrice, setPlanPrice] = useState('0');
  const [planRzpId, setPlanRzpId] = useState('');
  const [planMaxUsers, setPlanMaxUsers] = useState('');
  const [planMaxContacts, setPlanMaxContacts] = useState('');

  const canManageBilling = Boolean(workspace.role?.permissions.billing_manage);
  const razorpayReady = Boolean(workspace.configStatus.razorpayConfigured);

  useEffect(() => {
    apiFetch<{ transactions: Transaction[] }>('/api/transactions')
      .then((d) => setBillingHistory(d.transactions.filter((t) => t.kind === 'subscription')))
      .catch(() => {});
  }, [workspace.plan?.id]);

  const handleSelectPlan = async (plan: Plan) => {
    setSubmittingId(plan.id);
    try {
      const res = await apiFetch<{
        immediate: boolean;
        keyId?: string;
        subscriptionId?: string;
        planName?: string;
      }>('/api/billing/subscribe', {
        method: 'POST',
        body: JSON.stringify({ planId: plan.id }),
      });

      if (res.immediate) {
        onToast(`Switched to ${plan.name} plan.`, 'success');
        onWorkspaceChanged();
        return;
      }

      const ready = await loadRazorpayCheckout();
      if (!ready || !window.Razorpay || !res.keyId || !res.subscriptionId) {
        onToast('Unable to open Razorpay Checkout.', 'error');
        return;
      }

      const rzp = new window.Razorpay({
        key: res.keyId,
        subscription_id: res.subscriptionId,
        name: 'Ordo',
        description: `${res.planName} monthly subscription`,
        prefill: {
          name: workspace.user?.full_name || '',
          email: workspace.user?.email || '',
        },
        theme: { color: '#2F6652' },
        handler: () => {
          onToast(
            'Subscription checkout submitted. Plan updates once the server verifies the Razorpay webhook.',
            'info'
          );
          setTimeout(onWorkspaceChanged, 3000);
        },
      });
      rzp.open();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to change subscription plan.', 'error');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleCancelSubscription = async () => {
    try {
      await apiFetch('/api/billing/cancel', { method: 'POST' });
      onToast('Cancellation requested. Plan will remain active through the current period.', 'info');
      onWorkspaceChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to cancel subscription.', 'error');
    }
  };

  const openAdminEditor = (p: Plan) => {
    setEditingPlan(p);
    setPlanName(p.name);
    setPlanTagline(p.tagline);
    setPlanPrice(String(p.price_inr_monthly));
    setPlanRzpId(p.razorpay_plan_id || '');
    setPlanMaxUsers(p.max_users === null ? '' : String(p.max_users));
    setPlanMaxContacts(p.max_contacts === null ? '' : String(p.max_contacts));
  };

  const handleSaveAdminPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    try {
      await apiFetch(`/api/admin/plans/${editingPlan.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: planName,
          tagline: planTagline,
          price_inr_monthly: Number(planPrice),
          razorpay_plan_id: planRzpId || null,
          max_users: planMaxUsers.trim() === '' ? null : Number(planMaxUsers),
          max_contacts: planMaxContacts.trim() === '' ? null : Number(planMaxContacts),
        }),
      });
      setEditingPlan(null);
      onWorkspaceChanged();
      onToast('Plan pricing and limits updated.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update plan.', 'error');
    }
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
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
      onToast('Business profile saved.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save business profile.', 'error');
    } finally {
      setSavingBiz(false);
    }
  };

  const currentPlan = workspace.plan;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-5">
        <div>
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">
            Current plan: <strong>{currentPlan?.name}</strong> ·{' '}
            {workspace.usage.usersCount} / {formatLimit(currentPlan?.max_users ?? null)} users ·{' '}
            {workspace.usage.contactsCount} / {formatLimit(currentPlan?.max_contacts ?? null)} contacts
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#14213D] dark:text-[#E8EDF5]">
            Billing &amp; plans
          </h1>
        </div>
        {canManageBilling && workspace.subscription && currentPlan?.slug !== 'free' && (
          <button type="button" onClick={handleCancelSubscription} className={secondaryButtonClass}>
            Cancel subscription
          </button>
        )}
      </div>

      {!razorpayReady && (
        <div className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/50 px-4 py-3 text-xs text-[#52607A] dark:text-[#9AA7BE]">
          Paid plan upgrades are locked until Razorpay test keys and webhook secrets are configured. Your workspace remains on the <strong>{currentPlan?.name}</strong> plan with all server limits active.
        </div>
      )}

      {/* Plan cards */}
      <div className="grid gap-5 md:grid-cols-3">
        {workspace.plans.map((plan) => {
          const isCurrent = plan.id === currentPlan?.id;
          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-md border p-5 ${
                isCurrent
                  ? 'border-[#2F6652] dark:border-[#4F9B7F] bg-[#F1F7F4]/50 dark:bg-[#13261F]/35'
                  : 'border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#14213D] dark:text-[#E8EDF5]">
                      {plan.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#52607A] dark:text-[#9AA7BE]">{plan.tagline}</p>
                  </div>
                  {workspace.isAdmin && (
                    <button
                      type="button"
                      onClick={() => openAdminEditor(plan)}
                      className="rounded p-1.5 text-[#52607A] hover:bg-[#F3F1EC] dark:hover:bg-[#1B2740]"
                      title="Edit plan price and limits"
                      aria-label={`Edit ${plan.name} plan`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-5 flex items-baseline gap-1">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
                    {formatINR(plan.price_inr_monthly, false)}
                  </span>
                  <span className="text-xs text-[#52607A] dark:text-[#9AA7BE]">/ month</span>
                </div>

                <ul className="mt-5 space-y-2 border-t border-[#DDD9CE] dark:border-[#27344E] pt-4 text-xs text-[#14213D] dark:text-[#E8EDF5]">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#2F6652] dark:text-[#4F9B7F]" />
                    <span>{formatLimit(plan.max_users)} team users</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#2F6652] dark:text-[#4F9B7F]" />
                    <span>{formatLimit(plan.max_contacts)} CRM contacts</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#2F6652] dark:text-[#4F9B7F]" />
                    <span>Dashboard &amp; audit trail</span>
                  </li>
                  {plan.features.tasks && (
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-[#2F6652] dark:text-[#4F9B7F]" />
                      <span>Tasks &amp; reminders</span>
                    </li>
                  )}
                  {plan.features.invoices && (
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-[#2F6652] dark:text-[#4F9B7F]" />
                      <span>GST invoices &amp; Razorpay payments</span>
                    </li>
                  )}
                  {plan.features.analytics && (
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-[#2F6652] dark:text-[#4F9B7F]" />
                      <span>Full analytics &amp; PDF reports</span>
                    </li>
                  )}
                  {plan.features.custom_permissions && (
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-[#2F6652] dark:text-[#4F9B7F]" />
                      <span>Custom role permissions</span>
                    </li>
                  )}
                </ul>
              </div>

              <div className="mt-6">
                {isCurrent ? (
                  <p className="py-2 text-center text-xs font-semibold text-[#2F6652] dark:text-[#4F9B7F]">
                    Active plan
                  </p>
                ) : plan.price_inr_monthly > 0 && !razorpayReady ? (
                  <button
                    type="button"
                    disabled
                    className={`${secondaryButtonClass} w-full`}
                  >
                    Razorpay required
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canManageBilling || submittingId === plan.id}
                    onClick={() => handleSelectPlan(plan)}
                    className={`${
                      plan.price_inr_monthly > (currentPlan?.price_inr_monthly ?? 0)
                        ? primaryButtonClass
                        : secondaryButtonClass
                    } w-full`}
                  >
                    {submittingId === plan.id
                      ? 'Opening...'
                      : plan.price_inr_monthly > (currentPlan?.price_inr_monthly ?? 0)
                      ? `Upgrade to ${plan.name}`
                      : `Downgrade to ${plan.name}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Billing history */}
      <section>
        <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5] border-b border-[#DDD9CE] dark:border-[#27344E] pb-2">
          Billing history
        </h2>
        {billingHistory.length === 0 ? (
          <p className="py-6 text-sm text-[#52607A] dark:text-[#9AA7BE]">
            No subscription charges recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <tbody className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
                {billingHistory.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 font-mono text-[#52607A] dark:text-[#9AA7BE]">
                      {formatDateTime(tx.recorded_at)}
                    </td>
                    <td className="py-3 text-[#14213D] dark:text-[#E8EDF5]">
                      {tx.description || 'Subscription payment'}
                    </td>
                    <td className="py-3 font-mono text-right tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
                      {formatINR(Number(tx.amount))}
                    </td>
                    <td className="py-3 text-right">
                      <StatusText status={tx.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Business profile */}
      {canManageBilling && (
        <section className="border-t border-[#DDD9CE] dark:border-[#27344E] pt-6">
          <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5]">
            Business profile &amp; GST details
          </h2>
          <p className="mt-0.5 text-xs text-[#52607A] dark:text-[#9AA7BE]">
            Displayed on generated PDF invoices and receipts.
          </p>
          <form onSubmit={handleSaveBusiness} className="mt-4 grid max-w-2xl gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Business name</label>
              <input required value={bizName} onChange={(e) => setBizName(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>GSTIN (optional)</label>
              <input value={bizGstin} onChange={(e) => setBizGstin(e.target.value.toUpperCase())} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Contact email</label>
              <input type="email" value={bizEmail} onChange={(e) => setBizEmail(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Phone</label>
              <input value={bizPhone} onChange={(e) => setBizPhone(e.target.value)} className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Registered address</label>
              <input value={bizAddress} onChange={(e) => setBizAddress(e.target.value)} className={inputClass} />
            </div>
            <div>
              <button type="submit" disabled={savingBiz} className={primaryButtonClass}>
                {savingBiz ? 'Saving...' : 'Save business profile'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Admin plan pricing editor */}
      <Modal
        open={Boolean(editingPlan)}
        title={`Edit ${editingPlan?.name || ''} plan`}
        description="Admin-only configuration persisted directly in PostgreSQL."
        onClose={() => setEditingPlan(null)}
      >
        <form onSubmit={handleSaveAdminPlan} className="space-y-4">
          <div>
            <label className={labelClass}>Plan name</label>
            <input required value={planName} onChange={(e) => setPlanName(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Tagline</label>
            <input value={planTagline} onChange={(e) => setPlanTagline(e.target.value)} className={inputClass} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Monthly price (INR)</label>
              <input type="number" min="0" required value={planPrice} onChange={(e) => setPlanPrice(e.target.value)} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Razorpay Plan ID</label>
              <input value={planRzpId} onChange={(e) => setPlanRzpId(e.target.value)} className={`${inputClass} font-mono`} placeholder="plan_xxxxxxxx" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Max users (blank = unlimited)</label>
              <input type="number" min="1" value={planMaxUsers} onChange={(e) => setPlanMaxUsers(e.target.value)} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Max contacts (blank = unlimited)</label>
              <input type="number" min="1" value={planMaxContacts} onChange={(e) => setPlanMaxContacts(e.target.value)} className={`${inputClass} font-mono`} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditingPlan(null)} className={secondaryButtonClass}>
              Cancel
            </button>
            <button type="submit" className={primaryButtonClass}>
              Save plan
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
