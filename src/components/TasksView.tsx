import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, Mail, Plus, Trash2 } from 'lucide-react';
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
  LoadingRows,
  Modal,
  PlanGateBanner,
  StatusText,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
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
  const [statusFilter, setStatusFilter] = useState('all');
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

  const load = async () => {
    if (!hasFeature) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (priorityFilter !== 'all') qs.set('priority', priorityFilter);
      const data = await apiFetch<{ tasks: Task[] }>(`/api/tasks?${qs.toString()}`);
      setTasks(data.tasks);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load tasks.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!hasFeature) return;
    load();
  }, [hasFeature, statusFilter, priorityFilter]);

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
      <PlanGateBanner
        featureName="Tasks & reminders"
        requiredPlan="Starter"
        currentPlan={workspace.plan?.name || 'Free'}
        onUpgrade={() => onNavigate('billing')}
      />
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
      onToast(err instanceof Error ? err.message : 'Failed to update task.', 'error');
    }
  };

  const handleSendReminder = async (t: Task) => {
    try {
      const res = await apiFetch<{ status: string }>(`/api/tasks/${t.id}/send-reminder`, {
        method: 'POST',
      });
      if (res.status === 'sent') {
        onToast('Email reminder sent to assignee.', 'success');
      } else if (res.status === 'skipped_unconfigured') {
        onToast('In-app reminder logged. Configure RESEND_API_KEY & EMAIL_FROM to send emails.', 'info');
      } else {
        onToast('Email provider could not deliver reminder.', 'error');
      }
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send reminder.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/tasks/${id}`, { method: 'DELETE' });
      setTasks((prev) => prev.filter((x) => x.id !== id));
      onToast('Task deleted.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to delete task.', 'error');
    }
  };

  const memberMap = new Map(members.map((m) => [m.id, m.full_name]));
  const contactMap = new Map(contacts.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-5">
        <div>
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">
            Assignments, deadlines, priorities, and reminders
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#14213D] dark:text-[#E8EDF5]">
            Tasks
          </h1>
        </div>
        {canWrite && (
          <button type="button" onClick={openCreate} className={primaryButtonClass}>
            <Plus className="h-4 w-4" />
            <span>Create task</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${inputClass} w-auto`}
        >
          <option value="all">All statuses</option>
          <option value="todo">To do</option>
          <option value="in_progress">In progress</option>
          <option value="done">Done</option>
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className={`${inputClass} w-auto`}
        >
          <option value="all">All priorities</option>
          {(['low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABELS[p]}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : tasks.length === 0 ? (
        <EmptyState
          title="No tasks yet"
          description="Create tasks with owners, due dates, priority levels, and in-app or email reminders."
          actionLabel={canWrite ? 'Create task' : undefined}
          onAction={canWrite ? openCreate : undefined}
        />
      ) : (
        <div className="overflow-x-auto rounded-md border border-[#DDD9CE] dark:border-[#27344E]">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/60 text-xs font-medium text-[#52607A] dark:text-[#9AA7BE]">
              <tr>
                <th className="px-4 py-2.5">Task</th>
                <th className="px-4 py-2.5">Assignee</th>
                <th className="px-4 py-2.5">Priority</th>
                <th className="px-4 py-2.5">Due</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
              {tasks.map((t) => {
                const isOverdue =
                  t.status !== 'done' && t.due_at && new Date(t.due_at).getTime() < Date.now();
                return (
                  <tr
                    key={t.id}
                    className="hover:bg-[#FAF9F5] dark:hover:bg-[#1B2740]/40 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => toggleDone(t)}
                          className="mt-0.5 text-[#52607A] hover:text-[#2F6652] dark:hover:text-[#4F9B7F]"
                          aria-label="Toggle task complete"
                        >
                          {t.status === 'done' ? (
                            <CheckCircle2 className="h-4 w-4 text-[#1E6F4E] dark:text-[#4FB286]" />
                          ) : (
                            <Circle className="h-4 w-4" />
                          )}
                        </button>
                        <div>
                          <p
                            className={`font-medium ${
                              t.status === 'done'
                                ? 'line-through text-[#7D899E]'
                                : 'text-[#14213D] dark:text-[#E8EDF5]'
                            }`}
                          >
                            {t.title}
                          </p>
                          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">
                            {[
                              t.contact_id ? contactMap.get(t.contact_id) : null,
                              t.remind_in_app ? 'In-app reminder' : null,
                              t.remind_email ? `Email: ${t.email_reminder_status}` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'No link'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#52607A] dark:text-[#9AA7BE]">
                      {t.assignee_id ? memberMap.get(t.assignee_id) || 'Member' : 'Unassigned'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={t.priority} />
                    </td>
                    <td
                      className={`px-4 py-3 font-mono text-xs whitespace-nowrap ${
                        isOverdue
                          ? 'text-[#B42318] dark:text-[#F07167]'
                          : 'text-[#52607A] dark:text-[#9AA7BE]'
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
                            className="inline-flex items-center gap-1 text-xs text-[#2F6652] dark:text-[#4F9B7F] hover:underline"
                            title="Send reminder"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            Remind
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(t)}
                            className="text-xs text-[#52607A] dark:text-[#9AA7BE] hover:text-[#14213D] dark:hover:text-[#E8EDF5]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(t.id)}
                            className="text-[#B42318] dark:text-[#F07167] opacity-80 hover:opacity-100"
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
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder="e.g. Follow up on revised quotation" />
          </div>
          <div>
            <label className={labelClass}>Description</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Assignee</label>
              <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={inputClass}>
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
              <select value={contactId} onChange={(e) => setContactId(e.target.value)} className={inputClass}>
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
              <select value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)} className={inputClass}>
                {(['low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)} className={inputClass}>
                <option value="todo">To do</option>
                <option value="in_progress">In progress</option>
                <option value="done">Done</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Due date</label>
              <input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div className="flex flex-wrap gap-6 pt-1 text-xs text-[#14213D] dark:text-[#E8EDF5]">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={remindInApp}
                onChange={(e) => setRemindInApp(e.target.checked)}
                className="accent-[#2F6652]"
              />
              In-app reminder
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={remindEmail}
                onChange={(e) => setRemindEmail(e.target.checked)}
                className="accent-[#2F6652]"
              />
              Email reminder on assign
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryButtonClass}>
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
