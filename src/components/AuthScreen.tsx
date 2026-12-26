import React, { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { supabase } from '../lib/supabase.ts';
import { apiFetch } from '../lib/api.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { OrdoLogo } from './OrdoLogo.tsx';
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
          setNotice('Check your inbox to confirm your email, then come back to sign in.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign you in. Please try again.');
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
    <div className="ledger-canvas min-h-screen text-[#14213D] dark:text-[#E9EEF6] flex flex-col">
      <header className="border-b border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/95 dark:bg-[#0D1422]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <OrdoLogo size="md" />
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <PWAInstallButton />
            </div>
            <button
              type="button"
              onClick={onToggleDark}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] text-[#4F5E78] dark:text-[#9AA8C0] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A]"
              aria-label="Toggle light or dark mode"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-4xl">
          {/* Folder-tab header strip attached to the sign-in ledger */}
          <div className="flex items-end gap-1 px-1">
            <div className="rounded-t-md border border-[#DDD6C7] dark:border-[#26324A] border-b-[#FFFEFB] dark:border-b-[#141D2F] bg-[#FFFEFB] dark:bg-[#141D2F] px-3.5 py-1.5 text-xs font-medium text-[#14213D] dark:text-[#E9EEF6] -mb-px z-10">
              {mode === 'signin' ? 'Sign in to workspace' : 'Open a new account'}
            </div>
          </div>

          <div className="grid overflow-hidden rounded-b-lg rounded-tr-lg border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] md:grid-cols-2">
            {/* Left overview column */}
            <div className="flex flex-col justify-between border-b md:border-b-0 md:border-r border-[#DDD6C7] dark:border-[#26324A] bg-[#F4F0E6]/70 dark:bg-[#0F1727] p-7 sm:p-9">
              <div>
                <p className="text-xs font-medium text-[#2C6550] dark:text-[#56A789]">
                  One Workspace. Complete Control.
                </p>
                <h1 className="mt-3 font-display text-2xl sm:text-[26px] font-bold tracking-tight leading-snug text-[#14213D] dark:text-[#E9EEF6]">
                  An orderly office for your customers, tasks, and invoices.
                </h1>
                <p className="mt-4 text-sm leading-relaxed text-[#4F5E78] dark:text-[#9AA8C0]">
                  Keep track of every lead, follow-up, team assignment, and GST-ready invoice in one calm place. Every new business starts blank with only your real records.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-2 border-t border-[#DDD6C7] dark:border-[#26324A] pt-5 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                <p>Private workspace kept separate for your business</p>
                <p>Rupee invoicing with optional GST breakdown</p>
                <p>Download spreadsheets and PDF statements anytime</p>
              </div>
            </div>

            {/* Right form column */}
            <div className="p-7 sm:p-9">
              <div className="flex items-end gap-1 border-b border-[#DDD6C7] dark:border-[#26324A]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError('');
                    setNotice('');
                  }}
                  className={`flex-1 rounded-t-md border px-3 py-2 text-xs font-medium transition-colors -mb-px ${
                    mode === 'signin'
                      ? 'border-[#DDD6C7] dark:border-[#26324A] border-b-[#FFFEFB] dark:border-b-[#141D2F] bg-[#FFFEFB] dark:bg-[#141D2F] text-[#14213D] dark:text-[#E9EEF6]'
                      : 'border-transparent bg-[#F0ECE1]/60 dark:bg-[#19243A]/50 text-[#4F5E78] dark:text-[#9AA8C0] hover:text-[#14213D] dark:hover:text-[#E9EEF6]'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError('');
                    setNotice('');
                  }}
                  className={`flex-1 rounded-t-md border px-3 py-2 text-xs font-medium transition-colors -mb-px ${
                    mode === 'signup'
                      ? 'border-[#DDD6C7] dark:border-[#26324A] border-b-[#FFFEFB] dark:border-b-[#141D2F] bg-[#FFFEFB] dark:bg-[#141D2F] text-[#14213D] dark:text-[#E9EEF6]'
                      : 'border-transparent bg-[#F0ECE1]/60 dark:bg-[#19243A]/50 text-[#4F5E78] dark:text-[#9AA8C0] hover:text-[#14213D] dark:hover:text-[#E9EEF6]'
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
                    placeholder="you@yourbusiness.com"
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
                    placeholder="At least 6 characters"
                  />
                </div>

                {error && (
                  <p className="rounded-md border border-[#AD2A1E]/25 bg-[#FEF3F2] dark:border-[#F07167]/30 dark:bg-[#2A1615] px-3 py-2 text-xs text-[#8E2218] dark:text-[#FCA5A5]">
                    {error}
                  </p>
                )}
                {notice && (
                  <p className="rounded-md border border-[#2C6550]/30 bg-[#EBF4F0] dark:border-[#56A789]/35 dark:bg-[#142B24] px-3 py-2 text-xs text-[#1C4D3B] dark:text-[#86E0BE]">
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

              <div className="my-5 flex items-center gap-3 text-xs text-[#778399] dark:text-[#6D7C97]">
                <div className="h-px flex-1 bg-[#E9E3D6] dark:bg-[#1E293F]" />
                <span>or</span>
                <div className="h-px flex-1 bg-[#E9E3D6] dark:bg-[#1E293F]" />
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
      setError(err instanceof Error ? err.message : 'Unable to finish setting up your workspace.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ledger-canvas min-h-screen flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg">
        <div className="mb-4 flex items-center justify-between px-1">
          <OrdoLogo size="md" />
          <button
            type="button"
            onClick={onSignOut}
            className="text-xs font-medium text-[#4F5E78] dark:text-[#9AA8C0] hover:text-[#14213D] dark:hover:text-[#E9EEF6] hover:underline whitespace-nowrap"
          >
            Sign out
          </button>
        </div>

        <div className="flex items-end gap-1 px-1">
          <div className="rounded-t-md border border-[#DDD6C7] dark:border-[#26324A] border-b-[#FFFEFB] dark:border-b-[#141D2F] bg-[#FFFEFB] dark:bg-[#141D2F] px-3.5 py-1.5 text-xs font-medium text-[#14213D] dark:text-[#E9EEF6] -mb-px z-10">
            First-time setup
          </div>
        </div>

        <div className="rounded-b-lg rounded-tr-lg border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] p-6 sm:p-7">
          <div>
            <h1 className="font-display text-xl font-bold text-[#14213D] dark:text-[#E9EEF6]">
              Set up your business folder
            </h1>
            <p className="mt-1 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
              Signed in as <span className="font-medium text-[#14213D] dark:text-[#E9EEF6]">{email}</span>. Your workspace starts clean with no sample records.
            </p>
          </div>

          <div className="mt-5 flex items-end gap-1 border-b border-[#DDD6C7] dark:border-[#26324A]">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setError('');
              }}
              className={`flex-1 rounded-t-md border px-3 py-2 text-xs font-medium -mb-px ${
                mode === 'create'
                  ? 'border-[#DDD6C7] dark:border-[#26324A] border-b-[#FFFEFB] dark:border-b-[#141D2F] bg-[#FFFEFB] dark:bg-[#141D2F] text-[#14213D] dark:text-[#E9EEF6]'
                  : 'border-transparent bg-[#F0ECE1]/60 dark:bg-[#19243A]/50 text-[#4F5E78] dark:text-[#9AA8C0]'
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
                  ? 'border-[#DDD6C7] dark:border-[#26324A] border-b-[#FFFEFB] dark:border-b-[#141D2F] bg-[#FFFEFB] dark:bg-[#141D2F] text-[#14213D] dark:text-[#E9EEF6]'
                  : 'border-transparent bg-[#F0ECE1]/60 dark:bg-[#19243A]/50 text-[#4F5E78] dark:text-[#9AA8C0]'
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
              <p className="rounded-md border border-[#AD2A1E]/25 bg-[#FEF3F2] dark:border-[#F07167]/30 dark:bg-[#2A1615] px-3 py-2 text-xs text-[#8E2218] dark:text-[#FCA5A5]">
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
