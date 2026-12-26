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
    <div className="fixed bottom-20 right-4 z-[60] flex max-w-sm flex-col gap-2 lg:bottom-5 lg:right-5">
      {toasts.map((t) => {
        const toneClasses =
          t.tone === 'error'
            ? 'border-[#AD2A1E]/30 bg-[#FEF3F2] text-[#8E2218] dark:border-[#F07167]/35 dark:bg-[#2A1615] dark:text-[#FCA5A5]'
            : t.tone === 'success'
            ? 'border-[#2C6550]/35 bg-[#EBF4F0] text-[#1C4D3B] dark:border-[#56A789]/40 dark:bg-[#142B24] dark:text-[#86E0BE]'
            : 'border-[#DDD6C7] bg-[#FFFEFB] text-[#14213D] dark:border-[#26324A] dark:bg-[#141D2F] dark:text-[#E9EEF6]';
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
    <div className="flex flex-col gap-4 border-b border-[#DDD6C7] dark:border-[#26324A] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {meta && (
          <p className="text-xs font-medium text-[#4F5E78] dark:text-[#9AA8C0]">
            {meta}
          </p>
        )}
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#14213D] dark:text-[#E9EEF6]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-[#4F5E78] dark:text-[#9AA8C0]">{subtitle}</p>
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
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#DDD6C7] dark:border-[#26324A]">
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
                  ? 'z-10 border-[#DDD6C7] dark:border-[#26324A] border-b-[#FFFEFB] dark:border-b-[#141D2F] bg-[#FFFEFB] dark:bg-[#141D2F] text-[#14213D] dark:text-[#E9EEF6]'
                  : 'border-transparent bg-[#F0ECE1]/70 dark:bg-[#19243A]/60 text-[#4F5E78] dark:text-[#9AA8C0] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A] hover:text-[#14213D] dark:hover:text-[#E9EEF6]'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                    active
                      ? 'text-[#2C6550] dark:text-[#56A789]'
                      : 'text-[#778399] dark:text-[#6D7C97]'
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
      ? 'text-[#AD2A1E] dark:text-[#F07167]'
      : tone === 'warning'
      ? 'text-[#9A5B06] dark:text-[#E5B24D]'
      : tone === 'accent'
      ? 'text-[#2C6550] dark:text-[#56A789]'
      : 'text-[#4F5E78] dark:text-[#9AA8C0]';

  const content = (
    <>
      <p className="text-xs font-medium text-[#4F5E78] dark:text-[#9AA8C0]">{label}</p>
      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-[#14213D] dark:text-[#E9EEF6]">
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
        className="w-full p-5 text-left transition-colors duration-150 hover:bg-[#F8F5EE]/90 dark:hover:bg-[#19243A]/70"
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1422]/55 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} my-auto rounded-lg border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] shadow-lg`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/70 dark:bg-[#19243A]/50 px-5 py-4 rounded-t-lg">
          <div>
            <h2 className="text-base font-semibold text-[#14213D] dark:text-[#E9EEF6]">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[#4F5E78] hover:bg-[#F0ECE1] hover:text-[#14213D] dark:text-[#9AA8C0] dark:hover:bg-[#19243A] dark:hover:text-[#E9EEF6]"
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
      className="fixed inset-0 z-50 flex justify-end bg-[#0D1422]/45"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/70 dark:bg-[#19243A]/50 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-[#14213D] dark:text-[#E9EEF6]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-[#4F5E78] dark:text-[#9AA8C0]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[#4F5E78] hover:bg-[#F0ECE1] dark:text-[#9AA8C0] dark:hover:bg-[#19243A]"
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
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-[#CFC6B3] dark:border-[#2C3A57] bg-[#F8F5EE]/65 dark:bg-[#0D1422]/45 px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] text-[#2C6550] dark:text-[#56A789]">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[#4F5E78] dark:text-[#9AA8C0]">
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
    <div className="flex flex-col items-center justify-center rounded-md border border-[#AD2A1E]/25 bg-[#FEF3F2]/75 dark:border-[#F07167]/30 dark:bg-[#2A1615]/55 px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-[#AD2A1E]/25 dark:border-[#F07167]/30 bg-[#FFFEFB] dark:bg-[#141D2F] text-[#AD2A1E] dark:text-[#F07167]">
        <AlertCircle className="h-4 w-4" />
      </div>
      <h3 className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#4F5E78] dark:text-[#FCA5A5]/90">{message}</p>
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
    <div className="rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F0ECE1]/55 dark:bg-[#19243A]/55 px-6 py-12 text-center">
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] text-[#14213D] dark:text-[#E9EEF6]">
        <Lock className="h-4 w-4" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-[#14213D] dark:text-[#E9EEF6]">
        {featureName} is part of the {requiredPlan} plan
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#4F5E78] dark:text-[#9AA8C0]">
        You are currently using the <strong>{currentPlan}</strong> plan. Upgrade when you are ready to unlock {featureName.toLowerCase()} for your business.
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
      ? 'text-[#1D6A4C] dark:text-[#56B892]'
      : s === 'pending' || s === 'proposal' || s === 'in_progress' || s === 'high' || s === 'qualified'
      ? 'text-[#9A5B06] dark:text-[#E5B24D]'
      : s === 'failed' || s === 'lost' || s === 'halted' || s === 'urgent'
      ? 'text-[#AD2A1E] dark:text-[#F07167]'
      : 'text-[#4F5E78] dark:text-[#9AA8C0]';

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
          className="h-10 w-full animate-pulse rounded-md border border-[#E9E3D6] dark:border-[#1E293F] bg-[#F0ECE1]/70 dark:bg-[#19243A]/70"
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
    <div className={`grid grid-cols-1 gap-px sm:grid-cols-2 ${colsClass} rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#DDD6C7] dark:bg-[#26324A] overflow-hidden`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="bg-[#FFFEFB] dark:bg-[#141D2F] p-5 space-y-2.5">
          <div className="h-3 w-24 animate-pulse rounded bg-[#F0ECE1] dark:bg-[#19243A]" />
          <div className="h-7 w-32 animate-pulse rounded bg-[#F0ECE1] dark:bg-[#19243A]" />
          <div className="h-3 w-28 animate-pulse rounded bg-[#F0ECE1] dark:bg-[#19243A]" />
        </div>
      ))}
    </div>
  );
}

