import React, { useCallback, useEffect, useState } from 'react';
import { Copy, History, Lock, Plus, Trash2 } from 'lucide-react';
import {
  PERMISSION_LABELS,
  type AuditLog,
  type ModuleTab,
  type Role,
  type RolePermissions,
  type TeamInvite,
  type WorkspaceBootstrap,
  type WorkspaceUser,
} from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatActivityAction, formatDateTime, formatLimit } from '../lib/format.ts';
import {
  EmptyState,
  ErrorState,
  FolderTabs,
  LoadingRows,
  Modal,
  PageHeader,
  PlanGateBanner,
  StatusText,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  tableHeadClass,
  tableRowClass,
  tableWrapClass,
} from './ui.tsx';

const DEFAULT_CUSTOM_PERMS: RolePermissions = {
  crm_read: true,
  crm_write: true,
  tasks_read: true,
  tasks_write: true,
  team_read: true,
  team_manage: false,
  invoices_read: true,
  invoices_write: false,
  analytics_read: false,
  billing_manage: false,
  audit_read: false,
  exports_download: false,
};

export function TeamView({
  workspace,
  onNavigate,
  onWorkspaceChanged,
  onToast,
}: {
  workspace: WorkspaceBootstrap;
  onNavigate: (tab: ModuleTab) => void;
  onWorkspaceChanged: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [subTab, setSubTab] = useState<'members' | 'roles' | 'audit'>('members');
  const [members, setMembers] = useState<WorkspaceUser[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleId, setInviteRoleId] = useState('');
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [rolePerms, setRolePerms] = useState<RolePermissions>(DEFAULT_CUSTOM_PERMS);

  const canManage = Boolean(workspace.role?.permissions.team_manage);
  const canAudit = Boolean(workspace.role?.permissions.audit_read);
  const hasCustomPerms = Boolean(workspace.plan?.features.custom_permissions);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{
        members: WorkspaceUser[];
        invites: TeamInvite[];
        roles: Role[];
      }>('/api/team');
      setMembers(data.members);
      setInvites(data.invites);
      setRoles(data.roles);
      setInviteRoleId((prev) => {
        if (prev || data.roles.length === 0) return prev;
        const staff = data.roles.find((r) => r.name === 'Staff') || data.roles[0];
        return staff.id;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load your team.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  const loadAudit = useCallback(async () => {
    if (!canAudit) return;
    setLoadingLogs(true);
    try {
      const data = await apiFetch<{ logs: AuditLog[] }>('/api/audit');
      setLogs(data.logs);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load activity history.', 'error');
    } finally {
      setLoadingLogs(false);
    }
  }, [canAudit, onToast]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  useEffect(() => {
    if (subTab === 'audit') loadAudit();
  }, [subTab, loadAudit]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    try {
      const res = await apiFetch<{ inviteToken: string; emailStatus: string }>(
        '/api/team/invites',
        {
          method: 'POST',
          body: JSON.stringify({ email: inviteEmail, role_id: inviteRoleId }),
        }
      );
      setCreatedToken(res.inviteToken);
      setInviteEmail('');
      await loadTeam();
      onWorkspaceChanged();
      onToast(
        res.emailStatus === 'sent'
          ? 'Invitation email sent.'
          : 'Invite ready. Copy the code below and share it with your teammate.',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create invite.', 'error');
    } finally {
      setInviting(false);
    }
  };

  const handleRevokeInvite = async (id: string) => {
    try {
      await apiFetch(`/api/team/invites/${id}`, { method: 'DELETE' });
      setInvites((prev) => prev.filter((i) => i.id !== id));
      onToast('Invitation cancelled.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not cancel invite.', 'error');
    }
  };

  const handleMemberUpdate = async (
    id: string,
    updates: { role_id?: string; status?: 'active' | 'disabled' }
  ) => {
    try {
      await apiFetch(`/api/team/members/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      await loadTeam();
      onToast('Team member updated.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update member.', 'error');
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/roles', {
        method: 'POST',
        body: JSON.stringify({
          name: roleName,
          description: roleDesc,
          permissions: rolePerms,
        }),
      });
      setRoleModalOpen(false);
      setRoleName('');
      setRoleDesc('');
      setRolePerms(DEFAULT_CUSTOM_PERMS);
      await loadTeam();
      onToast('Custom role created.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create role.', 'error');
    }
  };

  const handleToggleRolePerm = async (role: Role, key: keyof RolePermissions) => {
    if (role.is_system) return;
    try {
      const next = { ...role.permissions, [key]: !role.permissions[key] };
      await apiFetch(`/api/roles/${role.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ permissions: next }),
      });
      setRoles((prev) => prev.map((r) => (r.id === role.id ? { ...r, permissions: next } : r)));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update access.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        meta={
          <>
            <span className="tabular-nums">
              {members.filter((m) => m.status === 'active').length} /{' '}
              {formatLimit(workspace.plan?.max_users ?? null)}
            </span>{' '}
            active seats on the {workspace.plan?.name} plan
          </>
        }
        title="Team & access"
        subtitle="Invite teammates, decide who can view or edit records, and review recent changes."
        actions={
          <>
            {subTab === 'members' && canManage && (
              <button
                type="button"
                onClick={() => {
                  setCreatedToken(null);
                  setInviteOpen(true);
                }}
                className={primaryButtonClass}
              >
                <Plus className="h-4 w-4" />
                <span>Invite teammate</span>
              </button>
            )}
            {subTab === 'roles' && canManage && hasCustomPerms && (
              <button
                type="button"
                onClick={() => setRoleModalOpen(true)}
                className={primaryButtonClass}
              >
                <Plus className="h-4 w-4" />
                <span>New custom role</span>
              </button>
            )}
          </>
        }
      />

      <FolderTabs
        tabs={[
          { id: 'members', label: 'Members & invites', count: members.length },
          { id: 'roles', label: 'Roles & access', count: roles.length },
          { id: 'audit', label: 'Activity history' },
        ]}
        value={subTab}
        onChange={setSubTab}
      />

      {loading && subTab === 'members' ? (
        <LoadingRows rows={4} />
      ) : error && subTab === 'members' ? (
        <ErrorState title="Could not load your team" message={error} onRetry={loadTeam} />
      ) : subTab === 'members' ? (
        <div className="space-y-8">
          <div className={tableWrapClass}>
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className={tableHeadClass}>
                <tr>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Joined</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className={tableRowClass}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#14213D] dark:text-[#E9EEF6]">{m.full_name}</p>
                      <p className="text-xs text-[#4F5E78] dark:text-[#9AA8C0]">{m.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      {canManage && m.id !== workspace.user?.id ? (
                        <select
                          value={m.role_id}
                          onChange={(e) => handleMemberUpdate(m.id, { role_id: e.target.value })}
                          className="rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#0D1422] px-2 py-1 text-xs focus:border-[#2C6550] focus:outline-none"
                        >
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-medium text-[#14213D] dark:text-[#E9EEF6]">
                          {m.role?.name || 'Member'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <StatusText status={m.status} />
                        {canManage && m.id !== workspace.user?.id && (
                          <button
                            type="button"
                            onClick={() =>
                              handleMemberUpdate(m.id, {
                                status: m.status === 'active' ? 'disabled' : 'active',
                              })
                            }
                            className="text-xs text-[#4F5E78] dark:text-[#9AA8C0] underline hover:text-[#14213D] dark:hover:text-[#E9EEF6]"
                          >
                            {m.status === 'active' ? 'Disable' : 'Restore'}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#4F5E78] dark:text-[#9AA8C0]">
                      {formatDateTime(m.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <section>
            <h2 className="border-b border-[#DDD6C7] dark:border-[#26324A] pb-2 text-sm font-semibold text-[#14213D] dark:text-[#E9EEF6]">
              Waiting invitations
            </h2>
            {invites.length === 0 ? (
              <p className="py-5 text-sm text-[#4F5E78] dark:text-[#9AA8C0]">
                No pending invitations right now.
              </p>
            ) : (
              <div className="divide-y divide-[#E9E3D6] dark:divide-[#1E293F]">
                {invites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-[#14213D] dark:text-[#E9EEF6]">{inv.email}</p>
                      <p className="text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                        {inv.role?.name || 'Member'} · Expires{' '}
                        <span className="tabular-nums">{formatDateTime(inv.expires_at)}</span>
                      </p>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleRevokeInvite(inv.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#AD2A1E] dark:text-[#F07167] hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : subTab === 'roles' ? (
        <div className="space-y-6">
          {!hasCustomPerms && (
            <PlanGateBanner
              featureName="Custom roles & access"
              requiredPlan="Business"
              currentPlan={workspace.plan?.name || 'Free'}
              onUpgrade={() => onNavigate('billing')}
            />
          )}
          <div className={tableWrapClass}>
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className={tableHeadClass}>
                <tr>
                  <th className="px-4 py-2.5 font-medium">What they can do</th>
                  {roles.map((r) => (
                    <th key={r.id} className="px-4 py-2.5 text-center font-medium">
                      {r.name}
                      {r.is_system ? '' : ' *'}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(Object.keys(PERMISSION_LABELS) as Array<keyof RolePermissions>).map((key) => (
                  <tr key={key} className={tableRowClass}>
                    <td className="px-4 py-2.5 text-[#14213D] dark:text-[#E9EEF6]">
                      {PERMISSION_LABELS[key]}
                    </td>
                    {roles.map((r) => (
                      <td key={r.id} className="px-4 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(r.permissions[key])}
                          disabled={r.is_system || !canManage || !hasCustomPerms}
                          onChange={() => handleToggleRolePerm(r, key)}
                          className="accent-[#2C6550] disabled:opacity-45"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : !canAudit ? (
        <EmptyState
          icon={<Lock className="h-5 w-5" />}
          title="Activity history is limited"
          description="Only owners and managers can view the full history of changes made across the workspace."
        />
      ) : loadingLogs ? (
        <LoadingRows rows={5} />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="No updates recorded yet"
          description="Whenever someone adds a contact, sends an invite, creates an invoice, or receives a payment, it appears here."
        />
      ) : (
        <div className={tableWrapClass}>
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className={tableHeadClass}>
              <tr>
                <th className="px-4 py-2.5 font-medium">When</th>
                <th className="px-4 py-2.5 font-medium">Who</th>
                <th className="px-4 py-2.5 font-medium">What happened</th>
                <th className="px-4 py-2.5 font-medium">Section</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id} className={tableRowClass}>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-[#4F5E78] dark:text-[#9AA8C0] whitespace-nowrap">
                    {formatDateTime(log.created_at)}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-[#14213D] dark:text-[#E9EEF6]">
                    {log.actor_name || 'Ordo'}
                  </td>
                  <td className="px-4 py-2.5 text-[#14213D] dark:text-[#E9EEF6]">
                    {formatActivityAction(log.action)}
                  </td>
                  <td className="px-4 py-2.5 text-[#4F5E78] dark:text-[#9AA8C0] capitalize">
                    {log.entity_type.replaceAll('_', ' ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Invite Modal */}
      <Modal
        open={inviteOpen}
        title="Invite a teammate"
        description="Available seats are checked automatically against your current plan."
        onClose={() => setInviteOpen(false)}
      >
        <form onSubmit={handleInvite} className="space-y-4">
          <div>
            <label className={labelClass}>Email address *</label>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className={inputClass}
              placeholder="teammate@yourbusiness.com"
            />
          </div>
          <div>
            <label className={labelClass}>Role</label>
            <select
              value={inviteRoleId}
              onChange={(e) => setInviteRoleId(e.target.value)}
              className={inputClass}
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          {createdToken && (
            <div className="rounded-md border border-[#2C6550]/35 bg-[#EBF4F0] dark:border-[#56A789]/35 dark:bg-[#142B24] p-3">
              <p className="text-xs font-medium text-[#1C4D3B] dark:text-[#86E0BE]">
                Share this invite code so they can join your workspace:
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="flex-1 truncate font-mono text-xs text-[#14213D] dark:text-[#E9EEF6]">
                  {createdToken}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(createdToken);
                    onToast('Invite code copied.', 'success');
                  }}
                  className={secondaryButtonClass}
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </button>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className={secondaryButtonClass}
            >
              Close
            </button>
            <button type="submit" disabled={inviting} className={primaryButtonClass}>
              {inviting ? 'Creating...' : 'Send invite'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Custom Role Modal */}
      <Modal
        open={roleModalOpen}
        title="Create custom role"
        onClose={() => setRoleModalOpen(false)}
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <div>
            <label className={labelClass}>Role name *</label>
            <input
              required
              value={roleName}
              onChange={(e) => setRoleName(e.target.value)}
              className={inputClass}
              placeholder="e.g. Accounts Assistant"
            />
          </div>
          <div>
            <label className={labelClass}>Short description</label>
            <input
              value={roleDesc}
              onChange={(e) => setRoleDesc(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs text-[#14213D] dark:text-[#E9EEF6]">
            {(Object.keys(PERMISSION_LABELS) as Array<keyof RolePermissions>).map((k) => (
              <label key={k} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rolePerms[k]}
                  onChange={(e) => setRolePerms((p) => ({ ...p, [k]: e.target.checked }))}
                  className="accent-[#2C6550]"
                />
                <span>{PERMISSION_LABELS[k]}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRoleModalOpen(false)}
              className={secondaryButtonClass}
            >
              Cancel
            </button>
            <button type="submit" className={primaryButtonClass}>
              Create role
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
