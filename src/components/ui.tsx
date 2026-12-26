import React from 'react';
import { AlertCircle, Lock, RefreshCw, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-20 right-4 z-[60] flex max-w-[calc(100vw-2rem)] sm:max-w-sm flex-col gap-2 lg:bottom-5 lg:right-5">
      {toasts.map((t) => {
        const toneClasses =
          t.tone === 'error'
            ? 'border-rose-500/35 bg-rose-50 text-rose-800 dark:border-rose-400/35 dark:bg-[#2A1619] dark:text-rose-200'
            : t.tone === 'success'
            ? 'border-emerald-500/35 bg-emerald-50 text-emerald-900 dark:border-emerald-400/35 dark:bg-[#0E261E] dark:text-emerald-200'
            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)]';
        return (
          <div
            key={t.id}
            role="status"
            className={`flex items-start justify-between gap-3 rounded-md border px-3.5 py-2.5 text-sm shadow-sm transition-opacity duration-150 ${toneClasses}`}
          >
            <span className="leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="mt-0.5 shrink-0 opacity-65 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function PageHeader({
  meta,
  title,
  subtitle,
  actions,
}: {
  meta?: React.ReactNode;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {meta && (
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            {meta}
          </p>
        )}
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--ink)]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-[var(--ink-muted)]">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function FolderTabs<T extends string>({
  tabs,
  value,
  onChange,
  rightSlot,
}: {
  tabs: Array<{ id: T; label: string; count?: number }>;
  value: T;
  onChange: (next: T) => void;
  rightSlot?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--border)]">
      <div
        role="tablist"
        className="no-scrollbar flex items-end gap-1 overflow-x-auto -mb-px"
      >
        {tabs.map((tab) => {
          const active = tab.id === value;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(tab.id)}
              className={`relative whitespace-nowrap shrink-0 rounded-t-md border px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors duration-150 ${
                active
                  ? 'z-10 border-[var(--border)] border-b-[var(--surface)] bg-[var(--surface)] text-[var(--ink)]'
                  : 'border-transparent bg-[var(--surface-sunken)]/70 text-[var(--ink-muted)] hover:bg-[var(--surface-sunken)] hover:text-[var(--ink)]'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                    active
                      ? 'text-[var(--accent-text)]'
                      : 'text-[var(--ink-muted)] opacity-75'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {rightSlot && <div className="pb-2 shrink-0">{rightSlot}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  tone?: 'default' | 'accent' | 'warning' | 'danger';
  onClick?: () => void;
}) {
  const hintColor =
    tone === 'danger'
      ? 'text-rose-700 dark:text-rose-400'
      : tone === 'warning'
      ? 'text-amber-700 dark:text-amber-400'
      : tone === 'accent'
      ? 'text-[var(--accent-text)]'
      : 'text-[var(--ink-muted)]';

  const content = (
    <>
      <p className="text-xs font-medium text-[var(--ink-muted)]">{label}</p>
      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-[var(--ink)]">
        {value}
      </p>
      <p className={`mt-1 text-xs ${hintColor}`}>{hint}</p>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full p-5 text-left transition-colors duration-150 hover:bg-[var(--surface-sunken)]/75"
      >
        {content}
      </button>
    );
  }

  return <div className="p-5">{content}</div>;
}

export function Modal({
  open,
  title,
  description,
  onClose,
  maxWidth = 'max-w-lg',
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040811]/70 backdrop-blur-[2px] p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} my-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface-sunken)]/70 px-5 py-4 rounded-t-lg">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--ink)]">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)] shrink-0"
            aria-label="Close window"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#040811]/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface-sunken)]/70 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-[var(--ink)]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)] shrink-0"
            aria-label="Close panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-[var(--border)] bg-[var(--surface-sunken)]/55 px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--accent-text)]">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-semibold text-[var(--ink)]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[var(--ink-muted)]">
        {description}
      </p>
      {(actionLabel || secondaryLabel) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {actionLabel && onAction && (
            <button type="button" onClick={onAction} className={primaryButtonClass}>
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondary && (
            <button type="button" onClick={onSecondary} className={secondaryButtonClass}>
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ErrorState({
  title = 'Could not load this section',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-rose-500/30 bg-rose-500/5 px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-rose-500/30 bg-[var(--surface)] text-rose-600 dark:text-rose-400">
        <AlertCircle className="h-4 w-4" />
      </div>
      <h3 className="text-sm font-semibold text-[var(--ink)]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[var(--ink-muted)] dark:text-rose-200/90">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className={`${secondaryButtonClass} mt-4`}>
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Try again</span>
        </button>
      )}
    </div>
  );
}

export function PlanGateBanner({
  featureName,
  requiredPlan,
  currentPlan,
  onUpgrade,
}: {
  featureName: string;
  requiredPlan: string;
  currentPlan: string;
  onUpgrade: () => void;
}) {
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-sunken)]/60 px-6 py-12 text-center">
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)]">
        <Lock className="h-4 w-4" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-[var(--ink)]">
        {featureName} is part of the {requiredPlan} plan
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[var(--ink-muted)]">
        You are currently using the <strong className="text-[var(--ink)]">{currentPlan}</strong> plan. Upgrade when you are ready to unlock {featureName.toLowerCase()} for your business.
      </p>
      <button type="button" onClick={onUpgrade} className={`${primaryButtonClass} mt-5`}>
        Compare plans
      </button>
    </div>
  );
}

export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  const color =
    s === 'paid' || s === 'active' || s === 'won' || s === 'done' || s === 'sent'
      ? 'text-emerald-700 dark:text-emerald-400'
      : s === 'pending' || s === 'proposal' || s === 'in_progress' || s === 'high' || s === 'qualified'
      ? 'text-amber-700 dark:text-amber-400'
      : s === 'failed' || s === 'lost' || s === 'halted' || s === 'urgent' || s === 'refunded'
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-[var(--ink-muted)]';

  const labelMap: Record<string, string> = {
    in_progress: 'In progress',
    todo: 'To do',
    done: 'Done',
    skipped_unconfigured: 'Email not set up',
    status_change: 'Stage update',
  };
  const label = labelMap[s] || s.replaceAll('_', ' ');

  return (
    <span className={`text-xs font-medium capitalize whitespace-nowrap ${color}`}>
      {label}
    </span>
  );
}

export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 py-2" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-10 w-full animate-pulse rounded-md border border-[var(--border-subtle)] bg-[var(--surface-sunken)]/80"
        />
      ))}
    </div>
  );
}

export function LoadingStatGrid({ count = 4 }: { count?: number }) {
  const colsClass =
    count === 2
      ? 'lg:grid-cols-2'
      : count === 3
      ? 'lg:grid-cols-3'
      : 'lg:grid-cols-4';
  return (
    <div className={`grid grid-cols-1 gap-px sm:grid-cols-2 ${colsClass} rounded-md border border-[var(--border)] bg-[var(--border)] overflow-hidden`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="bg-[var(--surface)] p-5 space-y-2.5">
          <div className="h-3 w-24 animate-pulse rounded bg-[var(--surface-sunken)]" />
          <div className="h-7 w-32 animate-pulse rounded bg-[var(--surface-sunken)]" />
          <div className="h-3 w-28 animate-pulse rounded bg-[var(--surface-sunken)]" />
        </div>
      ))}
    </div>
  );
}

export const inputClass =
  'w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]/40 transition-colors duration-150';

export const labelClass =
  'block text-xs font-medium text-[var(--ink-muted)] mb-1.5';

export const primaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-105 disabled:opacity-50 transition-all duration-150 whitespace-nowrap shrink-0';

export const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-sunken)] disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0';

export const dangerButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-rose-500/35 bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0';

export const tableWrapClass =
  'overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)]';

export const tableHeadClass =
  'border-b border-[var(--border)] bg-[var(--surface-sunken)]/80 text-xs font-medium text-[var(--ink-muted)]';

export const tableRowClass =
  'border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--surface-sunken)]/55 transition-colors duration-100';
