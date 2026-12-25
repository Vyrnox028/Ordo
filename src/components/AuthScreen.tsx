import React, { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { supabase } from '../lib/supabase.ts';
import { apiFetch } from '../lib/api.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './ui.tsx';

export function AuthScreen({
  darkMode,
  onToggleDark,
  onAuthenticated,
}: {
  darkMode: boolean;
  onToggleDark: () => void;
  onAuthenticated: () => void;
}) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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
      } else {
        const { data, error: err } = await supabase.auth.signUp({ email, password });
        if (err) throw err;
        if (data.session) {
          onAuthenticated();
        } else {
          setNotice('Check your inbox to confirm your email, then sign in.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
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
    <div className="min-h-screen bg-[#FAF9F5] dark:bg-[#0E1524] text-[#14213D] dark:text-[#E8EDF5] flex flex-col">
      <header className="border-b border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-4">
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            Ordo
          </span>
          <div className="flex items-center gap-3">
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

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="grid w-full max-w-4xl overflow-hidden rounded-lg border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] md:grid-cols-2">
          <div className="flex flex-col justify-between border-b md:border-b-0 md:border-r border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/50 p-8">
            <div>
              <p className="text-xs font-medium text-[#2F6652] dark:text-[#4F9B7F]">
                One Workspace. Complete Control.
              </p>
              <h1 className="mt-3 font-display text-2xl font-bold tracking-tight leading-snug">
                Calm, structured operations for small businesses and service teams.
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-[#52607A] dark:text-[#9AA7BE]">
                Manage CRM pipelines, team assignments, GST-ready INR invoices, Razorpay payments, and audit logs from one ledger-clean workspace. Every new business starts completely empty with real records only.
              </p>
            </div>
            <div className="mt-8 border-t border-[#DDD9CE] dark:border-[#27344E] pt-4 text-xs text-[#52607A] dark:text-[#9AA7BE]">
              Row-level isolated PostgreSQL · Server-verified Razorpay webhooks · CSV, Excel &amp; PDF exports
            </div>
          </div>

          <div className="p-8">
            <div className="flex gap-1 rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5] dark:bg-[#0E1524] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError('');
                }}
                className={`flex-1 rounded py-1.5 text-xs font-medium transition-colors ${
                  mode === 'signin'
                    ? 'bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5] border border-[#DDD9CE] dark:border-[#27344E]'
                    : 'text-[#52607A] dark:text-[#9AA7BE]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError('');
                }}
                className={`flex-1 rounded py-1.5 text-xs font-medium transition-colors ${
                  mode === 'signup'
                    ? 'bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5] border border-[#DDD9CE] dark:border-[#27344E]'
                    : 'text-[#52607A] dark:text-[#9AA7BE]'
                }`}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
                  placeholder="name@company.com"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="auth-password">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                  placeholder="Minimum 6 characters"
                />
              </div>

              {error && (
                <p className="rounded-md border border-[#B42318]/30 bg-[#FEF3F2] dark:bg-[#2A1615] px-3 py-2 text-xs text-[#912018] dark:text-[#FCA5A5]">
                  {error}
                </p>
              )}
              {notice && (
                <p className="rounded-md border border-[#2F6652]/30 bg-[#F1F7F4] dark:bg-[#13261F] px-3 py-2 text-xs text-[#1D4B3A] dark:text-[#86E0BE]">
                  {notice}
                </p>
              )}

              <button type="submit" disabled={loading} className={`${primaryButtonClass} w-full`}>
                {loading
                  ? 'Please wait...'
                  : mode === 'signin'
                  ? 'Sign in with email'
                  : 'Create account'}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3 text-xs text-[#52607A] dark:text-[#9AA7BE]">
              <div className="h-px flex-1 bg-[#DDD9CE] dark:bg-[#27344E]" />
              <span>or</span>
              <div className="h-px flex-1 bg-[#DDD9CE] dark:bg-[#27344E]" />
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              className={`${secondaryButtonClass} w-full`}
            >
              Continue with Google
            </button>
          </div>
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
  const [inviteToken, setInviteToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiFetch('/api/workspace/onboard', {
        method: 'POST',
        body: JSON.stringify(
          mode === 'create'
            ? { fullName, businessName, gstin, phone, address }
            : { fullName, phone, inviteToken }
        ),
      });
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to finish setup.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] dark:bg-[#0E1524] flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-lg border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#2F6652] dark:text-[#4F9B7F]">Ordo Workspace Setup</p>
            <h1 className="mt-1 font-display text-xl font-bold text-[#14213D] dark:text-[#E8EDF5]">
              Set up your business workspace
            </h1>
            <p className="mt-1 text-xs text-[#52607A] dark:text-[#9AA7BE]">
              Signed in as {email} · Starts completely empty with real data only.
            </p>
          </div>
          <button type="button" onClick={onSignOut} className="text-xs text-[#52607A] hover:underline whitespace-nowrap">
            Sign out
          </button>
        </div>

        <div className="mt-5 flex gap-1 rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5] dark:bg-[#0E1524] p-1">
          <button
            type="button"
            onClick={() => setMode('create')}
            className={`flex-1 rounded py-1.5 text-xs font-medium ${
              mode === 'create'
                ? 'bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5] border border-[#DDD9CE] dark:border-[#27344E]'
                : 'text-[#52607A] dark:text-[#9AA7BE]'
            }`}
          >
            Create new business
          </button>
          <button
            type="button"
            onClick={() => setMode('join')}
            className={`flex-1 rounded py-1.5 text-xs font-medium ${
              mode === 'join'
                ? 'bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5] border border-[#DDD9CE] dark:border-[#27344E]'
                : 'text-[#52607A] dark:text-[#9AA7BE]'
            }`}
          >
            Join with invite token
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
              <div>
                <label className={labelClass}>Business name</label>
                <input
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. Sharma Advisory LLP"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>GSTIN (optional)</label>
                  <input
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    className={`${inputClass} font-mono`}
                    placeholder="22AAAAA0000A1Z5"
                  />
                </div>
                <div>
                  <label className={labelClass}>Phone (optional)</label>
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
            </>
          ) : (
            <div>
              <label className={labelClass}>Invitation token</label>
              <input
                required
                value={inviteToken}
                onChange={(e) => setInviteToken(e.target.value)}
                className={`${inputClass} font-mono`}
                placeholder="Paste the invite token shared by your Owner"
              />
            </div>
          )}

          {error && (
            <p className="rounded-md border border-[#B42318]/30 bg-[#FEF3F2] dark:bg-[#2A1615] px-3 py-2 text-xs text-[#912018] dark:text-[#FCA5A5]">
              {error}
            </p>
          )}

          <button type="submit" disabled={loading} className={`${primaryButtonClass} w-full`}>
            {loading
              ? 'Setting up...'
              : mode === 'create'
              ? 'Create empty workspace'
              : 'Join workspace'}
          </button>
        </form>
      </div>
    </div>
  );
}
