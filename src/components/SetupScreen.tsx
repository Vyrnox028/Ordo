import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  KeyRound,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { OrdoLogo } from './OrdoLogo.tsx';
import { primaryButtonClass, secondaryButtonClass } from './ui.tsx';

interface ConfigStatusResponse {
  supabaseConfigured: boolean;
  razorpayConfigured: boolean;
  webhookConfigured: boolean;
  emailConfigured: boolean;
  keys?: Record<string, boolean>;
}

interface VerifyResponse {
  connected: boolean;
  reason: string;
  missingTables: string[];
  plansSeeded: boolean;
  rolesSeeded: boolean;
  storageBucketReady: boolean;
  diagnostics?: {
    urlHasExtraPath?: boolean;
    urlsMatch?: boolean;
    anonKeysMatch?: boolean;
    serviceKeyMatchesAnon?: boolean;
    storageError?: string | null;
  };
}

const SUPABASE_KEYS = [
  {
    key: 'SUPABASE_URL',
    source: 'Project Settings → API → Project URL',
    scope: 'Server',
  },
  {
    key: 'SUPABASE_ANON_KEY',
    source: 'Project Settings → API → anon public key',
    scope: 'Server',
  },
  {
    key: 'SUPABASE_SERVICE_ROLE_KEY',
    source: 'Project Settings → API → service_role secret key',
    scope: 'Server secret',
  },
  {
    key: 'VITE_SUPABASE_URL',
    source: 'Same Project URL (used by the browser)',
    scope: 'Browser',
  },
  {
    key: 'VITE_SUPABASE_ANON_KEY',
    source: 'Same anon public key (used by the browser)',
    scope: 'Browser',
  },
];

const RAZORPAY_KEYS = [
  { key: 'RAZORPAY_KEY_ID', note: 'Test Mode Key ID' },
  { key: 'RAZORPAY_KEY_SECRET', note: 'Test Mode Key Secret (server only)' },
  { key: 'RAZORPAY_WEBHOOK_SECRET', note: 'Signing secret for payment confirmation' },
];

