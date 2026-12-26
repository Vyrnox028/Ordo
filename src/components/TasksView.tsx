import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CheckSquare, Circle, Mail, Plus, Trash2 } from 'lucide-react';
import {
  PRIORITY_LABELS,
  type Contact,
  type ModuleTab,
  type Task,
  type TaskPriority,
  type TaskStatus,
  type WorkspaceBootstrap,
  type WorkspaceUser,
} from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateTime } from '../lib/format.ts';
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

export function TasksView({
  workspace,
  onNavigate,
  onToast,
}: {
  workspace: WorkspaceBootstrap;
  onNavigate: (tab: ModuleTab) => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const hasFeature = Boolean(workspace.plan?.features.tasks);
  const canWrite = Boolean(workspace.role?.permissions.tasks_write);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<WorkspaceUser[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(hasFeature);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contactId, setContactId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [dueAt, setDueAt] = useState('');
  const [remindInApp, setRemindInApp] = useState(true);
  const [remindEmail, setRemindEmail] = useState(false);

  const load = useCallback(async () => {
    if (!hasFeature) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (priorityFilter !== 'all') qs.set('priority', priorityFilter);
      const data = await apiFetch<{ tasks: Task[] }>(`/api/tasks?${qs.toString()}`);
      setTasks(data.tasks);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load tasks.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [hasFeature, onToast, priorityFilter, statusFilter]);

  useEffect(() => {
    if (!hasFeature) return;
    load();
  }, [hasFeature, load]);

  useEffect(() => {
    if (!hasFeature) return;
    apiFetch<{ members: WorkspaceUser[] }>('/api/team')
      .then((d) => setMembers(d.members))
      .catch(() => {});
    apiFetch<{ contacts: Contact[] }>('/api/contacts')
      .then((d) => setContacts(d.contacts))
      .catch(() => {});
  }, [hasFeature]);

  if (!hasFeature) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Tasks"
          subtitle="Keep deadlines, follow-ups, and team assignments in one place."
        />
        <PlanGateBanner
          featureName="Tasks & reminders"
          requiredPlan="Starter"
          currentPlan={workspace.plan?.name || 'Free'}
          onUpgrade={() => onNavigate('billing')}
        />
      </div>
    );
  }

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setContactId('');
    setAssigneeId(workspace.user?.id || '');
    setPriority('medium');
    setStatus('todo');
    setDueAt('');
    setRemindInApp(true);
    setRemindEmail(false);
    setModalOpen(true);
  };

  const openEdit = (t: Task) => {
    setEditing(t);
    setTitle(t.title);
    setDescription(t.description || '');
    setContactId(t.contact_id || '');
    setAssigneeId(t.assignee_id || '');
    setPriority(t.priority);
    setStatus(t.status);
    setDueAt(t.due_at ? t.due_at.slice(0, 16) : '');
    setRemindInApp(t.remind_in_app);
    setRemindEmail(t.remind_email);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        title,
        description,
        contact_id: contactId,
        assignee_id: assigneeId,
        priority,
        status,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
        remind_in_app: remindInApp,
        remind_email: remindEmail,
      };
      if (editing) {
        await apiFetch(`/api/tasks/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onToast('Task updated.', 'success');
      } else {
        await apiFetch('/api/tasks', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('Task created.', 'success');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save task.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleDone = async (t: Task) => {
    const nextStatus: TaskStatus = t.status === 'done' ? 'todo' : 'done';
    try {
      await apiFetch(`/api/tasks/${t.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, status: nextStatus } : x)));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update task.', 'error');
    }
  };

  const handleSendReminder = async (t: Task) => {
    try {
      const res = await apiFetch<{ status: string }>(`/api/tasks/${t.id}/send-reminder`, {
        method: 'POST',
      });
      if (res.status === 'sent') {
        onToast('Email reminder sent to the assigned teammate.', 'success');
      } else if (res.status === 'skipped_unconfigured') {
        onToast(
          'Reminder saved in Ordo. Email sending can be turned on once your email service is connected.',
          'info'
        );
      } else {
        onToast('Could not send the email reminder right now.', 'error');
      }
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send reminder.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/tasks/${id}`, { method: 'DELETE' });
      setTasks((prev) => prev.filter((x) => x.id !== id));
      onToast('Task deleted.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete task.', 'error');
    }
  };

  const memberMap = new Map(members.map((m) => [m.id, m.full_name]));
  const contactMap = new Map(contacts.map((c) => [c.id, c.name]));

  const emailStatusText = (s: Task['email_reminder_status']) => {
    if (s === 'sent') return 'Email sent';
    if (s === 'skipped_unconfigured') return 'In-app only';
    if (s === 'failed') return 'Email failed';
    if (s === 'pending') return 'Email pending';
    return null;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        meta="Deadlines, priorities, and follow-up reminders"
        title="Tasks"
        subtitle="Assign work to teammates and stay ahead of upcoming due dates."
        actions={
          canWrite ? (
            <button type="button" onClick={openCreate} className={primaryButtonClass}>
              <Plus className="h-4 w-4" />
              <span>Create task</span>
            </button>
          ) : undefined
        }
      />

      <FolderTabs
        tabs={[
          { id: 'all', label: 'All tasks' },
          { id: 'todo', label: 'To do' },
          { id: 'in_progress', label: 'In progress' },
          { id: 'done', label: 'Done' },
        ]}
        value={statusFilter}
        onChange={setStatusFilter}
        rightSlot={
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className={`${inputClass} w-auto py-1.5 text-xs`}
          >
            <option value="all">All priorities</option>
            {(['low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        }
      />

      {loading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorState title="Could not load your tasks" message={error} onRetry={load} />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="h-5 w-5" />}
          title="No tasks here yet"
          description="Create tasks with owners, due dates, and reminders so important follow-ups never slip through the cracks."
          actionLabel={canWrite ? 'Create task' : undefined}
          onAction={canWrite ? openCreate : undefined}
        />
      ) : (
        <div className={tableWrapClass}>
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className={tableHeadClass}>
              <tr>
                <th className="px-4 py-2.5">Task</th>
                <th className="px-4 py-2.5">Assigned to</th>
                <th className="px-4 py-2.5">Priority</th>
                <th className="px-4 py-2.5">Due date</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => {
                const isOverdue =
                  t.status !== 'done' && t.due_at && new Date(t.due_at).getTime() < Date.now();
                const emailLabel = t.remind_email ? emailStatusText(t.email_reminder_status) : null;
                return (
                  <tr key={t.id} className={tableRowClass}>
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => toggleDone(t)}
                          className="mt-0.5 text-[#4F5E78] hover:text-[#2C6550] dark:hover:text-[#56A789] disabled:opacity-50"
                          aria-label="Mark task done or open"
                        >
                          {t.status === 'done' ? (
                            <CheckCircle2 className="h-4 w-4 text-[#1D6A4C] dark:text-[#56B892]" />
                          ) : (
                            <Circle className="h-4 w-4" />
                          )}
                        </button>
                        <div>
                          <p
                            className={`font-medium ${
                              t.status === 'done'
                                ? 'line-through text-[#778399] dark:text-[#6D7C97]'
                                : 'text-[#14213D] dark:text-[#E9EEF6]'
                            }`}
                          >
                            {t.title}
                          </p>
                          <p className="text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                            {[
                              t.contact_id ? contactMap.get(t.contact_id) : null,
                              t.remind_in_app ? 'In-app reminder' : null,
                              emailLabel,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'No linked contact'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                      {t.assignee_id ? memberMap.get(t.assignee_id) || 'Team member' : 'Unassigned'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={t.priority} />
                    </td>
                    <td
                      className={`px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap ${
                        isOverdue
                          ? 'text-[#AD2A1E] dark:text-[#F07167]'
                          : 'text-[#4F5E78] dark:text-[#9AA8C0]'
                      }`}
                    >
                      {t.due_at ? formatDateTime(t.due_at) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={t.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canWrite && (
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleSendReminder(t)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#2C6550] dark:text-[#56A789] hover:underline"
                            title="Send reminder"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            <span>Remind</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(t)}
                            className="text-xs font-medium text-[#4F5E78] dark:text-[#9AA8C0] hover:text-[#14213D] dark:hover:text-[#E9EEF6]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(t.id)}
                            className="text-[#AD2A1E] dark:text-[#F07167] opacity-80 hover:opacity-100"
                            aria-label="Delete task"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit task' : 'Create task'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelClass}>Task title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClass}
              placeholder="e.g. Follow up on revised quote"
            />
          </div>
          <div>
            <label className={labelClass}>Details</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Assigned to</label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className={inputClass}
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Related contact</label>
              <select
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className={inputClass}
              >
                <option value="">None</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className={labelClass}>Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className={inputClass}
              >
                {(['low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className={inputClass}
              >
                <option value="todo">To do</option>
                <option value="in_progress">In progress</option>
                <option value="done">Done</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Due date</label>
              <input
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-6 pt-1 text-xs text-[#14213D] dark:text-[#E9EEF6]">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={remindInApp}
                onChange={(e) => setRemindInApp(e.target.checked)}
                className="accent-[#2C6550]"
              />
              Show reminder inside Ordo
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={remindEmail}
                onChange={(e) => setRemindEmail(e.target.checked)}
                className="accent-[#2C6550]"
              />
              Send email reminder
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className={secondaryButtonClass}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryButtonClass}>
              {saving ? 'Saving...' : editing ? 'Save task' : 'Create task'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
