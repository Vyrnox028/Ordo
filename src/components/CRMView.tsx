import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, Search, Trash2, Users } from 'lucide-react';
import {
  CONTACT_STAGES,
  STAGE_LABELS,
  type Contact,
  type ContactStage,
  type ContactType,
  type Interaction,
  type InteractionChannel,
  type WorkspaceBootstrap,
  type WorkspaceUser,
} from '../shared/types.ts';
import { apiDownload, apiFetch } from '../lib/api.ts';
import { formatDateTime, formatINR, formatLimit } from '../lib/format.ts';
import {
  Drawer,
  EmptyState,
  ErrorState,
  FolderTabs,
  LoadingRows,
  Modal,
  PageHeader,
  StatusText,
  dangerButtonClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  tableHeadClass,
  tableRowClass,
  tableWrapClass,
} from './ui.tsx';

export function CRMView({
  workspace,
  onWorkspaceChanged,
  onToast,
}: {
  workspace: WorkspaceBootstrap;
  onWorkspaceChanged: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [members, setMembers] = useState<WorkspaceUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'pipeline'>('list');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [saving, setSaving] = useState(false);

  const [selected, setSelected] = useState<Contact | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [newChannel, setNewChannel] = useState<InteractionChannel>('note');
  const [newSummary, setNewSummary] = useState('');

  // Form state
  const [formType, setFormType] = useState<ContactType>('lead');
  const [formName, setFormName] = useState('');
  const [formCompany, setFormCompany] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formGstin, setFormGstin] = useState('');
  const [formStage, setFormStage] = useState<ContactStage>('new');
  const [formValue, setFormValue] = useState('0');
  const [formOwnerId, setFormOwnerId] = useState('');
  const [formSource, setFormSource] = useState('');
  const [formNotes, setFormNotes] = useState('');

  const canWrite = Boolean(workspace.role?.permissions.crm_write);
  const canExport = Boolean(workspace.role?.permissions.exports_download);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (stageFilter !== 'all') qs.set('stage', stageFilter);
      if (typeFilter !== 'all') qs.set('type', typeFilter);
      const data = await apiFetch<{ contacts: Contact[] }>(`/api/contacts?${qs.toString()}`);
      setContacts(data.contacts);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load contacts.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast, search, stageFilter, typeFilter]);

  useEffect(() => {
    loadContacts();
  }, [stageFilter, typeFilter]);

  useEffect(() => {
    apiFetch<{ members: WorkspaceUser[] }>('/api/team')
      .then((d) => setMembers(d.members))
      .catch(() => {});
  }, []);

  const openCreate = (presetType: ContactType = 'lead', presetStage: ContactStage = 'new') => {
    setEditing(null);
    setFormType(presetType);
    setFormName('');
    setFormCompany('');
    setFormEmail('');
    setFormPhone('');
    setFormGstin('');
    setFormStage(presetStage);
    setFormValue('0');
    setFormOwnerId(workspace.user?.id || '');
    setFormSource('');
    setFormNotes('');
    setModalOpen(true);
  };

  const openEdit = (c: Contact) => {
    setEditing(c);
    setFormType(c.type);
    setFormName(c.name);
    setFormCompany(c.company || '');
    setFormEmail(c.email || '');
    setFormPhone(c.phone || '');
    setFormGstin(c.gstin || '');
    setFormStage(c.stage);
    setFormValue(String(c.deal_value || 0));
    setFormOwnerId(c.owner_id || '');
    setFormSource(c.source || '');
    setFormNotes(c.notes || '');
    setModalOpen(true);
  };

  const openDetail = async (c: Contact) => {
    setSelected(c);
    setLoadingHistory(true);
    try {
      const data = await apiFetch<{ interactions: Interaction[] }>(
        `/api/contacts/${c.id}/interactions`
      );
      setInteractions(data.interactions);
    } catch {
      setInteractions([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        type: formType,
        name: formName,
        company: formCompany,
        email: formEmail,
        phone: formPhone,
        gstin: formGstin,
        stage: formStage,
        deal_value: Number(formValue) || 0,
        owner_id: formOwnerId,
        source: formSource,
        notes: formNotes,
      };
      if (editing) {
        const res = await apiFetch<{ contact: Contact }>(`/api/contacts/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onToast('Contact updated.', 'success');
        if (selected?.id === editing.id) setSelected(res.contact);
      } else {
        await apiFetch<{ contact: Contact }>('/api/contacts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('Contact added.', 'success');
        onWorkspaceChanged();
      }
      setModalOpen(false);
      await loadContacts();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save contact.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStageChange = async (contact: Contact, stage: ContactStage) => {
    try {
      const res = await apiFetch<{ contact: Contact }>(`/api/contacts/${contact.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage }),
      });
      setContacts((prev) => prev.map((c) => (c.id === contact.id ? res.contact : c)));
      if (selected?.id === contact.id) {
        setSelected(res.contact);
        const h = await apiFetch<{ interactions: Interaction[] }>(
          `/api/contacts/${contact.id}/interactions`
        );
        setInteractions(h.interactions);
      }
      onToast(`Moved to ${STAGE_LABELS[stage]}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update stage.', 'error');
    }
  };

  const handleDelete = async (c: Contact) => {
    try {
      await apiFetch(`/api/contacts/${c.id}`, { method: 'DELETE' });
      onToast('Contact removed.', 'success');
      if (selected?.id === c.id) setSelected(null);
      await loadContacts();
      onWorkspaceChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove contact.', 'error');
    }
  };

  const handleAddInteraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !newSummary.trim()) return;
    try {
      const res = await apiFetch<{ interaction: Interaction }>(
        `/api/contacts/${selected.id}/interactions`,
        {
          method: 'POST',
          body: JSON.stringify({ channel: newChannel, summary: newSummary.trim() }),
        }
      );
      setInteractions((prev) => [res.interaction, ...prev]);
      setNewSummary('');
      onToast('Follow-up note saved.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save note.', 'error');
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx') => {
    try {
      await apiDownload(`/api/exports/contacts?format=${format}`, `ordo-contacts.${format}`);
      onToast(`Downloaded contacts as ${format.toUpperCase()}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Download failed.', 'error');
    }
  };

  const memberMap = new Map(members.map((m) => [m.id, m.full_name]));

  return (
    <div className="space-y-6">
      <PageHeader
        meta={
          <>
            <span className="tabular-nums">
              {workspace.usage.contactsCount} / {formatLimit(workspace.plan?.max_contacts ?? null)}
            </span>{' '}
            contacts used on the {workspace.plan?.name} plan
          </>
        }
        title="Customers & leads"
        subtitle="Keep contact details, deal sizes, follow-up notes, and stages in one ledger."
        actions={
          <>
            {canExport && (
              <>
                <button
                  type="button"
                  onClick={() => handleExport('csv')}
                  className={secondaryButtonClass}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('xlsx')}
                  className={secondaryButtonClass}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Excel</span>
                </button>
              </>
            )}
            {canWrite && (
              <button
                type="button"
                onClick={() => openCreate('lead')}
                className={primaryButtonClass}
              >
                <Plus className="h-4 w-4" />
                <span>Add contact</span>
              </button>
            )}
          </>
        }
      />

      <FolderTabs
        tabs={[
          { id: 'list', label: 'Contact list', count: contacts.length },
          { id: 'pipeline', label: 'Sales board', count: contacts.length },
        ]}
        value={viewMode}
        onChange={setViewMode}
        rightSlot={
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadContacts();
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="relative w-full sm:w-52">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#778399] dark:text-[#6D7C97]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search contacts..."
                className={`${inputClass} py-1.5 pl-8 text-xs`}
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className={`${inputClass} w-auto py-1.5 text-xs`}
            >
              <option value="all">All types</option>
              <option value="lead">Leads</option>
              <option value="customer">Customers</option>
            </select>
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className={`${inputClass} w-auto py-1.5 text-xs`}
            >
              <option value="all">All stages</option>
              {CONTACT_STAGES.map((st) => (
                <option key={st} value={st}>
                  {STAGE_LABELS[st]}
                </option>
              ))}
            </select>
            <button type="submit" className={`${secondaryButtonClass} py-1.5 text-xs`}>
              Search
            </button>
          </form>
        }
      />

      {loading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorState
          title="Could not load your contacts"
          message={error}
          onRetry={loadContacts}
        />
      ) : contacts.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No leads or customers yet"
          description="Add your first real lead or customer to track deal values, follow-up notes, and progress toward closing."
          actionLabel={canWrite ? 'Add lead' : undefined}
          onAction={canWrite ? () => openCreate('lead') : undefined}
          secondaryLabel={canWrite ? 'Add customer' : undefined}
          onSecondary={canWrite ? () => openCreate('customer', 'won') : undefined}
        />
      ) : viewMode === 'list' ? (
        <div className={tableWrapClass}>
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className={tableHeadClass}>
              <tr>
                <th className="px-4 py-2.5">Contact</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Stage</th>
                <th className="px-4 py-2.5 text-right">Deal value</th>
                <th className="px-4 py-2.5">Owner</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {contacts.map((c) => (
                <tr key={c.id} className={tableRowClass}>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => openDetail(c)}
                      className="text-left group"
                    >
                      <p className="font-medium text-[#14213D] dark:text-[#E9EEF6] group-hover:text-[#2C6550] dark:group-hover:text-[#56A789]">
                        {c.name}
                      </p>
                      <p className="text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                        {[c.company, c.email, c.phone].filter(Boolean).join(' · ') ||
                          'No contact details'}
                      </p>
                    </button>
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-[#4F5E78] dark:text-[#9AA8C0]">
                    {c.type}
                  </td>
                  <td className="px-4 py-3">
                    {canWrite ? (
                      <select
                        value={c.stage}
                        onChange={(e) => handleStageChange(c, e.target.value as ContactStage)}
                        className="rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#0D1422] px-2 py-1 text-xs text-[#14213D] dark:text-[#E9EEF6] focus:border-[#2C6550] focus:outline-none"
                      >
                        {CONTACT_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {STAGE_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <StatusText status={c.stage} />
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#14213D] dark:text-[#E9EEF6]">
                    {formatINR(Number(c.deal_value || 0), false)}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                    {c.owner_id ? memberMap.get(c.owner_id) || 'Team member' : 'Unassigned'}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openDetail(c)}
                      className="text-xs font-medium text-[#2C6550] dark:text-[#56A789] hover:underline mr-3"
                    >
                      Notes
                    </button>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="text-xs font-medium text-[#4F5E78] dark:text-[#9AA8C0] hover:text-[#14213D] dark:hover:text-[#E9EEF6]"
                      >
                        Edit
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-3 overflow-x-auto pb-2 md:grid-cols-3 xl:grid-cols-6">
          {CONTACT_STAGES.map((stage) => {
            const stageItems = contacts.filter((c) => c.stage === stage);
            const stageTotal = stageItems.reduce((sum, c) => sum + Number(c.deal_value || 0), 0);
            return (
              <div
                key={stage}
                className="flex min-w-[200px] flex-col rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#F8F5EE]/75 dark:bg-[#0D1422]/45 p-3"
              >
                <div className="flex items-baseline justify-between border-b border-[#DDD6C7] dark:border-[#26324A] pb-2">
                  <span className="text-xs font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                    {STAGE_LABELS[stage]}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#4F5E78] dark:text-[#9AA8C0]">
                    {stageItems.length}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-[11px] tabular-nums text-[#4F5E78] dark:text-[#9AA8C0]">
                  {formatINR(stageTotal, false)}
                </p>

                <div className="mt-3 flex-1 space-y-2">
                  {stageItems.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => openDetail(c)}
                      className="w-full rounded-md border border-[#DDD6C7] dark:border-[#26324A] bg-[#FFFEFB] dark:bg-[#141D2F] p-2.5 text-left hover:border-[#2C6550] dark:hover:border-[#56A789] transition-colors"
                    >
                      <p className="truncate text-xs font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                        {c.name}
                      </p>
                      {c.company && (
                        <p className="mt-0.5 truncate text-[11px] text-[#4F5E78] dark:text-[#9AA8C0]">
                          {c.company}
                        </p>
                      )}
                      <p className="mt-1.5 font-mono text-[11px] tabular-nums text-[#2C6550] dark:text-[#56A789]">
                        {formatINR(Number(c.deal_value || 0), false)}
                      </p>
                    </button>
                  ))}
                  {stageItems.length === 0 && (
                    <p className="py-4 text-center text-[11px] text-[#778399] dark:text-[#6D7C97]">
                      None yet
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit contact' : 'Add lead or customer'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Type</label>
              <select
                value={formType}
                onChange={(e) => setFormType(e.target.value as ContactType)}
                className={inputClass}
              >
                <option value="lead">Lead</option>
                <option value="customer">Customer</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Stage</label>
              <select
                value={formStage}
                onChange={(e) => setFormStage(e.target.value as ContactStage)}
                className={inputClass}
              >
                {CONTACT_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {STAGE_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Full name *</label>
              <input
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Company</label>
              <input
                value={formCompany}
                onChange={(e) => setFormCompany(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Email</label>
              <input
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Phone</label>
              <input
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Deal value (INR)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={formValue}
                onChange={(e) => setFormValue(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>GST number (optional)</label>
              <input
                value={formGstin}
                onChange={(e) => setFormGstin(e.target.value.toUpperCase())}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Handled by</label>
              <select
                value={formOwnerId}
                onChange={(e) => setFormOwnerId(e.target.value)}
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
              <label className={labelClass}>How they found you</label>
              <input
                value={formSource}
                onChange={(e) => setFormSource(e.target.value)}
                className={inputClass}
                placeholder="Referral, website, call..."
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Notes</label>
            <textarea
              rows={3}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              className={inputClass}
            />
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
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Add contact'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Contact Detail & History Drawer */}
      <Drawer
        open={Boolean(selected)}
        title={selected?.name || ''}
        subtitle={
          selected ? `${selected.company || selected.type} · ${STAGE_LABELS[selected.stage]}` : ''
        }
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 border-b border-[#E9E3D6] dark:border-[#1E293F] pb-4 text-xs">
              <div>
                <span className="text-[#4F5E78] dark:text-[#9AA8C0]">Deal value</span>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#14213D] dark:text-[#E9EEF6]">
                  {formatINR(Number(selected.deal_value || 0))}
                </p>
              </div>
              <div>
                <span className="text-[#4F5E78] dark:text-[#9AA8C0]">GST number</span>
                <p className="mt-0.5 font-mono text-sm text-[#14213D] dark:text-[#E9EEF6]">
                  {selected.gstin || '—'}
                </p>
              </div>
              <div>
                <span className="text-[#4F5E78] dark:text-[#9AA8C0]">Email</span>
                <p className="mt-0.5 truncate text-[#14213D] dark:text-[#E9EEF6]">
                  {selected.email || '—'}
                </p>
              </div>
              <div>
                <span className="text-[#4F5E78] dark:text-[#9AA8C0]">Phone</span>
                <p className="mt-0.5 text-[#14213D] dark:text-[#E9EEF6]">{selected.phone || '—'}</p>
              </div>
            </div>

            {canWrite && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selected.stage}
                  onChange={(e) => handleStageChange(selected, e.target.value as ContactStage)}
                  className={`${inputClass} w-auto`}
                >
                  {CONTACT_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {STAGE_LABELS[st]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => openEdit(selected)}
                  className={secondaryButtonClass}
                >
                  Edit details
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(selected)}
                  className={`${dangerButtonClass} text-xs px-3 py-2`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            )}

            {selected.notes && (
              <div>
                <h4 className="text-xs font-semibold text-[#4F5E78] dark:text-[#9AA8C0]">Notes</h4>
                <p className="mt-1 whitespace-pre-wrap text-sm text-[#14213D] dark:text-[#E9EEF6]">
                  {selected.notes}
                </p>
              </div>
            )}

            {canWrite && (
              <form
                onSubmit={handleAddInteraction}
                className="space-y-3 border-t border-[#E9E3D6] dark:border-[#1E293F] pt-4"
              >
                <h4 className="text-xs font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                  Log a follow-up
                </h4>
                <select
                  value={newChannel}
                  onChange={(e) => setNewChannel(e.target.value as InteractionChannel)}
                  className={`${inputClass} w-auto`}
                >
                  <option value="note">Note</option>
                  <option value="call">Phone call</option>
                  <option value="email">Email</option>
                  <option value="meeting">Meeting</option>
                </select>
                <textarea
                  rows={2}
                  required
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Write a quick summary of what you discussed..."
                  className={inputClass}
                />
                <button type="submit" className={primaryButtonClass}>
                  Save note
                </button>
              </form>
            )}

            <div className="border-t border-[#E9E3D6] dark:border-[#1E293F] pt-4">
              <h4 className="text-xs font-semibold text-[#14213D] dark:text-[#E9EEF6]">
                Follow-up history
              </h4>
              {loadingHistory ? (
                <LoadingRows rows={3} />
              ) : interactions.length === 0 ? (
                <p className="mt-2 text-xs text-[#4F5E78] dark:text-[#9AA8C0]">
                  No calls, emails, or notes saved yet.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[#E9E3D6] dark:divide-[#1E293F]">
                  {interactions.map((item) => (
                    <div key={item.id} className="py-3">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#4F5E78] dark:text-[#9AA8C0]">
                        <span className="font-medium capitalize">
                          {item.channel.replaceAll('_', ' ')} · {item.author_name || 'Ordo'}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatDateTime(item.occurred_at)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-[#14213D] dark:text-[#E9EEF6]">
                        {item.summary}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
