import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Pencil } from 'lucide-react';
import type { ModuleTab, Plan, Transaction, WorkspaceBootstrap } from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateTime, formatINR, formatLimit } from '../lib/format.ts';
import { loadRazorpayCheckout } from '../lib/razorpayClient.ts';
import {
  Modal,
  PageHeader,
  StatusText,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  tableHeadClass,
  tableRowClass,
  tableWrapClass,
} from './ui.tsx';

export function BillingView({
  workspace,
  onNavigate,
  onWorkspaceChanged,
  onToast,
}: {
  workspace: WorkspaceBootstrap;
  onNavigate: (tab: ModuleTab) => void;
  onWorkspaceChanged: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [billingHistory, setBillingHistory] = useState<Transaction[]>([]);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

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
        onToast(`Switched to the ${plan.name} plan.`, 'success');
        onWorkspaceChanged();
        return;
      }

      const ready = await loadRazorpayCheckout();
      if (!ready || !window.Razorpay || !res.keyId || !res.subscriptionId) {
        onToast('Unable to open checkout right now.', 'error');
        return;
      }

      const rzp = new window.Razorpay({
        key: res.keyId,
        subscription_id: res.subscriptionId,
        name: 'Ordo',
        description: `${res.planName} monthly plan`,
        prefill: {
          name: workspace.user?.full_name || '',
          email: workspace.user?.email || '',
        },
        theme: { color: '#2C6550' },
        handler: () => {
          onToast(
            'Payment submitted. Your plan will update automatically once confirmed.',
            'info'
          );
          setTimeout(onWorkspaceChanged, 3000);
        },
      });
      rzp.open();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to change your plan.', 'error');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleCancelSubscription = async () => {
    try {
      await apiFetch('/api/billing/cancel', { method: 'POST' });
      onToast(
        'Cancellation scheduled. Your plan will stay active through the end of the current month.',
        'info'
      );
      onWorkspaceChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not cancel your plan.', 'error');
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
      onToast(err instanceof Error ? err.message : 'Could not update plan.', 'error');
    }
  };

  const currentPlan = workspace.plan;

  return (
    <div className="space-y-8">
      <PageHeader
        meta={
          <>
            Current plan: <strong>{currentPlan?.name}</strong> ·{' '}
            <span className="tabular-nums">
              {workspace.usage.usersCount}/{formatLimit(currentPlan?.max_users ?? null)}
            </span>{' '}
            team seats ·{' '}
            <span className="tabular-nums">
              {workspace.usage.contactsCount}/{formatLimit(currentPlan?.max_contacts ?? null)}
            </span>{' '}
            contacts
          </>
        }
        title="Plans & billing"
        subtitle="Compare plans, check your usage, and review past subscription payments."
        actions={
          canManageBilling && workspace.subscription && currentPlan?.slug !== 'free' ? (
            <button
              type="button"
              onClick={handleCancelSubscription}
              className={secondaryButtonClass}
            >
              Cancel plan
            </button>
          ) : undefined
        }
      />

      {!razorpayReady && (
        <div className="rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F0ECE1]/60 dark:bg-[#19243A]/55 px-4 py-3 text-xs leading-relaxed text-[#4F5E78] dark:text-[#9AA8C0]">
          Paid upgrades are paused until online payments (Razorpay) are connected. Your workspace stays on the <strong>{currentPlan?.name}</strong> plan with its current limits.
        </div>
      )}

      {/* Plan comparison cards */}
      <div className="grid gap-5 md:grid-cols-3">
        {workspace.plans.map((plan) => {
          const isCurrent = plan.id === currentPlan?.id;
          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-md border p-5 ${
                isCurrent
                  ? 'border-[#2C6550] dark:border-[#56A789] bg-[#EBF4F0]/55 dark:bg-[#142B24]/40'
                  : 'border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/35 dark:bg-[#0D1422]/35'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#14213D] dark:text-[#E9EEF6]">
                      {plan.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                      {plan.tagline}
                    </p>
                  </div>
                  {workspace.isAdmin && (
                    <button
                      type="button"
                      onClick={() => openAdminEditor(plan)}
                      className="rounded-md p-1.5 text-[#4F5E78] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A]"
                      title="Edit plan pricing and limits"
                      aria-label={`Edit ${plan.name} plan`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-5 flex items-baseline gap-1">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-[#14213D] dark:text-[#E9EEF6]">
                    {formatINR(plan.price_inr_monthly, false)}
                  </span>
                  <span className="text-xs text-[#4F5E78] dark:text-[#9AA8C0]">/ month</span>
                </div>

                <ul className="mt-5 space-y-2 border-t border-[#E9E3D6] dark:border-[#1E293F] pt-4 text-xs text-[#14213D] dark:text-[#E9EEF6]">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#2C6550] dark:text-[#56A789]" />
                    <span>{formatLimit(plan.max_users)} team seats</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#2C6550] dark:text-[#56A789]" />
                    <span>{formatLimit(plan.max_contacts)} contacts</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#2C6550] dark:text-[#56A789]" />
                    <span>Dashboard &amp; activity history</span>
                  </li>
                  {plan.features.tasks && (
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#2C6550] dark:text-[#56A789]" />
                      <span>Tasks &amp; reminders</span>
                    </li>
                  )}
                  {plan.features.invoices && (
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#2C6550] dark:text-[#56A789]" />
                      <span>GST invoices &amp; online payments</span>
                    </li>
                  )}
                  {plan.features.analytics && (
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#2C6550] dark:text-[#56A789]" />
                      <span>Reports &amp; PDF downloads</span>
                    </li>
                  )}
                  {plan.features.custom_permissions && (
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#2C6550] dark:text-[#56A789]" />
                      <span>Custom team roles</span>
                    </li>
                  )}
                </ul>
              </div>

              <div className="mt-6">
                {isCurrent ? (
                  <p className="py-2 text-center text-xs font-semibold text-[#2C6550] dark:text-[#56A789]">
                    Your current plan
                  </p>
                ) : plan.price_inr_monthly > 0 && !razorpayReady ? (
                  <button
                    type="button"
                    disabled
                    className={`${secondaryButtonClass} w-full`}
                  >
                    Payments paused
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
                      ? `Switch to ${plan.name}`
                      : `Move to ${plan.name}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Billing history */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
          Subscription payment history
        </h2>
        {billingHistory.length === 0 ? (
          <p className="rounded-md border border-dashed border-[#CFC6B3] dark:border-[#2C3A57] bg-[#F8F5EE]/50 dark:bg-[#0D1422]/40 px-4 py-6 text-sm text-[#4F5E78] dark:text-[#9AA8C0]">
            No subscription charges have been recorded yet.
          </p>
        ) : (
          <div className={tableWrapClass}>
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className={tableHeadClass}>
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                  <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                  <th className="px-4 py-2.5 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {billingHistory.map((tx) => (
                  <tr key={tx.id} className={tableRowClass}>
                    <td className="px-4 py-3 font-mono tabular-nums text-[#4F5E78] dark:text-[#9AA8C0]">
                      {formatDateTime(tx.recorded_at)}
                    </td>
                    <td className="px-4 py-3 text-[#14213D] dark:text-[#E9EEF6]">
                      {tx.description || 'Monthly plan payment'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#14213D] dark:text-[#E9EEF6]">
                      {formatINR(Number(tx.amount))}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <StatusText status={tx.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Link to Settings for business profile & GST details */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/55 dark:bg-[#0D1422]/45 px-5 py-4">
        <div>
          <p className="text-sm font-medium text-[#14213D] dark:text-[#E9EEF6]">
            Business name, address &amp; GST details
          </p>
          <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
            These appear on your PDF invoices and are now managed in Settings.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className={secondaryButtonClass}
        >
          <span>Open Settings</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </section>

      {/* Admin plan pricing editor */}
      <Modal
        open={Boolean(editingPlan)}
        title={`Edit ${editingPlan?.name || ''} plan`}
        description="Update pricing and limits saved for your Ordo catalog."
        onClose={() => setEditingPlan(null)}
      >
        <form onSubmit={handleSaveAdminPlan} className="space-y-4">
          <div>
            <label className={labelClass}>Plan name</label>
            <input
              required
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Short description</label>
            <input
              value={planTagline}
              onChange={(e) => setPlanTagline(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Monthly price (INR)</label>
              <input
                type="number"
                min="0"
                required
                value={planPrice}
                onChange={(e) => setPlanPrice(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Razorpay Plan ID</label>
              <input
                value={planRzpId}
                onChange={(e) => setPlanRzpId(e.target.value)}
                className={`${inputClass} font-mono`}
                placeholder="plan_xxxxxxxx"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Max seats (blank = unlimited)</label>
              <input
                type="number"
                min="1"
                value={planMaxUsers}
                onChange={(e) => setPlanMaxUsers(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Max contacts (blank = unlimited)</label>
              <input
                type="number"
                min="1"
                value={planMaxContacts}
                onChange={(e) => setPlanMaxContacts(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingPlan(null)}
              className={secondaryButtonClass}
            >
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
