import { useCallback, useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import {
  BarChart3,
  Bell,
  CheckSquare,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Settings,
  Sun,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import type { ModuleTab, Task, WorkspaceBootstrap } from './shared/types.ts';
import { isSupabaseClientConfigured, supabase } from './lib/supabase.ts';
import { apiFetch } from './lib/api.ts';
import { formatDateTime, formatLimit, getInitials } from './lib/format.ts';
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
import { SettingsView } from './components/SettingsView.tsx';
import { OrdoLogo } from './components/OrdoLogo.tsx';
import { Drawer, LoadingRows, StatusText, ToastContainer, type ToastItem } from './components/ui.tsx';

interface NavItem {
  id: ModuleTab;
  label: string;
  icon: ComponentType<{ className?: string }>;
  group: 'main' | 'manage';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'main' },
  { id: 'crm', label: 'CRM', icon: Users, group: 'main' },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare, group: 'main' },
  { id: 'transactions', label: 'Transactions', icon: Receipt, group: 'main' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, group: 'manage' },
  { id: 'team', label: 'Team', icon: UsersRound, group: 'manage' },
  { id: 'billing', label: 'Billing', icon: CreditCard, group: 'manage' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'manage' },
];

const MOBILE_PRIMARY_IDS: ModuleTab[] = ['dashboard', 'crm', 'tasks', 'transactions'];
const MOBILE_PRIMARY_ITEMS = MOBILE_PRIMARY_IDS.map(
  (id) => NAV_ITEMS.find((item) => item.id === id)!
);
const MOBILE_MORE_ITEMS = NAV_ITEMS.filter((item) => !MOBILE_PRIMARY_IDS.includes(item.id));

const TAB_LABELS: Record<ModuleTab, string> = {
  dashboard: 'Dashboard',
  crm: 'CRM',
  tasks: 'Tasks',
  team: 'Team',
  analytics: 'Analytics',
  transactions: 'Transactions',
  billing: 'Billing',
  settings: 'Settings',
};

function readInitialSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem('ordo_sidebar_collapsed') === 'true';
  } catch {
    return false;
  }
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readInitialSidebarCollapsed);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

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

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ordo_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  const handleNavigate = (tab: ModuleTab) => {
    setActiveTab(tab);
    setMobileMoreOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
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
      pushToast(err instanceof Error ? err.message : 'Unable to load your workspace.', 'error');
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
    setMobileMoreOpen(false);
    await supabase.auth.signOut();
    setWorkspace(null);
    setSessionEmail(null);
    setActiveTab('dashboard');
  };

  if (serverSupabaseOk === null || schemaReady === null || !authReady) {
    return (
      <div className="ledger-canvas min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-lg border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] p-6">
          <div className="mb-4">
            <OrdoLogo size="md" />
          </div>
          <p className="mb-3 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
            Opening your workspace...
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
      <div className="ledger-canvas min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] p-6">
          <div className="mb-4">
            <OrdoLogo size="md" />
          </div>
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

  const usersLimit = workspace.plan?.max_users ?? null;
  const contactsLimit = workspace.plan?.max_contacts ?? null;
  const usersPct = usersLimit ? Math.min(100, Math.round((workspace.usage.usersCount / usersLimit) * 100)) : 12;
  const contactsPct = contactsLimit
    ? Math.min(100, Math.round((workspace.usage.contactsCount / contactsLimit) * 100))
    : 12;
  const isMoreTabActive = MOBILE_MORE_ITEMS.some((item) => item.id === activeTab);

  const renderSidebarNavGroup = (group: 'main' | 'manage', title: string) => {
    const items = NAV_ITEMS.filter((i) => i.group === group);
    return (
      <div className="space-y-1">
        {!sidebarCollapsed && (
          <p className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-[#778399] dark:text-[#6D7C97]">
            {title}
          </p>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              title={sidebarCollapsed ? item.label : undefined}
              aria-current={active ? 'page' : undefined}
              className={`group relative flex w-full items-center ${
                sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-2.5 px-3 py-2'
              } rounded-md border text-sm font-medium transition-colors duration-150 ${
                active
                  ? 'border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#19243A] text-[#14213D] dark:text-[#E9EEF6]'
                  : 'border-transparent text-[#4F5E78] dark:text-[#9AA8C0] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A]/70 hover:text-[#14213D] dark:hover:text-[#E9EEF6]'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#2C6550] dark:bg-[#56A789]"
                />
              )}
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active
                    ? 'text-[#2C6550] dark:text-[#56A789]'
                    : 'text-[#778399] dark:text-[#6D7C97] group-hover:text-[#14213D] dark:group-hover:text-[#E9EEF6]'
                }`}
              />
              {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="ledger-canvas min-h-screen flex text-[#14213D] dark:text-[#E9EEF6]">
      {/* Desktop collapsible ledger sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-[#DDD6C7] dark:border-[#26324A] bg-[#F4F0E6]/95 dark:bg-[#0F1727] transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {/* Brand header */}
        <div
          className={`flex h-14 items-center border-b border-[#DDD6C7] dark:border-[#26324A] ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center focus:outline-none"
            aria-label="Go to Ordo dashboard"
          >
            <OrdoLogo compact={sidebarCollapsed} size="md" />
          </button>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              className="rounded-md p-1.5 text-[#4F5E78] dark:text-[#9AA8C0] hover:bg-[#EAE4D5] dark:hover:bg-[#19243A] hover:text-[#14213D] dark:hover:text-[#E9EEF6]"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation links */}
        <nav aria-label="Workspace modules" className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
          {renderSidebarNavGroup('main', 'Workspace')}
          {renderSidebarNavGroup('manage', 'Management')}
        </nav>

        {/* Bottom plan usage & expand toggle */}
        <div className="border-t border-[#DDD6C7] dark:border-[#26324A] p-3 space-y-3">
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={toggleSidebar}
              className="flex w-full items-center justify-center rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] p-2 text-[#4F5E78] dark:text-[#9AA8C0] hover:text-[#14213D] dark:hover:text-[#E9EEF6]"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          ) : (
            <>
              <div className="rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                    {workspace.plan?.name} plan
                  </span>
                  <button
                    type="button"
                    onClick={() => handleNavigate('billing')}
                    className="text-[11px] font-medium text-[#2C6550] dark:text-[#56A789] hover:underline shrink-0"
                  >
                    Manage
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#4F5E78] dark:text-[#9AA8C0]">
                    <span>Team seats</span>
                    <span className="font-mono tabular-nums">
                      {workspace.usage.usersCount}/{formatLimit(usersLimit)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[#F0ECE1] dark:bg-[#19243A]">
                    <div
                      className="h-full bg-[#2C6550] dark:bg-[#56A789] transition-[width] duration-300"
                      style={{ width: `${usersPct}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#4F5E78] dark:text-[#9AA8C0]">
                    <span>Contacts</span>
                    <span className="font-mono tabular-nums">
                      {workspace.usage.contactsCount}/{formatLimit(contactsLimit)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[#F0ECE1] dark:bg-[#19243A]">
                    <div
                      className="h-full bg-[#14213D] dark:bg-[#9AA8C0] transition-[width] duration-300"
                      style={{ width: `${contactsPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleNavigate('settings')}
                className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-[#EAE4D5]/70 dark:hover:bg-[#19243A]/70 transition-colors"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#14213D] dark:bg-[#26324A] font-mono text-[11px] font-semibold text-[#F8F5EE]">
                  {getInitials(workspace.user?.full_name || workspace.business?.name || 'O')}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-[#14213D] dark:text-[#E9EEF6]">
                    {workspace.user?.full_name}
                  </p>
                  <p className="truncate text-[11px] text-[#4F5E78] dark:text-[#9AA8C0]">
                    {workspace.role?.name}
                  </p>
                </div>
              </button>
            </>
          )}
        </div>
      </aside>

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Single-row office header */}
        <header className="sticky top-0 z-30 h-14 border-b border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/95 dark:bg-[#0D1422]/95 backdrop-blur">
          <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                className="lg:hidden shrink-0"
                aria-label="Ordo home"
              >
                <OrdoLogo size="sm" />
              </button>
              <div className="hidden lg:flex items-center gap-2 min-w-0">
                <span className="font-display text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6] whitespace-nowrap">
                  {TAB_LABELS[activeTab]}
                </span>
                <span className="text-[#CFC6B3] dark:text-[#2C3A57]">/</span>
                <span className="truncate text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                  {workspace.business?.name}
                </span>
              </div>
              <span className="lg:hidden truncate text-xs text-[#4F5E78] dark:text-[#9AA8C0] border-l border-[#DDD6C7] dark:border-[#26324A] pl-2.5">
                {TAB_LABELS[activeTab]}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setRemindersOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] px-2.5 text-xs font-medium text-[#4F5E78] dark:text-[#9AA8C0] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A] hover:text-[#14213D] dark:hover:text-[#E9EEF6]"
                aria-label="Open due reminders"
                title="Due reminders"
              >
                <Bell className="h-3.5 w-3.5" />
                {reminders.length > 0 && (
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-[#AD2A1E] dark:text-[#F07167]">
                    {reminders.length}
                  </span>
                )}
              </button>

              <div className="hidden sm:block">
                <PWAInstallButton />
              </div>

              <button
                type="button"
                onClick={toggleDark}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] text-[#4F5E78] dark:text-[#9AA8C0] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A] hover:text-[#14213D] dark:hover:text-[#E9EEF6]"
                aria-label="Toggle light or dark mode"
                title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] px-3 text-xs font-medium text-[#4F5E78] dark:text-[#9AA8C0] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A] hover:text-[#14213D] dark:hover:text-[#E9EEF6] whitespace-nowrap"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Sign out</span>
              </button>
            </div>
          </div>
        </header>

        {/* Ledger folder sheet surface */}
        <div className="flex-1 px-3 pt-4 pb-24 sm:px-5 sm:pt-6 lg:px-8 lg:pb-10">
          <div className="mx-auto max-w-[1320px]">
            {/* Subtle folder-tab indicator attached to main paper sheet */}
            <div className="flex items-end gap-1 px-1">
              <div className="inline-flex items-center gap-2 rounded-t-md border border-[#DDD6C7] dark:border-[#26324A] border-b-[#FFFEFB] dark:border-b-[#141D2F] bg-[#FFFEFB] dark:bg-[#141D2F] px-3.5 py-1.5 text-xs font-medium text-[#14213D] dark:text-[#E9EEF6] -mb-px z-10">
                <span className="h-1.5 w-1.5 rounded-sm bg-[#2C6550] dark:bg-[#56A789]" aria-hidden="true" />
                <span>{TAB_LABELS[activeTab]}</span>
              </div>
              <span className="hidden sm:inline px-2 py-1.5 text-[11px] text-[#778399] dark:text-[#6D7C97]">
                {workspace.business?.name} · {workspace.plan?.name} plan
              </span>
            </div>

            <main className="rounded-b-lg rounded-tr-lg border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] p-5 sm:p-7 lg:p-8 min-h-[65vh]">
              {activeTab === 'dashboard' && (
                <DashboardView
                  workspace={workspace}
                  onNavigate={handleNavigate}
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
                  onNavigate={handleNavigate}
                  onToast={pushToast}
                />
              )}
              {activeTab === 'team' && (
                <TeamView
                  workspace={workspace}
                  onNavigate={handleNavigate}
                  onWorkspaceChanged={loadWorkspace}
                  onToast={pushToast}
                />
              )}
              {activeTab === 'analytics' && (
                <AnalyticsView
                  workspace={workspace}
                  onNavigate={handleNavigate}
                  onToast={pushToast}
                />
              )}
              {activeTab === 'transactions' && (
                <TransactionsView
                  workspace={workspace}
                  onNavigate={handleNavigate}
                  onToast={pushToast}
                />
              )}
              {activeTab === 'billing' && (
                <BillingView
                  workspace={workspace}
                  onNavigate={handleNavigate}
                  onWorkspaceChanged={loadWorkspace}
                  onToast={pushToast}
                />
              )}
              {activeTab === 'settings' && (
                <SettingsView
                  workspace={workspace}
                  darkMode={darkMode}
                  onToggleDark={toggleDark}
                  onWorkspaceChanged={loadWorkspace}
                  onSignOut={handleSignOut}
                  onToast={pushToast}
                />
              )}
            </main>

            <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#778399] dark:text-[#6D7C97]">
              <span>Ordo — One Workspace. Complete Control.</span>
              <span>
                {workspace.user?.full_name} · {workspace.role?.name}
              </span>
            </footer>
          </div>
        </div>
      </div>

      {/* Mobile bottom navigation: 4 primary tabs + More drawer */}
      <nav
        aria-label="Primary mobile navigation"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB]/95 dark:bg-[#0F1727]/95 backdrop-blur lg:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="grid grid-cols-5">
          {MOBILE_PRIMARY_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'text-[#2C6550] dark:text-[#56A789]'
                    : 'text-[#4F5E78] dark:text-[#9AA8C0]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-[2px] rounded-b bg-[#2C6550] dark:bg-[#56A789]"
                  />
                )}
                <Icon className="h-4 w-4" />
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
              isMoreTabActive || mobileMoreOpen
                ? 'text-[#2C6550] dark:text-[#56A789]'
                : 'text-[#4F5E78] dark:text-[#9AA8C0]'
            }`}
          >
            {isMoreTabActive && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-4 h-[2px] rounded-b bg-[#2C6550] dark:bg-[#56A789]"
              />
            )}
            <Menu className="h-4 w-4" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile More slide-up sheet */}
      {mobileMoreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-[#0D1422]/50 lg:hidden"
          role="dialog"
          aria-modal="true"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-xl border-t border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] px-4 pt-4 pb-8 shadow-xl"
            style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#DDD6C7] dark:border-[#26324A] pb-3">
              <div>
                <p className="text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                  More workspace pages
                </p>
                <p className="text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                  {workspace.business?.name} · {workspace.plan?.name} plan
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="rounded-md p-1.5 text-[#4F5E78] dark:text-[#9AA8C0] hover:bg-[#F0ECE1] dark:hover:bg-[#19243A]"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {MOBILE_MORE_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex items-center gap-2.5 rounded-md border px-3 py-3 text-sm font-medium ${
                      active
                        ? 'border-[#2C6550]/40 bg-[#EBF4F0] text-[#1C4D3B] dark:border-[#56A789]/40 dark:bg-[#142B24] dark:text-[#86E0BE]'
                        : 'border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/70 dark:bg-[#0D1422]/60 text-[#14213D] dark:text-[#E9EEF6]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-col gap-2 border-t border-[#DDD6C7] dark:border-[#26324A] pt-4">
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setRemindersOpen(true);
                }}
                className="flex items-center justify-between rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/60 dark:bg-[#0D1422]/50 px-3.5 py-2.5 text-sm text-[#14213D] dark:text-[#E9EEF6]"
              >
                <span className="inline-flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#4F5E78] dark:text-[#9AA8C0]" />
                  <span>Task reminders</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-[#4F5E78] dark:text-[#9AA8C0]">
                  {reminders.length}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleDark}
                className="flex items-center justify-between rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/60 dark:bg-[#0D1422]/50 px-3.5 py-2.5 text-sm text-[#14213D] dark:text-[#E9EEF6]"
              >
                <span className="inline-flex items-center gap-2">
                  {darkMode ? (
                    <Sun className="h-4 w-4 text-[#4F5E78] dark:text-[#9AA8C0]" />
                  ) : (
                    <Moon className="h-4 w-4 text-[#4F5E78] dark:text-[#9AA8C0]" />
                  )}
                  <span>{darkMode ? 'Light appearance' : 'Dark appearance'}</span>
                </span>
              </button>

              <PWAInstallButton
                className="w-full py-2.5 text-sm"
                label="Install Ordo app"
                onAfterOpen={() => setMobileMoreOpen(false)}
              />

              <button
                type="button"
                onClick={handleSignOut}
                className="flex items-center justify-center gap-2 rounded-md border border-[#AD2A1E]/25 bg-[#FEF3F2]/70 dark:border-[#F07167]/30 dark:bg-[#2A1615]/50 px-3.5 py-2.5 text-sm font-medium text-[#AD2A1E] dark:text-[#F07167]"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-app reminders drawer */}
      <Drawer
        open={remindersOpen}
        title="Task reminders"
        subtitle="Open tasks due within 48 hours or overdue"
        onClose={() => setRemindersOpen(false)}
      >
        {reminders.length === 0 ? (
          <p className="text-sm text-[#4F5E78] dark:text-[#9AA8C0]">
            You are all caught up. There are no urgent reminders right now.
          </p>
        ) : (
          <div className="divide-y divide-[#E9E3D6] dark:divide-[#1E293F]">
            {reminders.map((t) => (
              <div key={t.id} className="py-3">
                <p className="text-sm font-medium text-[#14213D] dark:text-[#E9EEF6]">{t.title}</p>
                <div className="mt-1 flex items-center justify-between text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                  <span className="font-mono tabular-nums">{formatDateTime(t.due_at)}</span>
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
