import { useCallback, useEffect, useState } from 'react';
import { Bell, LogOut, Moon, Sun } from 'lucide-react';
import type { ModuleTab, Task, WorkspaceBootstrap } from './shared/types.ts';
import { isSupabaseClientConfigured, supabase } from './lib/supabase.ts';
import { apiFetch } from './lib/api.ts';
import { formatDateTime } from './lib/format.ts';
import { SetupScreen } from './components/SetupScreen.tsx';
import { AuthScreen, OnboardingScreen } from './components/AuthScreen.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { CRMView } from './components/CRMView.tsx';
import { TasksView } from './components/TasksView.tsx';
import { TeamView } from './components/TeamView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { BillingView } from './components/BillingView.tsx';
import { Drawer, LoadingRows, StatusText, ToastContainer, type ToastItem } from './components/ui.tsx';

const TABS: Array<{ id: ModuleTab; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'crm', label: 'CRM' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'team', label: 'Team' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'billing', label: 'Billing' },
];

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [serverSupabaseOk, setServerSupabaseOk] = useState<boolean | null>(null);
  const [schemaReady, setSchemaReady] = useState<boolean | null>(null);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [workspace, setWorkspace] = useState<WorkspaceBootstrap | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [activeTab, setActiveTab] = useState<ModuleTab>('dashboard');

  const [remindersOpen, setRemindersOpen] = useState(false);
  const [reminders, setReminders] = useState<Task[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const toggleDark = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('ordo_theme', next ? 'dark' : 'light');
    } catch {}
  };

  useEffect(() => {
    fetch('/api/config-status')
      .then((r) => r.json())
      .then(async (d) => {
        const configured = Boolean(d.supabaseConfigured);
        setServerSupabaseOk(configured);
        if (!configured) {
          setSchemaReady(false);
          return;
        }
        try {
          const v = await fetch('/api/setup/verify').then((r) => r.json());
          setSchemaReady(Boolean(v.connected && v.plansSeeded && v.rolesSeeded));
        } catch {
          setSchemaReady(false);
        }
      })
      .catch(() => {
        setServerSupabaseOk(false);
        setSchemaReady(false);
      });
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    try {
      const data = await apiFetch<WorkspaceBootstrap>('/api/workspace/bootstrap');
      setWorkspace(data);
      if (!data.needsOnboarding) {
        apiFetch<{ reminders: Task[] }>('/api/reminders')
          .then((r) => setReminders(r.reminders))
          .catch(() => {});
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to load workspace.', 'error');
    } finally {
      setLoadingWorkspace(false);
    }
  }, [pushToast]);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      const email = data.session?.user?.email ?? null;
      setSessionEmail(email);
      setAuthReady(true);
      if (email) loadWorkspace();
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const email = session?.user?.email ?? null;
      setSessionEmail(email);
      if (email) {
        loadWorkspace();
      } else {
        setWorkspace(null);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, [loadWorkspace]);

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setWorkspace(null);
    setSessionEmail(null);
    setActiveTab('dashboard');
  };

  if (serverSupabaseOk === null || schemaReady === null || !authReady) {
    return (
      <div className="min-h-screen bg-[#FAF9F5] dark:bg-[#0E1524] flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <p className="mb-3 font-display text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5]">
            Loading Ordo...
          </p>
          <LoadingRows rows={3} />
        </div>
      </div>
    );
  }

  if (!serverSupabaseOk || !isSupabaseClientConfigured || !schemaReady) {
    return (
      <>
        <SetupScreen
          serverConfigured={serverSupabaseOk}
          clientConfigured={isSupabaseClientConfigured}
          darkMode={darkMode}
          onToggleDark={toggleDark}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (!sessionEmail) {
    return (
      <>
        <AuthScreen
          darkMode={darkMode}
          onToggleDark={toggleDark}
          onAuthenticated={loadWorkspace}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (loadingWorkspace && !workspace) {
    return (
      <div className="min-h-screen bg-[#FAF9F5] dark:bg-[#0E1524] flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <LoadingRows rows={4} />
        </div>
      </div>
    );
  }

  if (!workspace || workspace.needsOnboarding) {
    return (
      <>
        <OnboardingScreen
          email={sessionEmail}
          onComplete={loadWorkspace}
          onSignOut={handleSignOut}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F5] dark:bg-[#0E1524] text-[#14213D] dark:text-[#E8EDF5]">
      {/* Single-row top office bar */}
      <header className="sticky top-0 z-30 border-b border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5]/95 dark:bg-[#0E1524]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-lg font-bold tracking-tight text-[#14213D] dark:text-[#E8EDF5] whitespace-nowrap shrink-0">
              Ordo
            </span>
            <span className="hidden sm:inline text-[#DDD9CE] dark:text-[#27344E]">/</span>
            <span className="hidden sm:inline truncate text-sm text-[#52607A] dark:text-[#9AA7BE]">
              {workspace.business?.name}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRemindersOpen(true)}
              className="relative rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] p-2 text-[#52607A] dark:text-[#9AA7BE] hover:bg-[#F3F1EC] dark:hover:bg-[#1B2740]"
              aria-label="Open due reminders"
            >
              <Bell className="h-4 w-4" />
              {reminders.length > 0 && (
                <span className="ml-1 font-mono text-[10px] font-semibold text-[#B42318] dark:text-[#F07167]">
                  {reminders.length}
                </span>
              )}
            </button>

            <PWAInstallButton />

            <button
              type="button"
              onClick={toggleDark}
              className="rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] p-2 text-[#52607A] dark:text-[#9AA7BE] hover:bg-[#F3F1EC] dark:hover:bg-[#1B2740]"
              aria-label="Toggle light or dark mode"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] px-3 py-1.5 text-xs font-medium text-[#52607A] dark:text-[#9AA7BE] hover:text-[#14213D] dark:hover:text-[#E8EDF5] whitespace-nowrap"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Folder-tab navigation + connected paper ledger sheet */}
      <div className="mx-auto max-w-7xl px-3 pt-6 pb-16 sm:px-6">
        <nav
          aria-label="Workspace modules"
          className="no-scrollbar flex items-end gap-1 overflow-x-auto px-1"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative whitespace-nowrap shrink-0 rounded-t-md border px-4 py-2 text-xs sm:text-sm font-medium transition-colors ${
                  active
                    ? 'z-10 -mb-px border-[#DDD9CE] dark:border-[#27344E] border-b-white dark:border-b-[#151F33] bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5]'
                    : 'border-transparent bg-[#F3F1EC]/80 dark:bg-[#1B2740]/50 text-[#52607A] dark:text-[#9AA7BE] hover:bg-[#F3F1EC] dark:hover:bg-[#1B2740] hover:text-[#14213D] dark:hover:text-[#E8EDF5]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <main className="rounded-b-lg rounded-tr-lg border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] p-5 sm:p-8 min-h-[65vh]">
          {activeTab === 'dashboard' && (
            <DashboardView
              workspace={workspace}
              onNavigate={setActiveTab}
              onToast={pushToast}
            />
          )}
          {activeTab === 'crm' && (
            <CRMView
              workspace={workspace}
              onWorkspaceChanged={loadWorkspace}
              onToast={pushToast}
            />
          )}
          {activeTab === 'tasks' && (
            <TasksView
              workspace={workspace}
              onNavigate={setActiveTab}
              onToast={pushToast}
            />
          )}
          {activeTab === 'team' && (
            <TeamView
              workspace={workspace}
              onNavigate={setActiveTab}
              onWorkspaceChanged={loadWorkspace}
              onToast={pushToast}
            />
          )}
          {activeTab === 'analytics' && (
            <AnalyticsView
              workspace={workspace}
              onNavigate={setActiveTab}
              onToast={pushToast}
            />
          )}
          {activeTab === 'transactions' && (
            <TransactionsView
              workspace={workspace}
              onNavigate={setActiveTab}
              onToast={pushToast}
            />
          )}
          {activeTab === 'billing' && (
            <BillingView
              workspace={workspace}
              onWorkspaceChanged={loadWorkspace}
              onToast={pushToast}
            />
          )}
        </main>

        <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#52607A] dark:text-[#9AA7BE]">
          <span>Ordo — One Workspace. Complete Control.</span>
          <span>
            {workspace.user?.full_name} · {workspace.role?.name} · {workspace.plan?.name} plan
          </span>
        </footer>
      </div>

      {/* In-app reminders drawer */}
      <Drawer
        open={remindersOpen}
        title="Task reminders"
        subtitle="Open tasks due within 48 hours or overdue"
        onClose={() => setRemindersOpen(false)}
      >
        {reminders.length === 0 ? (
          <p className="text-sm text-[#52607A] dark:text-[#9AA7BE]">
            You are all caught up. No due reminders right now.
          </p>
        ) : (
          <div className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
            {reminders.map((t) => (
              <div key={t.id} className="py-3">
                <p className="text-sm font-medium text-[#14213D] dark:text-[#E8EDF5]">{t.title}</p>
                <div className="mt-1 flex items-center justify-between text-xs text-[#52607A] dark:text-[#9AA7BE]">
                  <span className="font-mono">{formatDateTime(t.due_at)}</span>
                  <StatusText status={t.priority} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
      <OfflineIndicator />
    </div>
  );
}