export function SetupScreen({
  serverConfigured,
  clientConfigured,
  darkMode,
  onToggleDark,
}: {
  serverConfigured: boolean;
  clientConfigured: boolean;
  darkMode: boolean;
  onToggleDark: () => void;
}) {
  const [schemaSql, setSchemaSql] = useState<string>('');
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedRedirect, setCopiedRedirect] = useState(false);
  const [status, setStatus] = useState<ConfigStatusResponse | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResponse | null>(null);

  const redirectUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const loadStatus = () => {
    fetch('/api/config-status')
      .then((r) => r.json())
      .then((d: ConfigStatusResponse) => setStatus(d))
      .catch(() => {});
  };

  useEffect(() => {
    loadStatus();
    fetch('/api/setup/schema-sql')
      .then((r) => r.text())
      .then(setSchemaSql)
      .catch(() =>
        setSchemaSql(
          'Unable to load setup instructions. Run supabase/schema.sql inside your Supabase SQL Editor.'
        )
      );
    if (serverConfigured) {
      fetch('/api/setup/verify')
        .then((r) => r.json())
        .then((d: VerifyResponse) => setVerifyResult(d))
        .catch(() => {});
    }
  }, [serverConfigured]);

  const copySql = async () => {
    if (!schemaSql) return;
    await navigator.clipboard.writeText(schemaSql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  const copyRedirect = async () => {
    if (!redirectUrl) return;
    await navigator.clipboard.writeText(redirectUrl);
    setCopiedRedirect(true);
    setTimeout(() => setCopiedRedirect(false), 2000);
  };

  const handleVerify = async () => {
    setVerifying(true);
    setVerifyResult(null);
    loadStatus();
    try {
      const res = await fetch('/api/setup/verify');
      const data = (await res.json()) as VerifyResponse;
      setVerifyResult(data);
    } catch {
      setVerifyResult({
        connected: false,
        reason: 'Could not reach the connection check right now.',
        missingTables: [],
        plansSeeded: false,
        rolesSeeded: false,
        storageBucketReady: false,
      });
    } finally {
      setVerifying(false);
    }
  };

  const keyFlags = status?.keys || {};

  return (
    <div className="ledger-canvas min-h-screen text-[var(--ink)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface-sunken)]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <OrdoLogo size="md" />
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton />
            </div>
            <button
              type="button"
              onClick={onToggleDark}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:bg-[var(--surface-sunken)]"
              aria-label="Toggle light or dark mode"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="flex items-end gap-1 px-1 -mb-6">
          <div className="rounded-t-md border border-[var(--border)] border-b-[var(--surface)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink)] -mb-px z-10">
            Account connection setup
          </div>
        </div>

        <div className="rounded-b-lg rounded-tr-lg border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-8 space-y-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--border)] pb-6">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[var(--accent-text)]">
                One Workspace. Complete Control.
              </p>
              <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
                Connect your Supabase database
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                Ordo keeps your business records inside your own Supabase project with zero demo data. Online payment keys can be added later — until then, invoices stay waiting for payment and paid upgrades remain paused.
              </p>
            </div>

            <button
              type="button"
              disabled={verifying}
              onClick={handleVerify}
              className={primaryButtonClass}
            >
              <RefreshCw className={`h-4 w-4 ${verifying ? 'animate-spin' : ''}`} />
              <span>{verifying ? 'Checking...' : 'Check connection'}</span>
            </button>
          </div>

          {verifyResult && (
            <section
              className={`rounded-md border p-4 text-sm ${
                verifyResult.connected &&
                verifyResult.plansSeeded &&
                verifyResult.rolesSeeded &&
                verifyResult.storageBucketReady
                  ? 'border-emerald-500/40 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              <p className="font-semibold">{verifyResult.reason}</p>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                <span>
                  Records tables:{' '}
                  {verifyResult.missingTables.length === 0 && verifyResult.connected
                    ? 'Ready (12/12)'
                    : `Missing ${verifyResult.missingTables.join(', ') || 'connection'}`}
                </span>
                <span>Plans list: {verifyResult.plansSeeded ? 'Ready' : 'Not set up yet'}</span>
                <span>Team roles: {verifyResult.rolesSeeded ? 'Ready' : 'Not set up yet'}</span>
                <span>
                  File folder:{' '}
                  {verifyResult.storageBucketReady ? 'Ready' : 'Missing ordo-documents'}
                </span>
              </div>
              {verifyResult.diagnostics &&
                (verifyResult.diagnostics.anonKeysMatch === false ||
                  verifyResult.diagnostics.urlsMatch === false ||
                  verifyResult.diagnostics.serviceKeyMatchesAnon === true) && (
                  <div className="mt-2 space-y-1 border-t border-current/20 pt-2 text-xs">
                    {verifyResult.diagnostics.urlsMatch === false && (
                      <p>
                        • <strong>SUPABASE_URL</strong> and <strong>VITE_SUPABASE_URL</strong> do not
                        match.
                      </p>
                    )}
                    {verifyResult.diagnostics.anonKeysMatch === false && (
                      <p>
                        • <strong>SUPABASE_ANON_KEY</strong> and{' '}
                        <strong>VITE_SUPABASE_ANON_KEY</strong> do not match — set both to the exact
                        same anon/publishable key.
                      </p>
                    )}
                    {verifyResult.diagnostics.serviceKeyMatchesAnon === true && (
                      <p>
                        • <strong>SUPABASE_SERVICE_ROLE_KEY</strong> matches your anon key — replace
                        it with your secret service_role key.
                      </p>
                    )}
                  </div>
                )}
              {verifyResult.connected &&
                verifyResult.plansSeeded &&
                verifyResult.rolesSeeded &&
                serverConfigured &&
                clientConfigured && (
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className={`${secondaryButtonClass} mt-3`}
                  >
                    Open Ordo sign-in
                  </button>
                )}
            </section>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            {/* Step 1: Env keys checklist */}
            <section className="rounded-md border border-[var(--border)] bg-[var(--surface-sunken)]/45 p-5 space-y-5">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                  <KeyRound className="h-4 w-4 text-[var(--accent-text)]" />
                  <span>1. Add your Supabase keys</span>
                </div>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Server connected: <strong>{serverConfigured ? 'Yes' : 'No'}</strong> · Browser
                  connected: <strong>{clientConfigured ? 'Yes' : 'No'}</strong>
                </p>

                <div className="mt-3 divide-y divide-[var(--border-subtle)] border-t border-[var(--border)]">
                  {SUPABASE_KEYS.map((item) => {
                    const isClientFlag =
                      item.key === 'VITE_SUPABASE_URL' || item.key === 'VITE_SUPABASE_ANON_KEY';
                    const ready = keyFlags[item.key] ?? (isClientFlag ? clientConfigured : false);
                    return (
                      <div key={item.key} className="flex items-start justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <code className="font-mono text-xs font-medium text-[var(--ink)]">
                            {item.key}
                          </code>
                          <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                            {item.scope} · {item.source}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                            ready
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {ready ? 'Added' : 'Missing'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[var(--border)] pt-4">
                <p className="text-xs font-semibold text-[var(--ink)]">
                  Google sign-in return address
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 truncate rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px]">
                    {redirectUrl}
                  </code>
                  <button type="button" onClick={copyRedirect} className={secondaryButtonClass}>
                    {copiedRedirect ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedRedirect ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="border-t border-[var(--border)] pt-4">
                <p className="text-xs font-semibold text-[var(--ink)]">
                  Optional later: Online payments (Razorpay)
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                  Leave these empty for now. You can add them when you are ready to collect online payments and paid plans.
                </p>
                <div className="mt-2 space-y-1.5">
                  {RAZORPAY_KEYS.map((rk) => (
                    <div
                      key={rk.key}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <code className="font-mono text-[var(--ink-muted)]">{rk.key}</code>
                      <span className="text-[var(--ink-muted)] opacity-85">
                        {keyFlags[rk.key] ? 'Added' : 'Later'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Step 2: Setup instructions */}
            <section className="rounded-md border border-[var(--border)] bg-[var(--surface-sunken)]/45 p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                  <Database className="h-4 w-4 text-[var(--accent-text)]" />
                  <span>2. Prepare your Supabase tables</span>
                </div>
                <button type="button" onClick={copySql} className={secondaryButtonClass}>
                  {copiedSql ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedSql ? 'Copied' : 'Copy guide'}</span>
                </button>
              </div>
              <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                Open <code className="font-mono">supabase/schema.sql</code> from the project, paste
                it into Supabase → <strong>SQL Editor</strong> → <strong>New query</strong>, and click{' '}
                <strong>Run</strong>.
              </p>
              <pre className="mt-4 h-80 flex-1 overflow-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-[11px] leading-relaxed text-[var(--ink)] dark:text-[#C9D4E6] whitespace-pre-wrap">
                {schemaSql || 'Loading setup guide...'}
              </pre>

              <div className="mt-4 flex items-start gap-2 text-xs text-[var(--ink-muted)]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                <span>
                  Enable <strong>Email</strong> and <strong>Google</strong> in Supabase Auth →
                  Providers, then click <strong>Check connection</strong> above.
                </span>
              </div>
            </section>
          </div>

          <section className="rounded-md border border-[var(--border)] bg-[var(--surface-sunken)]/55 p-4">
            <h2 className="text-xs font-semibold text-[var(--ink)]">
              Quick setup order
            </h2>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-3 text-xs text-[var(--ink-muted)]">
              <div className="flex items-start gap-2">
                <CheckCircle2
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    serverConfigured && clientConfigured
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[var(--ink-muted)]'
                  }`}
                />
                <span>Add the 5 Supabase keys in your environment settings.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    verifyResult?.connected
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[var(--ink-muted)]'
                  }`}
                />
                <span>Run the schema file once in Supabase and click Check connection.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    status?.razorpayConfigured
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[var(--ink-muted)]'
                  }`}
                />
                <span>Add Razorpay keys whenever you are ready to accept online payments.</span>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
