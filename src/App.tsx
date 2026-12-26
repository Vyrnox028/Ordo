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
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Settings,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import type { ModuleTab, Task, WorkspaceBootstrap } from './shared/types.ts';
import { isSupabaseClientConfigured, supabase } from './lib/supabase.ts';
import { apiFetch } from './lib/api.ts';
import { formatDateTime, formatLimit, getInitials } from './lib/format.ts';
import { SetupScreen } from './components/SetupScreen.tsx';
import { AuthScreen, OnboardingScreen, ResetPasswordScreen } from './components/AuthScreen.tsx';
import { LegalPage, type LegalPageKey } from './components/LegalPages.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { CRMView } from './components/CRMView.tsx';
import { TasksView } from './components/TasksView.tsx';
import { TeamView } from './components/TeamView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { BillingView } from './components/BillingView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { CosmicGlowCurves, OrdoLogo } from './components/OrdoLogo.tsx';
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

function parseRoutePath(pathname: string): { legal: LegalPageKey | null; isReset: boolean } {
  const clean = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/privacy') return { legal: 'privacy', isReset: false };
  if (clean === '/terms') return { legal: 'terms', isReset: false };
  if (clean === '/refund') return { legal: 'refund', isReset: false };
  if (clean === '/contact') return { legal: 'contact', isReset: false };
  if (clean === '/reset-password') return { legal: null, isReset: true };
  return { legal: null, isReset: false };
}

function hasRecoveryParamsInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const combined = `${window.location.hash}&${window.location.search}`;
  return combined.includes('type=recovery');
}

