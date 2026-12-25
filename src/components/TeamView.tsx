import React, { useEffect, useState } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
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
import { formatDateTime, formatLimit } from '../lib/format.ts';
import {
  EmptyState,
  LoadingRows,
  Modal,
  PlanGateBanner,
  StatusText,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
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

  const loadTeam = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        members: WorkspaceUser[];
        invites: TeamInvite[];
        roles: Role[];
      }>('/api/team');
      setMembers(data.members);
      setInvites(data.invites);
      setRoles(data.roles);
      if (!inviteRoleId && data.roles.length > 0) {
        const staff = data.roles.find((r) => r.name === 'Staff') || data.roles[0];
        setInviteRoleId(staff.id);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load team.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadAudit = async () => {
    if (!canAudit) return;
    try {
      const data = await apiFetch<{ logs: AuditLog[] }>('/api/audit');
      setLogs(data.logs);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load audit log.', 'error');
    }
  };

  useEffect(() => {
    loadTeam();
  }, []);

  useEffect(() => {
    if (subTab === 'audit') loadAudit();
  }, [subTab]);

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
          : 'Invite created. Copy the token below to share with your teammate.',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create invite.', 'error');
    } finally {
      setInviting(false);
    }
  };

  const handleRevokeInvite = async (id: string) => {
    try {
      await apiFetch(`/api/team/invites/${id}`, { method: 'DELETE' });
      setInvites((prev) => prev.filter((i) => i.id !== id));
      onToast('Invitation revoked.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to revoke invite.', 'error');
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
      onToast(err instanceof Error ? err.message : 'Failed to update member.', 'error');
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
      onToast(err instanceof Error ? err.message : 'Failed to create role.', 'error');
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
      onToast(err instanceof Error ? err.message : 'Failed to update permission.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-5">
        <div>
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">
            {members.filter((m) => m.status === 'active').length} /{' '}
            {formatLimit(workspace.plan?.max_users ?? null)} users on {workspace.plan?.name}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#14213D] dark:text-[#E8EDF5]">
            Team &amp; permissions
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
              <span>Invite team member</span>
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
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="inline-flex rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5] dark:bg-[#0E1524] p-0.5">
        {(
          [
            ['members', 'Members & invites'],
            ['roles', 'Roles & permissions'],
            ['audit', 'Audit log'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              subTab === key
                ? 'bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5] border border-[#DDD9CE] dark:border-[#27344E]'
                : 'text-[#52607A] dark:text-[#9AA7BE]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && subTab === 'members' ? (
        <LoadingRows rows={4} />
      ) : subTab === 'members' ? (
        <div className="space-y-8">
          <div className="overflow-x-auto rounded-md border border-[#DDD9CE] dark:border-[#27344E]">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/60 text-xs font-medium text-[#52607A] dark:text-[#9AA7BE]">
                <tr>
                  <th className="px-4 py-2.5">Member</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#14213D] dark:text-[#E8EDF5]">{m.full_name}</p>
                      <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">{m.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      {canManage && m.id !== workspace.user?.id ? (
                        <select
                          value={m.role_id}
                          onChange={(e) => handleMemberUpdate(m.id, { role_id: e.target.value })}
                          className="rounded border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#0E1524] px-2 py-1 text-xs"
                        >
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-medium text-[#14213D] dark:text-[#E8EDF5]">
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
                            className="text-xs text-[#52607A] underline hover:text-[#14213D] dark:hover:text-[#E8EDF5]"
                          >
                            {m.status === 'active' ? 'Disable' : 'Activate'}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-[#52607A] dark:text-[#9AA7BE]">
                      {formatDateTime(m.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <section>
            <h2 className="text-sm font-semibold text-[#14213D] dark:text-[#E8EDF5] border-b border-[#DDD9CE] dark:border-[#27344E] pb-2">
              Pending invitations
            </h2>
            {invites.length === 0 ? (
              <p className="py-5 text-sm text-[#52607A] dark:text-[#9AA7BE]">
                No pending invitations.
              </p>
            ) : (
              <div className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
                {invites.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                    <div>
                      <p className="font-medium text-[#14213D] dark:text-[#E8EDF5]">{inv.email}</p>
                      <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">
                        {inv.role?.name || 'Member'} · Expires {formatDateTime(inv.expires_at)}
                      </p>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleRevokeInvite(inv.id)}
                        className="inline-flex items-center gap-1 text-xs text-[#B42318] dark:text-[#F07167] hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Revoke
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
              featureName="Custom permissions"
              requiredPlan="Business"
              currentPlan={workspace.plan?.name || 'Free'}
              onUpgrade={() => onNavigate('billing')}
            />
          )}
          <div className="overflow-x-auto rounded-md border border-[#DDD9CE] dark:border-[#27344E]">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/60 text-[#52607A] dark:text-[#9AA7BE]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Permission</th>
                  {roles.map((r) => (
                    <th key={r.id} className="px-4 py-2.5 text-center font-medium">
                      {r.name}
                      {r.is_system ? '' : ' *'}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
                {(Object.keys(PERMISSION_LABELS) as Array<keyof RolePermissions>).map((key) => (
                  <tr key={key}>
                    <td className="px-4 py-2.5 text-[#14213D] dark:text-[#E8EDF5]">
                      {PERMISSION_LABELS[key]}
                    </td>
                    {roles.map((r) => (
                      <td key={r.id} className="px-4 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(r.permissions[key])}
                          disabled={r.is_system || !canManage || !hasCustomPerms}
                          onChange={() => handleToggleRolePerm(r, key)}
                          className="accent-[#2F6652] disabled:opacity-50"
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
          title="Audit log access restricted"
          description="Only roles with audit log permission (Owner and Manager) can review workspace event history."
        />
      ) : logs.length === 0 ? (
        <EmptyState
          title="No audit events yet"
          description="Every creation, edit, invitation, and verified payment webhook is recorded here."
        />
      ) : (
        <div className="overflow-x-auto rounded-md border border-[#DDD9CE] dark:border-[#27344E]">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/60 text-[#52607A] dark:text-[#9AA7BE]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
                <th className="px-4 py-2.5 font-medium">Actor</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
                <th className="px-4 py-2.5 font-medium">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 font-mono text-[#52607A] dark:text-[#9AA7BE] whitespace-nowrap">
                    {formatDateTime(log.created_at)}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-[#14213D] dark:text-[#E8EDF5]">
                    {log.actor_name || 'System'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#14213D] dark:text-[#E8EDF5]">
                    {log.action}
                  </td>
                  <td className="px-4 py-2.5 text-[#52607A] dark:text-[#9AA7BE] capitalize">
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
        title="Invite team member"
        description="Seats are checked on the server against your current plan limit."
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
              placeholder="teammate@company.com"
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
            <div className="rounded-md border border-[#2F6652]/30 bg-[#F1F7F4] dark:bg-[#13261F] p-3">
              <p className="text-xs font-medium text-[#1D4B3A] dark:text-[#86E0BE]">
                Share this invite token so they can join on sign-in:
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="flex-1 truncate font-mono text-xs text-[#14213D] dark:text-[#E8EDF5]">
                  {createdToken}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(createdToken);
                    onToast('Invite token copied.', 'success');
                  }}
                  className={secondaryButtonClass}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </button>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setInviteOpen(false)} className={secondaryButtonClass}>
              Close
            </button>
            <button type="submit" disabled={inviting} className={primaryButtonClass}>
              {inviting ? 'Inviting...' : 'Create invite'}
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
            <input required value={roleName} onChange={(e) => setRoleName(e.target.value)} className={inputClass} placeholder="e.g. Accounts Clerk" />
          </div>
          <div>
            <label className={labelClass}>Description</label>
            <input value={roleDesc} onChange={(e) => setRoleDesc(e.target.value)} className={inputClass} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
            {(Object.keys(PERMISSION_LABELS) as Array<keyof RolePermissions>).map((k) => (
              <label key={k} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rolePerms[k]}
                  onChange={(e) => setRolePerms((p) => ({ ...p, [k]: e.target.checked }))}
                  className="accent-[#2F6652]"
                />
                <span>{PERMISSION_LABELS[k]}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRoleModalOpen(false)} className={secondaryButtonClass}>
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