export const inputClass =
  'w-full rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#0D1422] px-3 py-2 text-sm text-[#14213D] dark:text-[#E9EEF6] placeholder:text-[#778399] dark:placeholder:text-[#6D7C97] focus:border-[#2C6550] dark:focus:border-[#56A789] focus:outline-none transition-colors duration-150';

export const labelClass =
  'block text-xs font-medium text-[#4F5E78] dark:text-[#9AA8C0] mb-1.5';

export const primaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-md bg-[#2C6550] dark:bg-[#4E9F81] px-4 py-2 text-sm font-medium text-white dark:text-[#0B1612] hover:opacity-90 disabled:opacity-50 transition-opacity duration-150 whitespace-nowrap shrink-0';

export const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] px-3.5 py-2 text-sm font-medium text-[#14213D] dark:text-[#E9EEF6] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A] disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0';

export const dangerButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-[#AD2A1E]/30 dark:border-[#F07167]/35 bg-[#FFFEFB] dark:bg-[#141D2F] px-3.5 py-2 text-sm font-medium text-[#AD2A1E] dark:text-[#F07167] hover:bg-[#FEF3F2] dark:hover:bg-[#2A1615] disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0';

export const tableWrapClass =
  'overflow-x-auto rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F]';

export const tableHeadClass =
  'border-b border-[#DDD6C7] dark:border-[#26324A] bg-[#F0ECE1]/65 dark:bg-[#19243A]/70 text-xs font-medium text-[#4F5E78] dark:text-[#9AA8C0]';

export const tableRowClass =
  'border-b border-[#E9E3D6] dark:border-[#1E293F] last:border-b-0 hover:bg-[#F8F5EE]/75 dark:hover:bg-[#19243A]/55 transition-colors duration-100';
