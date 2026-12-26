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
            ? 'border-rose-400/40 bg-[#261126] text-rose-200'
            : t.tone === 'success'
            ? 'border-[#38D5FF]/40 bg-[#0D1E42] text-[#D7F4FF]'
            : 'border-[#2A2F6B] bg-[#11143A] text-white';
        return (
          <div
            key={t.id}
            role="status"
            className={`flex items-start justify-between gap-3 rounded-[14px] border px-4 py-3 text-sm shadow-xl shadow-black/40 transition-opacity duration-150 ${toneClasses}`}
          >
            <span className="leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="mt-0.5 shrink-0 opacity-70 hover:opacity-100"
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
    <div className="flex flex-col gap-4 border-b border-[#2A2F6B]/70 pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {meta && (
          <p className="text-xs font-medium text-[#B4B8D9]">
            {meta}
          </p>
        )}
        <h1 className="mt-1 font-display text-2xl sm:text-[26px] font-bold tracking-tight text-white">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-[#B4B8D9]">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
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
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#2A2F6B]/70 pb-3">
      <div
        role="tablist"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto"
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
              className={`relative whitespace-nowrap shrink-0 rounded-full border px-4 py-1.5 text-xs sm:text-sm font-medium transition-all duration-150 ${
                active
                  ? 'ordo-gradient-bg border-transparent text-white shadow-[0_0_18px_rgba(59,130,246,0.35)]'
                  : 'border-[#2A2F6B] bg-[#0B0E2B]/70 text-[#B4B8D9] hover:border-[#3B82F6]/60 hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                    active ? 'text-white/90' : 'text-[#38D5FF]'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
  icon,
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  tone?: 'default' | 'accent' | 'warning' | 'danger';
  icon?: React.ReactNode;
  onClick?: () => void;
}) {
  const hintColor =
    tone === 'danger'
      ? 'text-rose-400'
      : tone === 'warning'
      ? 'text-amber-300'
      : tone === 'accent'
      ? 'text-[#38D5FF]'
      : 'text-[#B4B8D9]';

  const content = (
    <div className="flex flex-col h-full justify-between">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-[#B4B8D9]">{label}</p>
        {icon && (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[#2A2F6B] bg-[#0B0E2B] text-[#38D5FF]">
            {icon}
          </span>
        )}
      </div>
      <p className="mt-3 font-display text-2xl sm:text-[26px] font-bold tracking-tight tabular-nums text-white">
        {value}
      </p>
      <p className={`mt-1.5 text-xs ${hintColor}`}>{hint}</p>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full h-full rounded-[14px] border border-[#2A2F6B] bg-[#11143A]/95 p-5 text-left transition-all duration-150 hover:border-[#3B82F6]/80 hover:bg-[#151A4B]"
      >
        {content}
      </button>
    );
  }

  return (
    <div className="h-full rounded-[14px] border border-[#2A2F6B] bg-[#11143A]/95 p-5">
      {content}
    </div>
  );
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#02030D]/75 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} my-auto rounded-[14px] border border-[#2A2F6B] bg-[#11143A] shadow-2xl shadow-black/50`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#2A2F6B] bg-[#0B0E2B]/70 px-5 py-4 rounded-t-[14px]">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs text-[#B4B8D9]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#B4B8D9] hover:bg-[#1B2054] hover:text-white shrink-0"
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
      className="fixed inset-0 z-50 flex justify-end bg-[#02030D]/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#2A2F6B] bg-[#11143A] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#2A2F6B] bg-[#0B0E2B]/70 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-white">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-[#B4B8D9]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#B4B8D9] hover:bg-[#1B2054] hover:text-white shrink-0"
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
    <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#2A2F6B] bg-[#0B0E2B]/60 px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-[12px] border border-[#2A2F6B] bg-[#11143A] text-[#38D5FF]">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-bold text-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[#B4B8D9]">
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
    <div className="flex flex-col items-center justify-center rounded-[14px] border border-rose-500/35 bg-rose-500/10 px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-rose-500/35 bg-[#11143A] text-rose-400">
        <AlertCircle className="h-4 w-4" />
      </div>
      <h3 className="text-sm font-bold text-white">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-rose-200/90">{message}</p>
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
    <div className="rounded-[14px] border border-[#2A2F6B] bg-[#0B0E2B]/70 px-6 py-12 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[12px] border border-[#2A2F6B] bg-[#11143A] text-[#38D5FF]">
        <Lock className="h-4 w-4" />
      </div>
      <h3 className="mt-4 text-base font-bold text-white">
        {featureName} is part of the {requiredPlan} plan
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#B4B8D9]">
        You are currently using the <strong className="text-white">{currentPlan}</strong> plan. Upgrade when you are ready to unlock {featureName.toLowerCase()} for your business.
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
      ? 'text-[#38D5FF]'
      : s === 'pending' || s === 'proposal' || s === 'in_progress' || s === 'high' || s === 'qualified'
      ? 'text-amber-300'
      : s === 'failed' || s === 'lost' || s === 'halted' || s === 'urgent' || s === 'refunded'
      ? 'text-rose-400'
      : 'text-[#B4B8D9]';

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
          className="h-10 w-full animate-pulse rounded-[10px] border border-[#2A2F6B]/60 bg-[#0B0E2B]/80"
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
    <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${colsClass}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-[14px] border border-[#2A2F6B] bg-[#11143A] p-5 space-y-3"
        >
          <div className="h-3 w-24 animate-pulse rounded bg-[#0B0E2B]" />
          <div className="h-7 w-32 animate-pulse rounded bg-[#0B0E2B]" />
          <div className="h-3 w-28 animate-pulse rounded bg-[#0B0E2B]" />
        </div>
      ))}
    </div>
  );
}

export const inputClass =
  'w-full rounded-[10px] border border-[#2A2F6B] bg-[#05061A] px-3.5 py-2.5 text-sm text-white placeholder:text-[#848AB8] focus:border-[#38D5FF] focus:outline-none focus:ring-1 focus:ring-[#38D5FF]/40 transition-colors duration-150';

export const labelClass =
  'block text-xs font-medium text-[#B4B8D9] mb-1.5';

export const primaryButtonClass =
  'ordo-gradient-bg inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2 text-sm font-semibold text-white shadow-[0_0_20px_rgba(139,61,255,0.28)] hover:shadow-[0_0_26px_rgba(56,213,255,0.38)] disabled:opacity-50 transition-all duration-150 whitespace-nowrap shrink-0';

export const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-full border border-[#2A2F6B] bg-[#11143A] px-4 py-2 text-sm font-medium text-white hover:border-[#3B82F6] hover:bg-[#161B4A] disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0';

export const dangerButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-500/40 bg-[#11143A] px-4 py-2 text-sm font-medium text-rose-300 hover:bg-rose-500/15 disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0';

export const tableWrapClass =
  'overflow-x-auto rounded-[14px] border border-[#2A2F6B] bg-[#11143A]';

export const tableHeadClass =
  'border-b border-[#2A2F6B] bg-[#0B0E2B]/80 text-xs font-medium text-[#B4B8D9]';

export const tableRowClass =
  'border-b border-[#2A2F6B]/55 last:border-b-0 hover:bg-[#181C4D]/65 transition-colors duration-100';