export default function App() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readInitialSidebarCollapsed);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const [legalPage, setLegalPage] = useState<LegalPageKey | null>(() =>
    typeof window !== 'undefined' ? parseRoutePath(window.location.pathname).legal : null
  );
  const [isResetRoute, setIsResetRoute] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? parseRoutePath(window.location.pathname).isReset || hasRecoveryParamsInUrl()
      : false
  );
  const [hasRecoverySession, setHasRecoverySession] = useState<boolean>(() =>
    hasRecoveryParamsInUrl()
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

  const navigatePath = useCallback((path: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    const parsed = parseRoutePath(path);
    setLegalPage(parsed.legal);
    setIsResetRoute(parsed.isReset);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const openLegalPage = useCallback(
    (page: LegalPageKey) => {
      setMobileMoreOpen(false);
      navigatePath(`/${page}`);
    },
    [navigatePath]
  );

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRoutePath(window.location.pathname);
      setLegalPage(parsed.legal);
      setIsResetRoute(parsed.isReset || hasRecoveryParamsInUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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
      if (data.session && (hasRecoveryParamsInUrl() || parseRoutePath(window.location.pathname).isReset)) {
        setHasRecoverySession(true);
      }
      setAuthReady(true);
      if (email) loadWorkspace();
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setHasRecoverySession(true);
        setIsResetRoute(true);
        setLegalPage(null);
      }
      const email = session?.user?.email ?? null;
      setSessionEmail(email);
      if (email && event !== 'PASSWORD_RECOVERY') {
        loadWorkspace();
      } else if (!email) {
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

  if (legalPage) {
    return (
      <>
        <LegalPage
          page={legalPage}
          onNavigatePage={openLegalPage}
          onBack={() => navigatePath('/')}
          backLabel={sessionEmail ? 'Back to workspace' : 'Back to sign in'}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (isResetRoute) {
    return (
      <>
        <ResetPasswordScreen
          hasRecoverySession={hasRecoverySession || Boolean(sessionEmail)}
          onDone={() => {
            setHasRecoverySession(false);
            navigatePath('/');
            if (sessionEmail) loadWorkspace();
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (serverSupabaseOk === null || schemaReady === null || !authReady) {
    return (
      <div className="ledger-canvas min-h-screen flex items-center justify-center p-6">
        <CosmicGlowCurves />
        <div className="relative z-10 w-full max-w-sm rounded-[14px] border border-[#2A2F6B] bg-[#11143A] p-6 shadow-2xl">
          <div className="mb-4">
            <OrdoLogo size="md" />
          </div>
          <p className="mb-3 text-xs text-[#B4B8D9]">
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
        />
        <OfflineIndicator />
      </>
    );
  }

  if (!sessionEmail) {
    return (
      <>
        <AuthScreen
          onAuthenticated={loadWorkspace}
          onOpenLegal={openLegalPage}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (loadingWorkspace && !workspace) {
    return (
      <div className="ledger-canvas min-h-screen flex items-center justify-center p-6">
        <CosmicGlowCurves />
        <div className="relative z-10 w-full max-w-md rounded-[14px] border border-[#2A2F6B] bg-[#11143A] p-6 shadow-2xl">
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
          <p className="px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#848AB8]">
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
                sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-2.5 px-3 py-2.5'
              } rounded-[10px] border text-sm font-medium transition-all duration-150 ${
                active
                  ? 'border-[#3B82F6]/50 bg-[#1B2057] text-white shadow-[0_0_20px_rgba(139,61,255,0.22)]'
                  : 'border-transparent text-[#B4B8D9] hover:bg-[#161A47] hover:text-white'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="ordo-gradient-bg absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                />
              )}
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? 'text-[#38D5FF]' : 'text-[#848AB8] group-hover:text-white'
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
    <div className="ledger-canvas min-h-screen flex text-white">
      <CosmicGlowCurves />

      {/* Desktop collapsible sidebar (#11143A, #2A2F6B border) */}
      <aside
        className={`relative z-20 hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-[#2A2F6B] bg-[#11143A]/95 backdrop-blur-md transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[254px]'
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-[#2A2F6B]/80 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center focus:outline-none"
            aria-label="Go to ORDO dashboard"
          >
            <OrdoLogo compact={sidebarCollapsed} size="md" />
          </button>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              className="rounded-lg p-1.5 text-[#B4B8D9] hover:bg-[#1B2057] hover:text-white"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav aria-label="Workspace modules" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {renderSidebarNavGroup('main', 'Workspace')}
          {renderSidebarNavGroup('manage', 'Management')}
        </nav>

        <div className="border-t border-[#2A2F6B]/80 p-3 space-y-3">
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={toggleSidebar}
              className="flex w-full items-center justify-center rounded-[10px] border border-[#2A2F6B] bg-[#0B0E2B] p-2 text-[#B4B8D9] hover:text-white"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          ) : (
            <>
              <div className="rounded-[12px] border border-[#2A2F6B] bg-[#0B0E2B]/85 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-white">
                    {workspace.plan?.name} plan
                  </span>
                  <button
                    type="button"
                    onClick={() => handleNavigate('billing')}
                    className="text-[11px] font-semibold text-[#38D5FF] hover:underline shrink-0"
                  >
                    Manage
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#B4B8D9]">
                    <span>Team seats</span>
                    <span className="font-mono tabular-nums">
                      {workspace.usage.usersCount}/{formatLimit(usersLimit)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#191D52]">
                    <div
                      className="ordo-gradient-bg h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${usersPct}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#B4B8D9]">
                    <span>Contacts</span>
                    <span className="font-mono tabular-nums">
                      {workspace.usage.contactsCount}/{formatLimit(contactsLimit)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#191D52]">
                    <div
                      className="h-full rounded-full bg-[#38D5FF] transition-[width] duration-300"
                      style={{ width: `${contactsPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleNavigate('settings')}
                className="flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left hover:bg-[#1B2057] transition-colors"
              >
                {workspace.business?.logo_url ? (
                  <img
                    src={workspace.business.logo_url}
                    alt={`${workspace.business.name} logo`}
                    className="h-8 w-8 shrink-0 rounded-[8px] border border-[#2A2F6B] bg-[#0B0E2B] object-contain p-0.5"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="ordo-gradient-bg flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] font-mono text-[11px] font-bold text-white">
                    {getInitials(workspace.user?.full_name || workspace.business?.name || 'O')}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">
                    {workspace.user?.full_name}
                  </p>
                  <p className="truncate text-[11px] text-[#B4B8D9]">
                    {workspace.role?.name}
                  </p>
                </div>
              </button>
            </>
          )}
        </div>
      </aside>

      {/* Main workspace column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 h-16 border-b border-[#2A2F6B]/70 bg-[#05061A]/78 backdrop-blur-md">
          <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                className="lg:hidden shrink-0"
                aria-label="ORDO home"
              >
                <OrdoLogo size="sm" />
              </button>
              <div className="hidden lg:flex items-center gap-2 min-w-0">
                <span className="font-display text-sm font-bold text-white whitespace-nowrap">
                  {TAB_LABELS[activeTab]}
                </span>
                <span className="text-[#2A2F6B]">/</span>
                <span className="truncate text-xs text-[#B4B8D9]">
                  {workspace.business?.name}
                </span>
              </div>
              <span className="lg:hidden truncate text-xs text-[#B4B8D9] border-l border-[#2A2F6B] pl-2.5">
                {TAB_LABELS[activeTab]}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setRemindersOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#2A2F6B] bg-[#11143A] px-3 text-xs font-medium text-[#B4B8D9] hover:border-[#38D5FF] hover:text-white transition-colors"
                aria-label="Open due reminders"
                title="Due reminders"
              >
                <Bell className="h-3.5 w-3.5" />
                {reminders.length > 0 && (
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-rose-400">
                    {reminders.length}
                  </span>
                )}
              </button>

              <div className="hidden sm:block">
                <PWAInstallButton />
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-full border border-[#2A2F6B] bg-[#11143A] px-3.5 text-xs font-medium text-[#B4B8D9] hover:border-[#3B82F6] hover:text-white whitespace-nowrap transition-colors"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Sign out</span>
              </button>
            </div>
          </div>
        </header>

        <div className="flex-1 px-3.5 pt-5 pb-24 sm:px-6 sm:pt-7 lg:px-8 lg:pb-10">
          <div className="mx-auto max-w-[1320px] min-w-0">
            <main
              className={
                activeTab === 'dashboard'
                  ? 'min-w-0 min-h-[65vh]'
                  : 'min-w-0 overflow-x-hidden rounded-[14px] border border-[#2A2F6B] bg-[#11143A]/95 p-4 sm:p-7 lg:p-8 min-h-[65vh] shadow-[0_18px_50px_rgba(0,0,0,0.35)]'
              }
            >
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
                  onWorkspaceChanged={loadWorkspace}
                  onSignOut={handleSignOut}
                  onToast={pushToast}
                />
              )}
            </main>

            <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-[#B4B8D9]">
              <div className="flex flex-wrap items-center gap-4">
                <span>ORDO by LUMORA — One Workspace. Complete Control.</span>
                <nav aria-label="Legal and support" className="flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => openLegalPage('privacy')} className="hover:text-white hover:underline">
                    Privacy
                  </button>
                  <button type="button" onClick={() => openLegalPage('terms')} className="hover:text-white hover:underline">
                    Terms
                  </button>
                  <button type="button" onClick={() => openLegalPage('refund')} className="hover:text-white hover:underline">
                    Refund
                  </button>
                  <button type="button" onClick={() => openLegalPage('contact')} className="hover:text-white hover:underline">
                    Contact
                  </button>
                </nav>
              </div>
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
        className="fixed bottom-0 inset-x-0 z-40 border-t border-[#2A2F6B] bg-[#11143A]/95 backdrop-blur-md lg:hidden"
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
                className={`relative flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
                  active ? 'text-[#38D5FF]' : 'text-[#B4B8D9]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="ordo-gradient-bg absolute top-0 inset-x-3 h-[2.5px] rounded-b-full"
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
            className={`relative flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
              isMoreTabActive || mobileMoreOpen ? 'text-[#38D5FF]' : 'text-[#B4B8D9]'
            }`}
          >
            {isMoreTabActive && (
              <span
                aria-hidden="true"
                className="ordo-gradient-bg absolute top-0 inset-x-3 h-[2.5px] rounded-b-full"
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
          className="fixed inset-0 z-50 flex items-end bg-[#02030D]/75 backdrop-blur-sm lg:hidden"
          role="dialog"
          aria-modal="true"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-[18px] border-t border-[#2A2F6B] bg-[#11143A] px-4 pt-4 pb-8 shadow-2xl"
            style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#2A2F6B] pb-3">
              <div>
                <p className="text-sm font-bold text-white">
                  More workspace pages
                </p>
                <p className="text-xs text-[#B4B8D9]">
                  {workspace.business?.name} · {workspace.plan?.name} plan
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="rounded-lg p-1.5 text-[#B4B8D9] hover:bg-[#1B2057]"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {MOBILE_MORE_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex items-center gap-2.5 rounded-[12px] border px-3.5 py-3 text-sm font-medium ${
                      active
                        ? 'ordo-gradient-bg border-transparent text-white'
                        : 'border-[#2A2F6B] bg-[#0B0E2B] text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-col gap-2 border-t border-[#2A2F6B] pt-4">
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setRemindersOpen(true);
                }}
                className="flex items-center justify-between rounded-[12px] border border-[#2A2F6B] bg-[#0B0E2B] px-3.5 py-2.5 text-sm text-white"
              >
                <span className="inline-flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#38D5FF]" />
                  <span>Task reminders</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-[#B4B8D9]">
                  {reminders.length}
                </span>
              </button>

              <PWAInstallButton
                className="w-full py-2.5 text-sm"
                label="Install ORDO app"
                onAfterOpen={() => setMobileMoreOpen(false)}
              />

              <div className="flex flex-wrap items-center justify-center gap-4 py-2 text-xs text-[#B4B8D9]">
                <button type="button" onClick={() => openLegalPage('privacy')} className="hover:text-white hover:underline">
                  Privacy
                </button>
                <button type="button" onClick={() => openLegalPage('terms')} className="hover:text-white hover:underline">
                  Terms
                </button>
                <button type="button" onClick={() => openLegalPage('refund')} className="hover:text-white hover:underline">
                  Refund
                </button>
                <button type="button" onClick={() => openLegalPage('contact')} className="hover:text-white hover:underline">
                  Contact
                </button>
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                className="flex items-center justify-center gap-2 rounded-full border border-rose-500/40 bg-rose-500/12 px-3.5 py-2.5 text-sm font-semibold text-rose-300"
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
          <p className="text-sm text-[var(--ink-muted)]">
            You are all caught up. There are no urgent reminders right now.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {reminders.map((t) => (
              <div key={t.id} className="py-3">
                <p className="text-sm font-medium text-[var(--ink)]">{t.title}</p>
                <div className="mt-1 flex items-center justify-between text-xs text-[var(--ink-muted)]">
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
