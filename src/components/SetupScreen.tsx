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
    source: 'Project Settings -> API -> Project URL',
    scope: 'Server',
  },
  {
    key: 'SUPABASE_ANON_KEY',
    source: 'Project Settings -> API -> anon public key',
    scope: 'Server',
  },
  {
    key: 'SUPABASE_SERVICE_ROLE_KEY',
    source: 'Project Settings -> API -> service_role secret key',
    scope: 'Server secret',
  },
  {
    key: 'VITE_SUPABASE_URL',
    source: 'Same Project URL (for browser sign-in)',
    scope: 'Client',
  },
  {
    key: 'VITE_SUPABASE_ANON_KEY',
    source: 'Same anon public key (for browser sign-in)',
    scope: 'Client',
  },
];

const RAZORPAY_KEYS = [
  { key: 'RAZORPAY_KEY_ID', note: 'Test Mode Key ID' },
  { key: 'RAZORPAY_KEY_SECRET', note: 'Test Mode Key Secret (server only)' },
  { key: 'RAZORPAY_WEBHOOK_SECRET', note: 'Webhook signing secret for /api/webhooks/razorpay' },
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
      .catch(() => setSchemaSql('Unable to load setup instructions. Run supabase/schema.sql in Supabase SQL Editor.'));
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
        reason: 'Could not reach the server verification endpoint.',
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
    <div className="min-h-screen bg-[#FAF9F5] dark:bg-[#0E1524] text-[#14213D] dark:text-[#E8EDF5]">
      <header className="border-b border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-6 px-6 py-4">
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            Ordo
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleDark}
              className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] p-2 text-[#52607A] dark:text-[#9AA7BE] hover:bg-[#F3F1EC] dark:hover:bg-[#1B2740]"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10 space-y-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#2F6652] dark:text-[#4F9B7F]">
              One Workspace. Complete Control.
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#14213D] dark:text-[#E8EDF5]">
              Connect your external Supabase project
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#52607A] dark:text-[#9AA7BE]">
              Ordo stores all data in your own Supabase PostgreSQL database with Row-Level Security and zero sample records. Razorpay keys can be added later—until then, invoices stay pending and paid plan upgrades remain locked.
            </p>
          </div>

          <button
            type="button"
            disabled={verifying}
            onClick={handleVerify}
            className={primaryButtonClass}
          >
            <RefreshCw className={`h-4 w-4 ${verifying ? 'animate-spin' : ''}`} />
            <span>{verifying ? 'Checking...' : 'Verify connection & schema'}</span>
          </button>
        </div>

        {/* Live verification readout */}
        {verifyResult && (
          <section
            className={`rounded-md border p-4 text-sm ${
              verifyResult.connected &&
              verifyResult.plansSeeded &&
              verifyResult.rolesSeeded &&
              verifyResult.storageBucketReady
                ? 'border-[#2F6652]/40 bg-[#F1F7F4] dark:bg-[#13261F] text-[#1D4B3A] dark:text-[#86E0BE]'
                : 'border-[#A16207]/40 bg-[#FEF9EC] dark:bg-[#2E2411] text-[#7C4A03] dark:text-[#F5CF7A]'
            }`}
          >
            <p className="font-semibold">{verifyResult.reason}</p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
              <span>Tables ready: {verifyResult.missingTables.length === 0 && verifyResult.connected ? 'Yes (12/12)' : `Missing ${verifyResult.missingTables.join(', ') || 'connection'}`}</span>
              <span>Plans catalog: {verifyResult.plansSeeded ? 'Ready' : 'Not seeded'}</span>
              <span>System roles: {verifyResult.rolesSeeded ? 'Ready' : 'Not seeded'}</span>
              <span>Storage bucket: {verifyResult.storageBucketReady ? 'Ready' : 'Missing ordo-documents'}</span>
            </div>
            {verifyResult.diagnostics &&
              (verifyResult.diagnostics.anonKeysMatch === false ||
                verifyResult.diagnostics.urlsMatch === false ||
                verifyResult.diagnostics.serviceKeyMatchesAnon === true) && (
                <div className="mt-2 space-y-1 border-t border-current/20 pt-2 text-xs">
                  {verifyResult.diagnostics.urlsMatch === false && (
                    <p>• <strong>SUPABASE_URL</strong> and <strong>VITE_SUPABASE_URL</strong> do not match.</p>
                  )}
                  {verifyResult.diagnostics.anonKeysMatch === false && (
                    <p>• <strong>SUPABASE_ANON_KEY</strong> and <strong>VITE_SUPABASE_ANON_KEY</strong> do not match — set both to the exact same publishable/anon key.</p>
                  )}
                  {verifyResult.diagnostics.serviceKeyMatchesAnon === true && (
                    <p>• <strong>SUPABASE_SERVICE_ROLE_KEY</strong> matches your anon key — replace it with your secret/service_role key.</p>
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
          <section className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] p-5 space-y-5">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <KeyRound className="h-4 w-4 text-[#2F6652] dark:text-[#4F9B7F]" />
                <span>1. Add Supabase keys in Secrets</span>
              </div>
              <p className="mt-1 text-xs text-[#52607A] dark:text-[#9AA7BE]">
                Server ready: <strong>{serverConfigured ? 'Yes' : 'No'}</strong> · Browser ready:{' '}
                <strong>{clientConfigured ? 'Yes' : 'No'}</strong>
              </p>

              <div className="mt-3 divide-y divide-[#DDD9CE] dark:divide-[#27344E] border-t border-[#DDD9CE] dark:border-[#27344E]">
                {SUPABASE_KEYS.map((item) => {
                  const isClientFlag =
                    item.key === 'VITE_SUPABASE_URL' || item.key === 'VITE_SUPABASE_ANON_KEY';
                  const ready = keyFlags[item.key] ?? (isClientFlag ? clientConfigured : false);
                  return (
                    <div key={item.key} className="flex items-start justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <code className="font-mono text-xs font-medium text-[#14213D] dark:text-[#E8EDF5]">
                          {item.key}
                        </code>
                        <p className="mt-0.5 text-[11px] text-[#52607A] dark:text-[#9AA7BE]">
                          {item.scope} · {item.source}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                          ready
                            ? 'text-[#1E6F4E] dark:text-[#4FB286]'
                            : 'text-[#A16207] dark:text-[#E5B24D]'
                        }`}
                      >
                        {ready ? 'Configured' : 'Missing'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[#DDD9CE] dark:border-[#27344E] pt-4">
              <p className="text-xs font-semibold text-[#14213D] dark:text-[#E8EDF5]">
                Google OAuth redirect URL (Supabase Auth → URL Configuration)
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="flex-1 truncate rounded border border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5] dark:bg-[#0E1524] px-2.5 py-1.5 font-mono text-[11px]">
                  {redirectUrl}
                </code>
                <button type="button" onClick={copyRedirect} className={secondaryButtonClass}>
                  {copiedRedirect ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedRedirect ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="border-t border-[#DDD9CE] dark:border-[#27344E] pt-4">
              <p className="text-xs font-semibold text-[#14213D] dark:text-[#E8EDF5]">
                Optional later: Razorpay Test Mode keys
              </p>
              <p className="mt-0.5 text-[11px] text-[#52607A] dark:text-[#9AA7BE]">
                You can leave these blank for now. Invoices remain pending and paid plan upgrades stay locked until you add them.
              </p>
              <div className="mt-2 space-y-1.5">
                {RAZORPAY_KEYS.map((rk) => (
                  <div key={rk.key} className="flex items-center justify-between gap-2 text-[11px]">
                    <code className="font-mono text-[#52607A] dark:text-[#9AA7BE]">{rk.key}</code>
                    <span className="text-[#52607A] dark:text-[#9AA7BE]">
                      {keyFlags[rk.key] ? 'Configured' : 'Deferred'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Step 2: Schema migration */}
          <section className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Database className="h-4 w-4 text-[#2F6652] dark:text-[#4F9B7F]" />
                <span>2. Run schema &amp; RLS migration</span>
              </div>
              <button type="button" onClick={copySql} className={secondaryButtonClass}>
                {copiedSql ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedSql ? 'Copied' : 'Copy instructions'}</span>
              </button>
            </div>
            <p className="mt-1.5 text-xs text-[#52607A] dark:text-[#9AA7BE]">
              Run the full contents of <code className="font-mono">supabase/schema.sql</code> from the repository in Supabase Dashboard → <strong>SQL Editor</strong> → <strong>New query</strong> → <strong>Run</strong>. This creates all 12 tables, tenant RLS policies, plan catalog, system roles, and private <code className="font-mono">ordo-documents</code> bucket with zero demo business records.
            </p>
            <pre className="mt-4 h-80 flex-1 overflow-auto rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5] dark:bg-[#0E1524] p-3 font-mono text-[11px] leading-relaxed text-[#14213D] dark:text-[#C9D4E6] whitespace-pre-wrap">
              {schemaSql || 'Loading setup instructions...'}
            </pre>

            <div className="mt-4 flex items-start gap-2 text-xs text-[#52607A] dark:text-[#9AA7BE]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2F6652] dark:text-[#4F9B7F]" />
              <span>
                In Supabase Auth → Providers, enable <strong>Email</strong> and <strong>Google</strong>, then click <strong>Verify connection &amp; schema</strong> above to confirm everything is ready.
              </span>
            </div>
          </section>
        </div>

        {/* Concise checklist */}
        <section className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/60 dark:bg-[#1B2740]/40 p-5">
          <h2 className="text-xs font-semibold text-[#14213D] dark:text-[#E8EDF5]">
            Quick setup order
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 text-xs text-[#52607A] dark:text-[#9AA7BE]">
            <div className="flex items-start gap-2">
              <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${serverConfigured && clientConfigured ? 'text-[#1E6F4E] dark:text-[#4FB286]' : 'text-[#7D899E]'}`} />
              <span>Add the 5 Supabase keys in AI Studio Secrets and reload.</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${verifyResult?.connected ? 'text-[#1E6F4E] dark:text-[#4FB286]' : 'text-[#7D899E]'}`} />
              <span>Run <code className="font-mono">supabase/schema.sql</code> once in Supabase SQL Editor and click Verify.</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${status?.razorpayConfigured ? 'text-[#1E6F4E] dark:text-[#4FB286]' : 'text-[#7D899E]'}`} />
              <span>Later, add Razorpay test keys &amp; webhook secret to enable payments and upgrades.</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
