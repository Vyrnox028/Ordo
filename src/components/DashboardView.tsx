import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BarChart3,
  CheckSquare,
  FolderPlus,
  Plus,
  Receipt,
  Users,
} from 'lucide-react';
import type {
  AnalyticsData,
  DashboardSummary,
  ModuleTab,
  WorkspaceBootstrap,
} from '../shared/types.ts';
import { STAGE_LABELS } from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import {
  formatActivityAction,
  formatDateTime,
  formatINR,
  formatLimit,
} from '../lib/format.ts';
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  LoadingStatGrid,
  PageHeader,
  StatCard,
  StatusText,
  primaryButtonClass,
  secondaryButtonClass,
} from './ui.tsx';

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
  const [detailed, setDetailed] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canViewDetailed = Boolean(
    workspace.plan?.features.analytics && workspace.role?.permissions.analytics_read
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<DashboardSummary>('/api/analytics/summary');
      setSummary(data);

      if (canViewDetailed) {
        apiFetch<AnalyticsData>('/api/analytics/detailed')
          .then((d) => setDetailed(d))
          .catch(() => setDetailed(null));
      } else {
        setDetailed(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load your dashboard.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [canViewDetailed, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <div className="space-y-2 border-b border-[#DDD6C7] dark:border-[#26324A] pb-5">
          <div className="h-3 w-48 animate-pulse rounded bg-[#F0ECE1] dark:bg-[#19243A]" />
          <div className="h-7 w-56 animate-pulse rounded bg-[#F0ECE1] dark:bg-[#19243A]" />
        </div>
        <LoadingStatGrid count={4} />
        <LoadingRows rows={5} />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Business overview"
          subtitle="A clear snapshot of your money, leads, and upcoming work."
        />
        <ErrorState
          title="Could not load your overview"
          message={error}
          onRetry={load}
        />
      </div>
    );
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

  const hasMoneyData = s.revenueCollected > 0 || s.pendingPayments > 0;
  const hasTrendData = Boolean(
    detailed?.salesTrends.some((m) => m.paid > 0 || m.pending > 0)
  );
  const hasTaskChartData = s.tasksDue > 0 || s.overdueTasks > 0;
  const hasStageData = Boolean(detailed?.stageFunnel.some((item) => item.count > 0));

  const paymentsBarData = [
    { label: 'Collected', amount: s.revenueCollected, fill: '#2C6550' },
    { label: 'Waiting payment', amount: s.pendingPayments, fill: '#9A5B06' },
  ];

  const onTrackTasks = Math.max(0, s.tasksDue - s.overdueTasks);
  const taskChartData = [
    { label: 'On track', count: onTrackTasks, fill: '#2C6550' },
    { label: 'Overdue', count: s.overdueTasks, fill: '#AD2A1E' },
  ];

  const stageChartData = (detailed?.stageFunnel || []).map((item) => ({
    label: STAGE_LABELS[item.stage as keyof typeof STAGE_LABELS] || item.stage,
    count: item.count,
  }));

  return (
    <div className="space-y-8">
      <PageHeader
        meta={
          <>
            {workspace.business?.name} · {workspace.plan?.name} plan ·{' '}
            <span className="tabular-nums">
              {workspace.usage.usersCount}/{formatLimit(workspace.plan?.max_users ?? null)}
            </span>{' '}
            team seats ·{' '}
            <span className="tabular-nums">
              {workspace.usage.contactsCount}/{formatLimit(workspace.plan?.max_contacts ?? null)}
            </span>{' '}
            contacts
          </>
        }
        title="Business overview"
        subtitle="Real numbers from your customers, tasks, and invoices."
        actions={
          <>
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
              className={primaryButtonClass}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New invoice</span>
            </button>
          </>
        }
      />

      {/* 4-column clickable ledger KPI strip */}
      <section className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 divide-[#DDD6C7] dark:divide-[#26324A] rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/55 dark:bg-[#0D1422]/45 overflow-hidden">
        <div className="sm:border-r sm:border-b lg:border-b-0 border-[#DDD6C7] dark:border-[#26324A]">
          <StatCard
            label="Money collected"
            value={formatINR(s.revenueCollected)}
            hint="Confirmed paid invoices"
            tone={s.revenueCollected > 0 ? 'accent' : 'default'}
            onClick={() => onNavigate('transactions')}
          />
        </div>
        <div className="lg:border-r sm:border-b lg:border-b-0 border-[#DDD6C7] dark:border-[#26324A]">
          <StatCard
            label="Waiting for payment"
            value={formatINR(s.pendingPayments)}
            hint={`${s.totalInvoices} total invoice${s.totalInvoices === 1 ? '' : 's'}`}
            tone={s.pendingPayments > 0 ? 'warning' : 'default'}
            onClick={() => onNavigate('transactions')}
          />
        </div>
        <div className="sm:border-r border-[#DDD6C7] dark:border-[#26324A]">
          <StatCard
            label="New leads (30 days)"
            value={s.newLeads.toLocaleString('en-IN')}
            hint={`${s.totalContacts} total contact${s.totalContacts === 1 ? '' : 's'}`}
            onClick={() => onNavigate('crm')}
          />
        </div>
        <div>
          <StatCard
            label="Open tasks"
            value={s.tasksDue.toLocaleString('en-IN')}
            hint={
              s.overdueTasks > 0
                ? `${s.overdueTasks} overdue — needs attention`
                : 'Nothing overdue right now'
            }
            tone={s.overdueTasks > 0 ? 'danger' : 'default'}
            onClick={() => onNavigate('tasks')}
          />
        </div>
      </section>

      {isBrandNewWorkspace ? (
        <EmptyState
          icon={<FolderPlus className="h-5 w-5" />}
          title="Your office ledger is ready for your first record"
          description="Ordo starts completely blank with zero sample data. Add a real customer lead, create a task, or issue an invoice and your charts will update right away."
          actionLabel="Add first lead"
          onAction={() => onNavigate('crm')}
          secondaryLabel="Invite team member"
          onSecondary={() => onNavigate('team')}
        />
      ) : (
        /* Real-data Recharts section */
        <section className="grid gap-6 lg:grid-cols-2">
          {/* Chart 1: Payments Overview or 6-Month Sales Trend */}
          <div className="rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/35 dark:bg-[#0D1422]/35 p-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#E9E3D6] dark:border-[#1E293F] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                  {hasTrendData ? '6-month billing trend' : 'Payments snapshot'}
                </h2>
                <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                  {hasTrendData
                    ? 'Paid vs waiting invoices by month'
                    : 'Total collected compared with open invoices'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(hasTrendData ? 'analytics' : 'transactions')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2C6550] dark:text-[#56A789] hover:underline whitespace-nowrap shrink-0"
              >
                <span>{hasTrendData ? 'Full reports' : 'Open invoices'}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="mt-4 h-60">
              {hasTrendData && detailed ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={detailed.salesTrends}
                    margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--ordo-line)" vertical={false} />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 11, fill: 'var(--ordo-ink-muted)' }}
                      axisLine={{ stroke: 'var(--ordo-line)' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--ordo-ink-muted)' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`}
                    />
                    <Tooltip
                      formatter={(val) => formatINR(Number(val))}
                      contentStyle={{
                        backgroundColor: 'var(--ordo-sheet)',
                        borderColor: 'var(--ordo-line)',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: 'var(--ordo-ink)',
                      }}
                    />
                    <Bar dataKey="paid" name="Collected" fill="#2C6550" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="pending" name="Waiting" fill="#9A5B06" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : hasMoneyData ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={paymentsBarData}
                    margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--ordo-line)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: 'var(--ordo-ink-muted)' }}
                      axisLine={{ stroke: 'var(--ordo-line)' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--ordo-ink-muted)' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) =>
                        Number(v) >= 1000 ? `₹${Math.round(Number(v) / 1000)}k` : `₹${v}`
                      }
                    />
                    <Tooltip
                      formatter={(val) => formatINR(Number(val))}
                      contentStyle={{
                        backgroundColor: 'var(--ordo-sheet)',
                        borderColor: 'var(--ordo-line)',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: 'var(--ordo-ink)',
                      }}
                    />
                    <Bar dataKey="amount" name="Amount" radius={[3, 3, 0, 0]} maxBarSize={76}>
                      {paymentsBarData.map((entry) => (
                        <Cell key={entry.label} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full flex-col items-center justify-center rounded-md border border-dashed border-[#CFC6B3] dark:border-[#2C3A57] px-4 text-center">
                  <Receipt className="h-5 w-5 text-[#778399] dark:text-[#6D7C97]" />
                  <p className="mt-2 text-sm font-medium text-[#14213D] dark:text-[#E9EEF6]">
                    No invoices recorded yet
                  </p>
                  <p className="mt-1 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                    Create your first invoice to see payment totals here.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('transactions')}
                    className={`${secondaryButtonClass} mt-3 text-xs py-1.5`}
                  >
                    Create invoice
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Chart 2: Pipeline Stages (when Business analytics available) or Open Tasks Health */}
          <div className="rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/35 dark:bg-[#0D1422]/35 p-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#E9E3D6] dark:border-[#1E293F] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                  {hasStageData ? 'Contacts by stage' : 'Task workload'}
                </h2>
                <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                  {hasStageData
                    ? 'Where your leads and customers currently sit'
                    : 'Open tasks that are on track vs overdue'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(hasStageData ? 'crm' : 'tasks')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2C6550] dark:text-[#56A789] hover:underline whitespace-nowrap shrink-0"
              >
                <span>{hasStageData ? 'Open CRM' : 'Open tasks'}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="mt-4 h-60">
              {hasStageData ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stageChartData}
                    margin={{ top: 8, right: 8, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--ordo-line)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: 'var(--ordo-ink-muted)' }}
                      axisLine={{ stroke: 'var(--ordo-line)' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: 'var(--ordo-ink-muted)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val) => [`${val} contact${Number(val) === 1 ? '' : 's'}`, 'Count']}
                      contentStyle={{
                        backgroundColor: 'var(--ordo-sheet)',
                        borderColor: 'var(--ordo-line)',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: 'var(--ordo-ink)',
                      }}
                    />
                    <Bar dataKey="count" name="Contacts" fill="#14213D" radius={[3, 3, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              ) : hasTaskChartData ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={taskChartData}
                    margin={{ top: 8, right: 16, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--ordo-line)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: 'var(--ordo-ink-muted)' }}
                      axisLine={{ stroke: 'var(--ordo-line)' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: 'var(--ordo-ink-muted)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val) => [`${val} task${Number(val) === 1 ? '' : 's'}`, 'Count']}
                      contentStyle={{
                        backgroundColor: 'var(--ordo-sheet)',
                        borderColor: 'var(--ordo-line)',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: 'var(--ordo-ink)',
                      }}
                    />
                    <Bar dataKey="count" name="Tasks" radius={[3, 3, 0, 0]} maxBarSize={76}>
                      {taskChartData.map((entry) => (
                        <Cell key={entry.label} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full flex-col items-center justify-center rounded-md border border-dashed border-[#CFC6B3] dark:border-[#2C3A57] px-4 text-center">
                  {canViewDetailed ? (
                    <BarChart3 className="h-5 w-5 text-[#778399] dark:text-[#6D7C97]" />
                  ) : (
                    <CheckSquare className="h-5 w-5 text-[#778399] dark:text-[#6D7C97]" />
                  )}
                  <p className="mt-2 text-sm font-medium text-[#14213D] dark:text-[#E9EEF6]">
                    {canViewDetailed ? 'No contacts or tasks yet' : 'No open tasks right now'}
                  </p>
                  <p className="mt-1 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                    Add a task or customer follow-up to track your team workload here.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className={`${secondaryButtonClass} mt-3 text-xs py-1.5`}
                  >
                    Create task
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Lower two-column ledger */}
      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <div className="flex items-center justify-between border-b border-[#DDD6C7] dark:border-[#26324A] pb-3">
            <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
              Upcoming tasks
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2C6550] dark:text-[#56A789] hover:underline"
            >
              <span>See all tasks</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {s.upcomingTasks.length === 0 ? (
            <div className="flex items-center justify-between gap-4 py-7 text-sm text-[#4F5E78] dark:text-[#9AA8C0]">
              <span>You have no upcoming tasks due.</span>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="font-medium text-[#2C6550] dark:text-[#56A789] hover:underline whitespace-nowrap"
              >
                Add task
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E9E3D6] dark:divide-[#1E293F]">
              {s.upcomingTasks.map((task) => (
                <div key={task.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#14213D] dark:text-[#E9EEF6]">
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                      <span className="tabular-nums">
                        {task.due_at ? formatDateTime(task.due_at) : 'No deadline'}
                      </span>{' '}
                      · <StatusText status={task.priority} />
                    </p>
                  </div>
                  <StatusText status={task.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="flex items-center justify-between border-b border-[#DDD6C7] dark:border-[#26324A] pb-3">
            <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
              Recent updates
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2C6550] dark:text-[#56A789] hover:underline"
            >
              <span>See history</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {s.recentActivity.length === 0 ? (
            <div className="flex items-center justify-between gap-4 py-7 text-sm text-[#4F5E78] dark:text-[#9AA8C0]">
              <span>Updates will appear here as your team works in Ordo.</span>
              <button
                type="button"
                onClick={() => onNavigate('team')}
                className="inline-flex items-center gap-1 font-medium text-[#2C6550] dark:text-[#56A789] hover:underline whitespace-nowrap"
              >
                <Users className="h-3.5 w-3.5" />
                <span>Team</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E9E3D6] dark:divide-[#1E293F]">
              {s.recentActivity.map((log) => (
                <div key={log.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm text-[#14213D] dark:text-[#E9EEF6]">
                      <span className="font-medium">{log.actor_name || 'Ordo'}</span>{' '}
                      <span className="text-[#4F5E78] dark:text-[#9AA8C0]">
                        {formatActivityAction(log.action).toLowerCase()}
                      </span>
                    </p>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-[#778399] dark:text-[#6D7C97] whitespace-nowrap shrink-0">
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
