import React from 'react';
import { Lock, X } from 'lucide-react';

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
    <div className="fixed bottom-4 right-4 z-[60] flex max-w-sm flex-col gap-2">
      {toasts.map((t) => {
        const toneClasses =
          t.tone === 'error'
            ? 'border-[#B42318]/30 bg-[#FEF3F2] text-[#912018] dark:border-[#F07167]/40 dark:bg-[#2A1615] dark:text-[#FCA5A5]'
            : t.tone === 'success'
            ? 'border-[#2F6652]/30 bg-[#F1F7F4] text-[#1D4B3A] dark:border-[#4F9B7F]/40 dark:bg-[#13261F] dark:text-[#86E0BE]'
            : 'border-[#DDD9CE] bg-white text-[#14213D] dark:border-[#27344E] dark:bg-[#151F33] dark:text-[#E8EDF5]';
        return (
          <div
            key={t.id}
            className={`flex items-start justify-between gap-3 rounded-md border px-3.5 py-2.5 text-sm ${toneClasses}`}
          >
            <span>{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="opacity-70 hover:opacity-100"
              aria-label="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1524]/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} my-auto rounded-lg border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33]`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#DDD9CE] dark:border-[#27344E] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#14213D] dark:text-[#E8EDF5]">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs text-[#52607A] dark:text-[#9AA7BE]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#52607A] hover:bg-[#F3F1EC] hover:text-[#14213D] dark:text-[#9AA7BE] dark:hover:bg-[#1B2740] dark:hover:text-[#E8EDF5]"
            aria-label="Close modal"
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
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0E1524]/45" role="dialog" aria-modal="true">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33]">
        <div className="flex items-start justify-between gap-4 border-b border-[#DDD9CE] dark:border-[#27344E] px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-[#14213D] dark:text-[#E8EDF5]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-[#52607A] dark:text-[#9AA7BE]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#52607A] hover:bg-[#F3F1EC] dark:text-[#9AA7BE] dark:hover:bg-[#1B2740]"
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
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5]/60 dark:bg-[#0E1524]/40 px-6 py-12 text-center">
      <h3 className="text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[#52607A] dark:text-[#9AA7BE]">{description}</p>
      {(actionLabel || secondaryLabel) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="rounded-md bg-[#2F6652] dark:bg-[#4F9B7F] px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondary && (
            <button
              type="button"
              onClick={onSecondary}
              className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] px-4 py-2 text-sm font-medium text-[#14213D] dark:text-[#E8EDF5] hover:bg-[#F3F1EC] dark:hover:bg-[#1B2740] transition-colors whitespace-nowrap"
            >
              {secondaryLabel}
            </button>
          )}
        </div>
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
    <div className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/60 px-6 py-10 text-center">
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5]">
        <Lock className="h-4 w-4" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-[#14213D] dark:text-[#E8EDF5]">
        {featureName} requires the {requiredPlan} plan
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-[#52607A] dark:text-[#9AA7BE]">
        Your workspace is currently on the <strong>{currentPlan}</strong> plan. Plan access is enforced on the server. Upgrade to unlock {featureName.toLowerCase()}.
      </p>
      <button
        type="button"
        onClick={onUpgrade}
        className="mt-5 rounded-md bg-[#2F6652] dark:bg-[#4F9B7F] px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity"
      >
        View plans & upgrade
      </button>
    </div>
  );
}

export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  const color =
    s === 'paid' || s === 'active' || s === 'won' || s === 'done'
      ? 'text-[#1E6F4E] dark:text-[#4FB286]'
      : s === 'pending' || s === 'proposal' || s === 'in_progress' || s === 'high'
      ? 'text-[#A16207] dark:text-[#E5B24D]'
      : s === 'failed' || s === 'lost' || s === 'halted' || s === 'urgent'
      ? 'text-[#B42318] dark:text-[#F07167]'
      : 'text-[#52607A] dark:text-[#9AA7BE]';

  const label = s.replaceAll('_', ' ');
  return (
    <span className={`text-xs font-medium capitalize whitespace-nowrap ${color}`}>
      {label}
    </span>
  );
}

export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 py-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-10 w-full animate-pulse rounded bg-[#F3F1EC] dark:bg-[#1B2740]"
        />
      ))}
    </div>
  );
}

export const inputClass =
  'w-full rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#0E1524] px-3 py-2 text-sm text-[#14213D] dark:text-[#E8EDF5] placeholder:text-[#7D899E] dark:placeholder:text-[#667691] focus:border-[#2F6652] dark:focus:border-[#4F9B7F] focus:outline-none';

export const labelClass =
  'block text-xs font-medium text-[#52607A] dark:text-[#9AA7BE] mb-1.5';

export const primaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-md bg-[#2F6652] dark:bg-[#4F9B7F] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0';

export const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] px-3.5 py-2 text-sm font-medium text-[#14213D] dark:text-[#E8EDF5] hover:bg-[#F3F1EC] dark:hover:bg-[#1B2740] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0';
