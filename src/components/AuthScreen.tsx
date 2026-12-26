import React, { useState } from 'react';
import {
  ArrowLeft,
  CreditCard,
  ImagePlus,
  KeyRound,
  Moon,
  ReceiptText,
  Sun,
  Trash2,
  UserRoundCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { supabase } from '../lib/supabase.ts';
import { apiFetch } from '../lib/api.ts';
import { formatINR, formatInvoiceNumber } from '../lib/format.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { OrdoLogo } from './OrdoLogo.tsx';
import type { LegalPageKey } from './LegalPages.tsx';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './ui.tsx';

const SAMPLE_REVENUE_SERIES = [
  { month: 'Jan', collected: 145000, waiting: 32000 },
  { month: 'Feb', collected: 182000, waiting: 28000 },
  { month: 'Mar', collected: 215000, waiting: 45000 },
  { month: 'Apr', collected: 198000, waiting: 24000 },
  { month: 'May', collected: 264000, waiting: 38000 },
  { month: 'Jun', collected: 312000, waiting: 42000 },
];

const SAMPLE_PIPELINE = [
  { stage: 'New leads', count: 14, value: '₹4.2L', pct: 100, color: 'bg-sky-500 dark:bg-sky-400' },
  { stage: 'Qualified', count: 9, value: '₹3.1L', pct: 68, color: 'bg-indigo-500 dark:bg-indigo-400' },
  { stage: 'Proposal sent', count: 5, value: '₹1.9L', pct: 42, color: 'bg-amber-500 dark:bg-amber-400' },
  { stage: 'Won deals', count: 4, value: '₹1.4L', pct: 32, color: 'bg-emerald-600 dark:bg-emerald-400' },
];

const FEATURE_CARDS = [
  {
    title: 'CRM',
    detail: 'Track leads, deals, and follow-ups',
    Icon: UserRoundCheck,
  },
  {
    title: 'Invoices',
    detail: 'GST-ready PDFs with auto numbering',
    Icon: ReceiptText,
  },
  {
    title: 'Payments',
    detail: 'Collect online with live status updates',
    Icon: CreditCard,
  },
  {
    title: 'Team',
    detail: 'Assign tasks with clear role access',
    Icon: Users,
  },
] as const;

export function AuthScreen({
  darkMode,
  onToggleDark,
  onAuthenticated,
  onOpenLegal,
}: {
  darkMode: boolean;
  onToggleDark: () => void;
  onAuthenticated: () => void;
  onOpenLegal: (page: LegalPageKey) => void;
}) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const switchMode = (next: 'signin' | 'signup' | 'forgot') => {
    setMode(next);
    setError('');
    setNotice('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
        onAuthenticated();
      } else if (mode === 'signup') {
        const { data, error: err } = await supabase.auth.signUp({ email, password });
        if (err) throw err;
        if (data.session) {
          onAuthenticated();
        } else {
          setNotice('Check your inbox to confirm your email, then come back to sign in.');
        }
      } else {
        const redirectTo = `${window.location.origin}/reset-password`;
        const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo,
        });
        if (err) throw err;
        setNotice(
          'If an account exists for that email, we have sent a password reset link. Check your inbox and spam folder.'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not complete that request. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!supabase) return;
    setError('');
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (err) setError(err.message);
  };

  return (
    <div className="ledger-canvas auth-glow-backdrop min-h-screen text-[var(--ink)] flex flex-col">
      <header className="relative z-10 border-b border-[var(--border)] bg-[var(--header-bg)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <OrdoLogo size="md" />
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <PWAInstallButton />
            </div>
            <button
              type="button"
              onClick={onToggleDark}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:bg-[var(--surface-sunken)] hover:text-[var(--ink)] transition-colors"
              aria-label="Toggle light or dark mode"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 px-4 py-6 sm:px-6 sm:py-10 lg:py-12">
        <div className="mx-auto grid w-full max-w-6xl gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          {/* 1. Headline (Mobile #1, Desktop left top) */}
          <div className="ordo-fade-in order-1 lg:col-span-7 min-w-0">
            <p className="text-xs font-semibold tracking-wide uppercase text-[var(--accent-text)]">
              One Workspace. Complete Control.
            </p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight leading-[1.15] text-[var(--ink)]">
              Run your office ledger, leads, and invoices from one calm screen.
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-[var(--ink-muted)] max-w-xl">
              Built for growing teams that want crisp numbers, clear ownership, and faster billing.
            </p>
          </div>

          {/* 2. Sign-in / Sign-up / Forgot Password Card (Mobile #2 immediately after headline, Desktop right column) */}
          <div className="ordo-fade-in-delay-1 order-2 lg:col-span-5 lg:row-span-3 min-w-0">
            <div className="flex items-end gap-1 px-1">
              <div className="rounded-t-md border border-[var(--border)] border-b-[var(--surface)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink)] -mb-px z-10">
                {mode === 'signin'
                  ? 'Sign in to workspace'
                  : mode === 'signup'
                  ? 'Open a new account'
                  : 'Reset password'}
              </div>
            </div>

            <div className="rounded-b-lg rounded-tr-lg border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7 shadow-xl shadow-black/5 dark:shadow-black/35">
              {mode !== 'forgot' ? (
                <div className="flex items-end gap-1 border-b border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className={`flex-1 rounded-t-md border px-3 py-2 text-xs font-medium transition-colors -mb-px ${
                      mode === 'signin'
                        ? 'border-[var(--border)] border-b-[var(--surface)] bg-[var(--surface)] text-[var(--ink)]'
                        : 'border-transparent bg-[var(--surface-sunken)]/65 text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className={`flex-1 rounded-t-md border px-3 py-2 text-xs font-medium transition-colors -mb-px ${
                      mode === 'signup'
                        ? 'border-[var(--border)] border-b-[var(--surface)] bg-[var(--surface)] text-[var(--ink)]'
                        : 'border-transparent bg-[var(--surface-sunken)]/65 text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Create account
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to sign in</span>
                </button>
              )}

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div>
                  <label className={labelClass} htmlFor="auth-email">
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                    placeholder="you@yourbusiness.com"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-[var(--ink-muted)]" htmlFor="auth-password">
                        Password
                      </label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={inputClass}
                      placeholder="At least 6 characters"
                    />
                  </div>
                )}

                {error && (
                  <p className="rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                    {error}
                  </p>
                )}
                {notice && (
                  <p className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
                    {notice}
                  </p>
                )}

                <button type="submit" disabled={loading} className={`${primaryButtonClass} w-full py-2.5`}>
                  {loading
                    ? 'Please wait...'
                    : mode === 'signin'
                    ? 'Sign in with email'
                    : mode === 'signup'
                    ? 'Create account'
                    : 'Send reset link'}
                </button>
              </form>

              {mode !== 'forgot' && (
                <>
                  <div className="my-5 flex items-center gap-3 text-xs text-[var(--ink-muted)]">
                    <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                    <span>or</span>
                    <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    className={`${secondaryButtonClass} w-full py-2.5`}
                  >
                    Continue with Google
                  </button>
                </>
              )}

              <p className="mt-5 text-[11px] leading-relaxed text-[var(--ink-muted)] text-center">
                Private multi-tenant workspace · Your business records stay strictly isolated.
              </p>
            </div>
          </div>

          {/* 3. Four Icon Cards (Mobile #3, Desktop left middle) */}
          <div className="ordo-fade-in-delay-1 order-3 lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 min-w-0">
            {FEATURE_CARDS.map(({ title, detail, Icon }) => (
              <div
                key={title}
                className="rounded-md border border-[var(--border)] bg-[var(--surface)]/90 p-3.5 transition-colors hover:border-[var(--accent)]/60"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="mt-2.5 text-sm font-semibold text-[var(--ink)]">{title}</h2>
                <p className="mt-0.5 text-xs leading-snug text-[var(--ink-muted)]">{detail}</p>
              </div>
            ))}
          </div>

          {/* 4. Dashboard Preview with Sample Data Label (Mobile #4, Desktop left bottom) */}
          <section
            aria-label="Sample dashboard preview"
            className="ordo-fade-in-delay-2 order-4 lg:col-span-7 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)]/95 overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-sunken)]/75 px-4 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-[var(--ink)]">
                  Workspace preview
                </span>
                <span className="text-[11px] text-[var(--ink-muted)] hidden sm:inline">
                  · Collections &amp; pipeline
                </span>
              </div>
              <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap">
                Sample data — preview only
              </span>
            </div>

            <div className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)]">
              <div className="px-4 py-3">
                <p className="text-[11px] text-[var(--ink-muted)]">Collected (6 mo)</p>
                <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--ink)]">
                  ₹13,16,000
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-[var(--ink-muted)]">Waiting payment</p>
                <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  ₹2,09,000
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-[var(--ink-muted)]">Active pipeline</p>
                <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--accent-text)]">
                  32 leads · ₹10.6L
                </p>
              </div>
            </div>

            <div className="grid gap-5 p-4 sm:grid-cols-5">
              {/* Bar Chart */}
              <div className="sm:col-span-3 min-w-0">
                <p className="text-xs font-medium text-[var(--ink-muted)] mb-2">
                  Monthly collections vs waiting
                </p>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={SAMPLE_REVENUE_SERIES}
                      margin={{ top: 6, right: 4, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border-subtle)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="month"
                        tick={{ fontSize: 11, fill: 'var(--ink-muted)' }}
                        axisLine={{ stroke: 'var(--border)' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: 'var(--ink-muted)' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`}
                      />
                      <Tooltip
                        formatter={(val) => formatINR(Number(val))}
                        contentStyle={{
                          backgroundColor: 'var(--surface)',
                          borderColor: 'var(--border)',
                          borderRadius: '6px',
                          fontSize: '12px',
                          color: 'var(--ink)',
                        }}
                      />
                      <Bar dataKey="collected" name="Collected" fill="#10B981" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="waiting" name="Waiting" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Sales Pipeline */}
              <div className="sm:col-span-2 min-w-0 flex flex-col justify-between">
                <p className="text-xs font-medium text-[var(--ink-muted)] mb-2">
                  Sales pipeline
                </p>
                <div className="space-y-3">
                  {SAMPLE_PIPELINE.map((row) => (
                    <div key={row.stage}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[var(--ink)] truncate">
                          {row.stage}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)] whitespace-nowrap">
                          {row.count} · {row.value}
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
                        <div
                          className={`h-full rounded-full ${row.color}`}
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[11px] text-[var(--ink-muted)]">
                  Real accounts always start blank — zero fake records.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="relative z-10 border-t border-[var(--border)] py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 text-xs text-[var(--ink-muted)]">
          <span>Ordo — One Workspace. Complete Control.</span>
          <nav aria-label="Legal and support" className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => onOpenLegal('privacy')} className="hover:text-[var(--ink)] hover:underline">
              Privacy
            </button>
            <button type="button" onClick={() => onOpenLegal('terms')} className="hover:text-[var(--ink)] hover:underline">
              Terms
            </button>
            <button type="button" onClick={() => onOpenLegal('refund')} className="hover:text-[var(--ink)] hover:underline">
              Refund
            </button>
            <button type="button" onClick={() => onOpenLegal('contact')} className="hover:text-[var(--ink)] hover:underline">
              Contact
            </button>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export function ResetPasswordScreen({
  darkMode,
  onToggleDark,
  hasRecoverySession,
  onDone,
}: {
  darkMode: boolean;
  onToggleDark: () => void;
  hasRecoverySession: boolean;
  onDone: () => void;
}) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setError('');
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) throw err;
      setSuccess(true);
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password. Please request a new reset link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ledger-canvas auth-glow-backdrop min-h-screen flex flex-col text-[var(--ink)]">
      <header className="relative z-10 border-b border-[var(--border)] bg-[var(--header-bg)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <OrdoLogo size="md" />
          <button
            type="button"
            onClick={onToggleDark}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:bg-[var(--surface-sunken)] hover:text-[var(--ink)]"
            aria-label="Toggle light or dark mode"
          >
            {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10">
        <div className="ordo-fade-in w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-sunken)] text-[var(--accent-text)]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-[var(--ink)]">
                Set a new password
              </h1>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Choose a strong password to protect your Ordo workspace.
              </p>
            </div>
          </div>

          {success ? (
            <div className="space-y-4">
              <p className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                Your password has been updated. You can now continue into your workspace.
              </p>
              <button type="button" onClick={onDone} className={`${primaryButtonClass} w-full`}>
                Continue to Ordo
              </button>
            </div>
          ) : !hasRecoverySession ? (
            <div className="space-y-4">
              <p className="rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-[var(--ink)]">
                This reset link appears expired or was opened directly without a recovery token.
                Request a fresh password reset email from the sign-in screen.
              </p>
              <button type="button" onClick={onDone} className={`${secondaryButtonClass} w-full`}>
                Back to sign in
              </button>
            </div>
          ) : (
            <form onSubmit={handleUpdate} className="space-y-4">
              <div>
                <label className={labelClass} htmlFor="reset-new-password">
                  New password
                </label>
                <input
                  id="reset-new-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                  placeholder="At least 6 characters"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="reset-confirm-password">
                  Confirm new password
                </label>
                <input
                  id="reset-confirm-password"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                  placeholder="Re-enter your new password"
                />
              </div>

              {error && (
                <p className="rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                  {error}
                </p>
              )}

              <button type="submit" disabled={loading} className={`${primaryButtonClass} w-full`}>
                {loading ? 'Updating...' : 'Update password'}
              </button>
              <button type="button" onClick={onDone} className={`${secondaryButtonClass} w-full`}>
                Cancel
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}

export function OnboardingScreen({
  email,
  onComplete,
  onSignOut,
}: {
  email: string;
  onComplete: () => void;
  onSignOut: () => void;
}) {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [gstin, setGstin] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [invoicePrefix, setInvoicePrefix] = useState('INV');
  const [invoiceIncludeYear, setInvoiceIncludeYear] = useState(true);
  const [invoiceNextNumber, setInvoiceNextNumber] = useState('1');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [inviteToken, setInviteToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const previewInvoiceNumber = formatInvoiceNumber(
    invoicePrefix,
    invoiceIncludeYear,
    Number(invoiceNextNumber) || 1
  );

  const handleSelectLogo = (file: File) => {
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Please pick a PNG, JPEG, or WebP image for your logo.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Logo must be 2 MB or smaller.');
      return;
    }
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  };

  const handleRemoveLogo = () => {
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoFile(null);
    setLogoPreview(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiFetch('/api/workspace/onboard', {
        method: 'POST',
        body: JSON.stringify(
          mode === 'create'
            ? {
                fullName,
                businessName,
                gstin,
                phone,
                address,
                invoice_prefix: invoicePrefix.trim().toUpperCase() || 'INV',
                invoice_include_year: invoiceIncludeYear,
                invoice_next_number: Math.max(1, Math.floor(Number(invoiceNextNumber) || 1)),
              }
            : { fullName, phone, inviteToken }
        ),
      });

      if (mode === 'create' && logoFile) {
        const form = new FormData();
        form.append('file', logoFile);
        await apiFetch('/api/workspace/business/logo', {
          method: 'POST',
          body: form,
        }).catch(() => {});
      }

      if (logoPreview) URL.revokeObjectURL(logoPreview);
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to finish setting up your workspace.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ledger-canvas auth-glow-backdrop min-h-screen flex items-center justify-center p-4 sm:p-6">
      <div className="relative z-10 w-full max-w-xl">
        <div className="mb-4 flex items-center justify-between px-1">
          <OrdoLogo size="md" />
          <button
            type="button"
            onClick={onSignOut}
            className="text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] hover:underline whitespace-nowrap"
          >
            Sign out
          </button>
        </div>

        <div className="flex items-end gap-1 px-1">
          <div className="rounded-t-md border border-[var(--border)] border-b-[var(--surface)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink)] -mb-px z-10">
            First-time setup
          </div>
        </div>

        <div className="ordo-fade-in rounded-b-lg rounded-tr-lg border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-7">
          <div>
            <h1 className="font-display text-xl font-bold text-[var(--ink)]">
              Set up your business folder
            </h1>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Signed in as <span className="font-medium text-[var(--ink)]">{email}</span>. Your
              workspace starts clean with no sample records.
            </p>
          </div>

          <div className="mt-5 flex items-end gap-1 border-b border-[var(--border)]">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setError('');
              }}
              className={`flex-1 rounded-t-md border px-3 py-2 text-xs font-medium -mb-px ${
                mode === 'create'
                  ? 'border-[var(--border)] border-b-[var(--surface)] bg-[var(--surface)] text-[var(--ink)]'
                  : 'border-transparent bg-[var(--surface-sunken)]/60 text-[var(--ink-muted)]'
              }`}
            >
              Create new business
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setError('');
              }}
              className={`flex-1 rounded-t-md border px-3 py-2 text-xs font-medium -mb-px ${
                mode === 'join'
                  ? 'border-[var(--border)] border-b-[var(--surface)] bg-[var(--surface)] text-[var(--ink)]'
                  : 'border-transparent bg-[var(--surface-sunken)]/60 text-[var(--ink-muted)]'
              }`}
            >
              Join a team
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className={labelClass}>Your full name</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
                placeholder="e.g. Priya Sharma"
              />
            </div>

            {mode === 'create' ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Business name</label>
                    <input
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      className={inputClass}
                      placeholder="e.g. Sharma Advisory LLP"
                    />
                  </div>
                </div>

                {/* Optional Business Logo */}
                <div className="flex flex-wrap items-center gap-3 rounded-md border border-[var(--border)] bg-[var(--surface-sunken)] p-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
                    {logoPreview ? (
                      <img
                        src={logoPreview}
                        alt="Business logo preview"
                        className="h-full w-full object-contain p-1"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <ImagePlus className="h-4 w-4 text-[var(--ink-muted)]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[var(--ink)]">
                      Business logo (optional)
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      PNG, JPEG, or WebP up to 2 MB · shown on invoices
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)]">
                      {logoFile ? 'Replace' : 'Upload'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleSelectLogo(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {logoFile && (
                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        className="rounded-md p-1.5 text-[var(--ink-muted)] hover:text-rose-500"
                        aria-label="Remove logo"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>GST number (optional)</label>
                    <input
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      className={`${inputClass} font-mono`}
                      placeholder="22AAAAA0000A1Z5"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Phone number (optional)</label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className={inputClass}
                      placeholder="+91 98765 43210"
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Business address (optional)</label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className={inputClass}
                    placeholder="Street, city, state, PIN"
                  />
                </div>

                {/* Invoice Numbering Setup */}
                <div className="border-t border-[var(--border-subtle)] pt-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ink)]">
                      Invoice numbering
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-text)]">
                      First invoice: {previewInvoiceNumber}
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className={labelClass}>Prefix</label>
                      <input
                        value={invoicePrefix}
                        maxLength={12}
                        onChange={(e) =>
                          setInvoicePrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, ''))
                        }
                        className={`${inputClass} font-mono`}
                        placeholder="INV"
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Starting number</label>
                      <input
                        type="number"
                        min={1}
                        max={9999999}
                        value={invoiceNextNumber}
                        onChange={(e) => setInvoiceNextNumber(e.target.value)}
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={invoiceIncludeYear}
                          onChange={(e) => setInvoiceIncludeYear(e.target.checked)}
                          className="accent-[var(--accent)]"
                        />
                        Include year
                      </label>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label className={labelClass}>Invite code</label>
                <input
                  required
                  value={inviteToken}
                  onChange={(e) => setInviteToken(e.target.value)}
                  className={`${inputClass} font-mono`}
                  placeholder="Paste the invite code your business owner shared"
                />
              </div>
            )}

            {error && (
              <p className="rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                {error}
              </p>
            )}

            <button type="submit" disabled={loading} className={`${primaryButtonClass} w-full`}>
              {loading
                ? 'Preparing your workspace...'
                : mode === 'create'
                ? 'Open my workspace'
                : 'Join team workspace'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
