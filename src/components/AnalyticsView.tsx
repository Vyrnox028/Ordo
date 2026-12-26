import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Download, Lock } from 'lucide-react';
import type { AnalyticsData, ModuleTab, WorkspaceBootstrap } from '../shared/types.ts';
import { STAGE_LABELS } from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import { downloadAnalyticsPDF } from '../lib/pdf.ts';
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  LoadingStatGrid,
  PageHeader,
  PlanGateBanner,
  StatCard,
  secondaryButtonClass,
  tableHeadClass,
  tableRowClass,
  tableWrapClass,
} from './ui.tsx';

export function AnalyticsView({
  workspace,
  onNavigate,
  onToast,
}: {
  workspace: WorkspaceBootstrap;
  onNavigate: (tab: ModuleTab) => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const hasFeature = Boolean(workspace.plan?.features.analytics);
  const canRead = Boolean(workspace.role?.permissions.analytics_read);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(hasFeature && canRead);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!hasFeature || !canRead) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AnalyticsData>('/api/analytics/detailed');
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load reports.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [hasFeature, canRead, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  if (!hasFeature) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Reports & insights"
          subtitle="See your monthly sales, lead stages, and team progress."
        />
        <PlanGateBanner
          featureName="Sales & team reports"
          requiredPlan="Business"
          currentPlan={workspace.plan?.name || 'Free'}
          onUpgrade={() => onNavigate('billing')}
        />
      </div>
    );
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Reports & insights"
          subtitle="See your monthly sales, lead stages, and team progress."
        />
        <EmptyState
          icon={<Lock className="h-5 w-5" />}
          title="Reports access is limited"
          description="Your role does not currently include reports. Ask your business owner to update your access in Team settings."
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2 border-b border-[#DDD6C7] dark:border-[#26324A] pb-5">
          <div className="h-3 w-48 animate-pulse rounded bg-[#F0ECE1] dark:bg-[#19243A]" />
          <div className="h-7 w-44 animate-pulse rounded bg-[#F0ECE1] dark:bg-[#19243A]" />
        </div>
        <LoadingStatGrid count={3} />
        <LoadingRows rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Reports & insights"
          subtitle="See your monthly sales, lead stages, and team progress."
        />
        <ErrorState title="Could not load reports" message={error} onRetry={load} />
      </div>
    );
  }

  if (!data) return null;

  const hasAnyData =
    data.salesTrends.some((t) => t.paid > 0 || t.pending > 0) ||
    data.stageFunnel.some((s) => s.count > 0);

  const funnelData = data.stageFunnel.map((item) => ({
    ...item,
    label: STAGE_LABELS[item.stage as keyof typeof STAGE_LABELS] || item.stage,
  }));

  return (
    <div className="space-y-8">
      <PageHeader
        meta="Monthly collections, lead conversion, and team progress"
        title="Reports & insights"
        subtitle="Built strictly from your real invoices, contacts, and completed tasks."
        actions={
          <button
            type="button"
            onClick={() => workspace.business && downloadAnalyticsPDF(workspace.business, data)}
            className={secondaryButtonClass}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PDF</span>
          </button>
        }
      />

      {/* 3-column ledger metrics */}
      <section className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-y-0 sm:divide-x divide-[#DDD6C7] dark:divide-[#26324A] rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/55 dark:bg-[#0D1422]/45 overflow-hidden">
        <StatCard
          label="Lead conversion rate"
          value={`${data.conversionRate}%`}
          hint="Share of contacts marked won"
          tone={data.conversionRate > 0 ? 'accent' : 'default'}
        />
        <StatCard
          label="Average won deal"
          value={formatINR(data.avgDealValue)}
          hint="Across closed deals"
        />
        <StatCard
          label="Team members tracked"
          value={String(data.teamPerformance.length)}
          hint="Active people in this workspace"
        />
      </section>

      {!hasAnyData ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No report data yet"
          description="As soon as you add contacts, complete tasks, or issue invoices, your charts will appear here automatically."
          actionLabel="Add first lead"
          onAction={() => onNavigate('crm')}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/35 dark:bg-[#0D1422]/35 p-5">
            <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
              Sales over the last 6 months
            </h2>
            <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
              Collected vs waiting invoice amounts (INR)
            </p>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.salesTrends} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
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
                    tickFormatter={(v) =>
                      Number(v) >= 1000 ? `₹${Math.round(Number(v) / 1000)}k` : `₹${v}`
                    }
                  />
                  <Tooltip
                    formatter={(value: unknown) => formatINR(Number(value || 0), false)}
                    contentStyle={{
                      backgroundColor: 'var(--ordo-sheet)',
                      borderColor: 'var(--ordo-line)',
                      borderRadius: '6px',
                      color: 'var(--ordo-ink)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="paid" name="Collected" fill="#2C6550" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="pending" name="Waiting" fill="#9A5B06" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/35 dark:bg-[#0D1422]/35 p-5">
            <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
              Contacts by stage
            </h2>
            <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
              How many people are in each stage right now
            </p>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnelData} layout="vertical" margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--ordo-line)" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: 'var(--ordo-ink-muted)' }}
                    axisLine={{ stroke: 'var(--ordo-line)' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={76}
                    tick={{ fontSize: 11, fill: 'var(--ordo-ink-muted)' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--ordo-sheet)',
                      borderColor: 'var(--ordo-line)',
                      borderRadius: '6px',
                      color: 'var(--ordo-ink)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Contacts" fill="#14213D" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* Team performance table */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
          Team progress
        </h2>
        <div className={tableWrapClass}>
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className={tableHeadClass}>
              <tr>
                <th className="px-4 py-2.5 font-medium">Team member</th>
                <th className="px-4 py-2.5 text-right font-medium">Contacts handled</th>
                <th className="px-4 py-2.5 text-right font-medium">Deals won</th>
                <th className="px-4 py-2.5 text-right font-medium">Tasks finished</th>
              </tr>
            </thead>
            <tbody>
              {data.teamPerformance.map((m) => (
                <tr key={m.userId} className={tableRowClass}>
                  <td className="px-4 py-3 font-medium text-[#14213D] dark:text-[#E9EEF6]">
                    {m.name}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#4F5E78] dark:text-[#9AA8C0]">
                    {m.leadsCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-medium tabular-nums text-[#2C6550] dark:text-[#56A789]">
                    {m.wonCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#4F5E78] dark:text-[#9AA8C0]">
                    {m.tasksCompleted} / {m.tasksTotal}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
