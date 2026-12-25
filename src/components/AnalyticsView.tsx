import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import type { AnalyticsData, ModuleTab, WorkspaceBootstrap } from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import { downloadAnalyticsPDF } from '../lib/pdf.ts';
import {
  EmptyState,
  LoadingRows,
  PlanGateBanner,
  secondaryButtonClass,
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

  useEffect(() => {
    if (!hasFeature || !canRead) return;
    setLoading(true);
    apiFetch<AnalyticsData>('/api/analytics/detailed')
      .then(setData)
      .catch((err) => onToast(err instanceof Error ? err.message : 'Unable to load analytics.', 'error'))
      .finally(() => setLoading(false));
  }, [hasFeature, canRead]);

  if (!hasFeature) {
    return (
      <PlanGateBanner
        featureName="Sales & team analytics"
        requiredPlan="Business"
        currentPlan={workspace.plan?.name || 'Free'}
        onUpgrade={() => onNavigate('billing')}
      />
    );
  }

  if (!canRead) {
    return (
      <EmptyState
        title="Analytics permission required"
        description="Your current role does not include analytics access. Ask your workspace Owner to update permissions."
      />
    );
  }

  if (loading) return <LoadingRows rows={6} />;
  if (!data) return null;

  const hasAnyData =
    data.salesTrends.some((t) => t.paid > 0 || t.pending > 0) ||
    data.stageFunnel.some((s) => s.count > 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-5">
        <div>
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">
            Sales trends, lead conversion funnel &amp; team performance
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#14213D] dark:text-[#E8EDF5]">
            Analytics
          </h1>
        </div>
        <button
          type="button"
          onClick={() => workspace.business && downloadAnalyticsPDF(workspace.business, data)}
          className={secondaryButtonClass}
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export PDF report</span>
        </button>
      </div>

      {/* Summary metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5]/70 dark:bg-[#0E1524]/40 divide-y sm:divide-y-0 sm:divide-x divide-[#DDD9CE] dark:divide-[#27344E]">
        <div className="p-5">
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">Lead conversion rate</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
            {data.conversionRate}%
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">Average won deal value</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
            {formatINR(data.avgDealValue)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">Active team members tracked</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
            {data.teamPerformance.length}
          </p>
        </div>
      </div>

      {!hasAnyData ? (
        <EmptyState
          title="No analytics data yet"
          description="Once you add CRM contacts, complete tasks, and issue paid or pending invoices, real trends will chart here automatically."
          actionLabel="Add lead"
          onAction={() => onNavigate('crm')}
        />
      ) : (
        <div className="grid gap-8 lg:grid-cols-2">
          <section className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] p-5">
            <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5]">
              Sales trends (last 6 months)
            </h2>
            <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">Paid vs pending INR</p>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.salesTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DDD9CE" strokeOpacity={0.5} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#52607A' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#52607A' }} />
                  <Tooltip
                    formatter={(value: unknown) => formatINR(Number(value || 0), false)}
                    contentStyle={{
                      backgroundColor: '#14213D',
                      border: 'none',
                      borderRadius: '6px',
                      color: '#FAF9F5',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="paid" name="Paid" fill="#2F6652" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="pending" name="Pending" fill="#9AA7BE" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] p-5">
            <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5]">
              Pipeline funnel by stage
            </h2>
            <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">Contact count per stage</p>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.stageFunnel} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#DDD9CE" strokeOpacity={0.5} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#52607A' }} />
                  <YAxis type="category" dataKey="stage" width={74} tick={{ fontSize: 11, fill: '#52607A' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#14213D',
                      border: 'none',
                      borderRadius: '6px',
                      color: '#FAF9F5',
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
      <section>
        <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5] border-b border-[#DDD9CE] dark:border-[#27344E] pb-2">
          Team performance
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-b border-[#DDD9CE] dark:border-[#27344E] text-xs text-[#52607A] dark:text-[#9AA7BE]">
              <tr>
                <th className="py-2.5 pr-4 font-medium">Member</th>
                <th className="py-2.5 px-4 text-right font-medium">Contacts assigned</th>
                <th className="py-2.5 px-4 text-right font-medium">Deals won</th>
                <th className="py-2.5 pl-4 text-right font-medium">Tasks completed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
              {data.teamPerformance.map((m) => (
                <tr key={m.userId}>
                  <td className="py-3 pr-4 font-medium text-[#14213D] dark:text-[#E8EDF5]">{m.name}</td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{m.leadsCount}</td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#2F6652] dark:text-[#4F9B7F]">
                    {m.wonCount}
                  </td>
                  <td className="py-3 pl-4 text-right font-mono text-xs tabular-nums">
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
