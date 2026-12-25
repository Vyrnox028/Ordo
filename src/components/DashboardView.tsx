import { useEffect, useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import type { DashboardSummary, ModuleTab, WorkspaceBootstrap } from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateTime, formatINR, formatLimit } from '../lib/format.ts';
import { EmptyState, LoadingRows, StatusText, secondaryButtonClass } from './ui.tsx';

export function DashboardView({
  workspace,
  onNavigate,
  onToast,
}: {
  workspace: WorkspaceBootstrap;
  onNavigate: (tab: ModuleTab) => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<DashboardSummary>('/api/analytics/summary');
      setSummary(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !summary) {
    return <LoadingRows rows={6} />;
  }

  const s = summary || {
    revenueCollected: 0,
    pendingPayments: 0,
    newLeads: 0,
    tasksDue: 0,
    overdueTasks: 0,
    totalContacts: 0,
    totalInvoices: 0,
    recentActivity: [],
    upcomingTasks: [],
  };

  const isBrandNewWorkspace =
    s.totalContacts === 0 && s.totalInvoices === 0 && s.tasksDue === 0;

  return (
    <div className="space-y-8">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-5">
        <div>
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">
            {workspace.business?.name} · {workspace.plan?.name} plan ·{' '}
            {workspace.usage.usersCount} / {formatLimit(workspace.plan?.max_users ?? null)} users ·{' '}
            {workspace.usage.contactsCount} / {formatLimit(workspace.plan?.max_contacts ?? null)} contacts
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#14213D] dark:text-[#E8EDF5]">
            Workspace overview
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('crm')}
            className={secondaryButtonClass}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add lead</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className={secondaryButtonClass}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create task</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className={secondaryButtonClass}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New invoice</span>
          </button>
        </div>
      </div>

      {/* 4-column flat ledger KPI strip */}
      <section className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4 divide-[#DDD9CE] dark:divide-[#27344E] rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5]/70 dark:bg-[#0E1524]/50">
        <div className="p-5">
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">Revenue collected</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
            {formatINR(s.revenueCollected)}
          </p>
          <p className="mt-1 text-xs text-[#52607A] dark:text-[#9AA7BE]">
            Confirmed invoice payments
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">Pending payments</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
            {formatINR(s.pendingPayments)}
          </p>
          <p className="mt-1 text-xs text-[#52607A] dark:text-[#9AA7BE]">
            {s.totalInvoices} total invoice{s.totalInvoices === 1 ? '' : 's'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">New leads (30 days)</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
            {s.newLeads.toLocaleString('en-IN')}
          </p>
          <p className="mt-1 text-xs text-[#52607A] dark:text-[#9AA7BE]">
            {s.totalContacts} total CRM contact{s.totalContacts === 1 ? '' : 's'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">Open tasks due</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
            {s.tasksDue.toLocaleString('en-IN')}
          </p>
          <p className={`mt-1 text-xs ${s.overdueTasks > 0 ? 'text-[#B42318] dark:text-[#F07167]' : 'text-[#52607A] dark:text-[#9AA7BE]'}`}>
            {s.overdueTasks > 0 ? `${s.overdueTasks} overdue` : 'No overdue tasks'}
          </p>
        </div>
      </section>

      {isBrandNewWorkspace && (
        <EmptyState
          title="Your workspace is ready and completely empty"
          description="Ordo never inserts demo or sample data. Start adding your real leads, contacts, tasks, invoices, or teammates to populate your ledger."
          actionLabel="Add first lead"
          onAction={() => onNavigate('crm')}
          secondaryLabel="Invite team member"
          onSecondary={() => onNavigate('team')}
        />
      )}

      {/* Lower two-column ledger */}
      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <div className="flex items-center justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-3">
            <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5]">
              Tasks due
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2F6652] dark:text-[#4F9B7F] hover:underline"
            >
              <span>Open tasks</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {s.upcomingTasks.length === 0 ? (
            <div className="py-8 text-sm text-[#52607A] dark:text-[#9AA7BE]">
              No pending tasks right now.{' '}
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="font-medium text-[#2F6652] dark:text-[#4F9B7F] hover:underline"
              >
                Create a task
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
              {s.upcomingTasks.map((task) => (
                <div key={task.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#14213D] dark:text-[#E8EDF5]">
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#52607A] dark:text-[#9AA7BE]">
                      {task.due_at ? formatDateTime(task.due_at) : 'No deadline'} ·{' '}
                      <StatusText status={task.priority} />
                    </p>
                  </div>
                  <StatusText status={task.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="flex items-center justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-3">
            <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5]">
              Recent activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2F6652] dark:text-[#4F9B7F] hover:underline"
            >
              <span>View audit log</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {s.recentActivity.length === 0 ? (
            <div className="py-8 text-sm text-[#52607A] dark:text-[#9AA7BE]">
              Activity will appear automatically as your team updates records.
            </div>
          ) : (
            <div className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
              {s.recentActivity.map((log) => (
                <div key={log.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm text-[#14213D] dark:text-[#E8EDF5]">
                      <span className="font-medium">{log.actor_name || 'System'}</span>{' '}
                      <span className="text-[#52607A] dark:text-[#9AA7BE]">
                        {log.action.replaceAll('.', ' · ').replaceAll('_', ' ')}
                      </span>
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-[#52607A] dark:text-[#9AA7BE] whitespace-nowrap shrink-0">
                    {formatDateTime(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
