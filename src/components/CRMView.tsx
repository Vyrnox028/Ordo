import React, { useEffect, useState } from 'react';
import { Download, Plus, Search, Trash2 } from 'lucide-react';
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
  LoadingRows,
  Modal,
  StatusText,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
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

  const loadContacts = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (stageFilter !== 'all') qs.set('stage', stageFilter);
      if (typeFilter !== 'all') qs.set('type', typeFilter);
      const data = await apiFetch<{ contacts: Contact[] }>(`/api/contacts?${qs.toString()}`);
      setContacts(data.contacts);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load contacts.', 'error');
    } finally {
      setLoading(false);
    }
  };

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
      onToast(err instanceof Error ? err.message : 'Failed to update stage.', 'error');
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
      onToast(err instanceof Error ? err.message : 'Failed to delete contact.', 'error');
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
      onToast('Interaction logged.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save interaction.', 'error');
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx') => {
    try {
      await apiDownload(`/api/exports/contacts?format=${format}`, `ordo-contacts.${format}`);
      onToast(`Downloaded contacts as ${format.toUpperCase()}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const memberMap = new Map(members.map((m) => [m.id, m.full_name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-5">
        <div>
          <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">
            {workspace.usage.contactsCount} / {formatLimit(workspace.plan?.max_contacts ?? null)} contacts used on {workspace.plan?.name}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#14213D] dark:text-[#E8EDF5]">
            CRM &amp; pipeline
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button type="button" onClick={() => handleExport('csv')} className={secondaryButtonClass}>
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
              <button type="button" onClick={() => handleExport('xlsx')} className={secondaryButtonClass}>
                <Download className="h-3.5 w-3.5" />
                <span>Excel</span>
              </button>
            </>
          )}
          {canWrite && (
            <button type="button" onClick={() => openCreate('lead')} className={primaryButtonClass}>
              <Plus className="h-4 w-4" />
              <span>Add contact</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters & view switcher */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadContacts();
          }}
          className="flex flex-1 flex-wrap items-center gap-2"
        >
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#7D899E]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, company, email..."
              className={`${inputClass} pl-9`}
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className={`${inputClass} w-auto`}
          >
            <option value="all">All types</option>
            <option value="lead">Leads</option>
            <option value="customer">Customers</option>
          </select>
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className={`${inputClass} w-auto`}
          >
            <option value="all">All stages</option>
            {CONTACT_STAGES.map((st) => (
              <option key={st} value={st}>
                {STAGE_LABELS[st]}
              </option>
            ))}
          </select>
          <button type="submit" className={secondaryButtonClass}>
            Search
          </button>
        </form>

        <div className="inline-flex rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5] dark:bg-[#0E1524] p-0.5 self-start">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`rounded px-3 py-1.5 text-xs font-medium ${
              viewMode === 'list'
                ? 'bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5] border border-[#DDD9CE] dark:border-[#27344E]'
                : 'text-[#52607A] dark:text-[#9AA7BE]'
            }`}
          >
            List
          </button>
          <button
            type="button"
            onClick={() => setViewMode('pipeline')}
            className={`rounded px-3 py-1.5 text-xs font-medium ${
              viewMode === 'pipeline'
                ? 'bg-white dark:bg-[#151F33] text-[#14213D] dark:text-[#E8EDF5] border border-[#DDD9CE] dark:border-[#27344E]'
                : 'text-[#52607A] dark:text-[#9AA7BE]'
            }`}
          >
            Pipeline
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : contacts.length === 0 ? (
        <EmptyState
          title="No leads or customers yet"
          description="Add your first real lead or customer to track pipeline stages, deal values, notes, and interaction history."
          actionLabel={canWrite ? 'Add lead' : undefined}
          onAction={canWrite ? () => openCreate('lead') : undefined}
          secondaryLabel={canWrite ? 'Add customer' : undefined}
          onSecondary={canWrite ? () => openCreate('customer', 'won') : undefined}
        />
      ) : viewMode === 'list' ? (
        <div className="overflow-x-auto rounded-md border border-[#DDD9CE] dark:border-[#27344E]">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-[#DDD9CE] dark:border-[#27344E] bg-[#F3F1EC]/70 dark:bg-[#1B2740]/60 text-xs font-medium text-[#52607A] dark:text-[#9AA7BE]">
              <tr>
                <th className="px-4 py-2.5">Contact</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Stage</th>
                <th className="px-4 py-2.5 text-right">Deal value</th>
                <th className="px-4 py-2.5">Owner</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
              {contacts.map((c) => (
                <tr
                  key={c.id}
                  className="hover:bg-[#FAF9F5] dark:hover:bg-[#1B2740]/40 transition-colors"
                >
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => openDetail(c)}
                      className="text-left group"
                    >
                      <p className="font-medium text-[#14213D] dark:text-[#E8EDF5] group-hover:text-[#2F6652] dark:group-hover:text-[#4F9B7F]">
                        {c.name}
                      </p>
                      <p className="text-xs text-[#52607A] dark:text-[#9AA7BE]">
                        {[c.company, c.email, c.phone].filter(Boolean).join(' · ') || 'No contact info'}
                      </p>
                    </button>
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-[#52607A] dark:text-[#9AA7BE]">
                    {c.type}
                  </td>
                  <td className="px-4 py-3">
                    {canWrite ? (
                      <select
                        value={c.stage}
                        onChange={(e) => handleStageChange(c, e.target.value as ContactStage)}
                        className="rounded border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#0E1524] px-2 py-1 text-xs text-[#14213D] dark:text-[#E8EDF5]"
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
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
                    {formatINR(Number(c.deal_value || 0), false)}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#52607A] dark:text-[#9AA7BE]">
                    {c.owner_id ? memberMap.get(c.owner_id) || 'Team member' : 'Unassigned'}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openDetail(c)}
                      className="text-xs font-medium text-[#2F6652] dark:text-[#4F9B7F] hover:underline mr-3"
                    >
                      History
                    </button>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="text-xs font-medium text-[#52607A] dark:text-[#9AA7BE] hover:text-[#14213D] dark:hover:text-[#E8EDF5]"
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
        <div className="grid gap-4 overflow-x-auto pb-2 md:grid-cols-3 xl:grid-cols-6">
          {CONTACT_STAGES.map((stage) => {
            const stageItems = contacts.filter((c) => c.stage === stage);
            const stageTotal = stageItems.reduce((sum, c) => sum + Number(c.deal_value || 0), 0);
            return (
              <div
                key={stage}
                className="flex min-w-[200px] flex-col rounded-md border border-[#DDD9CE] dark:border-[#27344E] bg-[#FAF9F5]/70 dark:bg-[#0E1524]/40 p-3"
              >
                <div className="flex items-baseline justify-between border-b border-[#DDD9CE] dark:border-[#27344E] pb-2">
                  <span className="text-xs font-semibold text-[#14213D] dark:text-[#E8EDF5]">
                    {STAGE_LABELS[stage]}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#52607A] dark:text-[#9AA7BE]">
                    {stageItems.length}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-[11px] tabular-nums text-[#52607A] dark:text-[#9AA7BE]">
                  {formatINR(stageTotal, false)}
                </p>

                <div className="mt-3 flex-1 space-y-2">
                  {stageItems.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => openDetail(c)}
                      className="w-full rounded border border-[#DDD9CE] dark:border-[#27344E] bg-white dark:bg-[#151F33] p-2.5 text-left hover:border-[#2F6652] dark:hover:border-[#4F9B7F] transition-colors"
                    >
                      <p className="truncate text-xs font-semibold text-[#14213D] dark:text-[#E8EDF5]">
                        {c.name}
                      </p>
                      {c.company && (
                        <p className="mt-0.5 truncate text-[11px] text-[#52607A] dark:text-[#9AA7BE]">
                          {c.company}
                        </p>
                      )}
                      <p className="mt-1.5 font-mono text-[11px] tabular-nums text-[#2F6652] dark:text-[#4F9B7F]">
                        {formatINR(Number(c.deal_value || 0), false)}
                      </p>
                    </button>
                  ))}
                  {stageItems.length === 0 && (
                    <p className="py-4 text-center text-[11px] text-[#7D899E]">No records</p>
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
              <label className={labelClass}>Pipeline stage</label>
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
              <input required value={formName} onChange={(e) => setFormName(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Company</label>
              <input value={formCompany} onChange={(e) => setFormCompany(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Email</label>
              <input type="email" value={formEmail} onChange={(e) => setFormEmail(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Phone</label>
              <input value={formPhone} onChange={(e) => setFormPhone(e.target.value)} className={inputClass} />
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
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>GSTIN (optional)</label>
              <input
                value={formGstin}
                onChange={(e) => setFormGstin(e.target.value.toUpperCase())}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Assigned owner</label>
              <select value={formOwnerId} onChange={(e) => setFormOwnerId(e.target.value)} className={inputClass}>
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Source</label>
              <input value={formSource} onChange={(e) => setFormSource(e.target.value)} className={inputClass} placeholder="Referral, website, call..." />
            </div>
          </div>

          <div>
            <label className={labelClass}>Notes</label>
            <textarea rows={3} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} className={inputClass} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryButtonClass}>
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
        subtitle={selected ? `${selected.company || selected.type} · ${STAGE_LABELS[selected.stage]}` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 border-b border-[#DDD9CE] dark:border-[#27344E] pb-4 text-xs">
              <div>
                <span className="text-[#52607A] dark:text-[#9AA7BE]">Deal value</span>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#14213D] dark:text-[#E8EDF5]">
                  {formatINR(Number(selected.deal_value || 0))}
                </p>
              </div>
              <div>
                <span className="text-[#52607A] dark:text-[#9AA7BE]">GSTIN</span>
                <p className="mt-0.5 font-mono text-sm text-[#14213D] dark:text-[#E8EDF5]">
                  {selected.gstin || '—'}
                </p>
              </div>
              <div>
                <span className="text-[#52607A] dark:text-[#9AA7BE]">Email</span>
                <p className="mt-0.5 truncate text-[#14213D] dark:text-[#E8EDF5]">{selected.email || '—'}</p>
              </div>
              <div>
                <span className="text-[#52607A] dark:text-[#9AA7BE]">Phone</span>
                <p className="mt-0.5 text-[#14213D] dark:text-[#E8EDF5]">{selected.phone || '—'}</p>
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
                <button type="button" onClick={() => openEdit(selected)} className={secondaryButtonClass}>
                  Edit details
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(selected)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#B42318]/30 px-3 py-2 text-xs font-medium text-[#B42318] dark:text-[#F07167] hover:bg-[#FEF3F2] dark:hover:bg-[#2A1615]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            )}

            {selected.notes && (
              <div>
                <h4 className="text-xs font-semibold text-[#52607A] dark:text-[#9AA7BE]">Notes</h4>
                <p className="mt-1 whitespace-pre-wrap text-sm text-[#14213D] dark:text-[#E8EDF5]">
                  {selected.notes}
                </p>
              </div>
            )}

            {canWrite && (
              <form onSubmit={handleAddInteraction} className="space-y-3 border-t border-[#DDD9CE] dark:border-[#27344E] pt-4">
                <h4 className="text-xs font-semibold text-[#14213D] dark:text-[#E8EDF5]">
                  Log interaction
                </h4>
                <div className="flex gap-2">
                  <select
                    value={newChannel}
                    onChange={(e) => setNewChannel(e.target.value as InteractionChannel)}
                    className={`${inputClass} w-auto`}
                  >
                    <option value="note">Note</option>
                    <option value="call">Call</option>
                    <option value="email">Email</option>
                    <option value="meeting">Meeting</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  required
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Summary of call, email, meeting, or note..."
                  className={inputClass}
                />
                <button type="submit" className={primaryButtonClass}>
                  Save entry
                </button>
              </form>
            )}

            <div className="border-t border-[#DDD9CE] dark:border-[#27344E] pt-4">
              <h4 className="text-xs font-semibold text-[#14213D] dark:text-[#E8EDF5]">
                Contact history
              </h4>
              {loadingHistory ? (
                <LoadingRows rows={3} />
              ) : interactions.length === 0 ? (
                <p className="mt-2 text-xs text-[#52607A] dark:text-[#9AA7BE]">
                  No interactions logged yet.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[#DDD9CE] dark:divide-[#27344E]">
                  {interactions.map((item) => (
                    <div key={item.id} className="py-3">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#52607A] dark:text-[#9AA7BE]">
                        <span className="font-medium capitalize">
                          {item.channel.replaceAll('_', ' ')} · {item.author_name || 'System'}
                        </span>
                        <span className="font-mono">{formatDateTime(item.occurred_at)}</span>
                      </div>
                      <p className="mt-1 text-sm text-[#14213D] dark:text-[#E8EDF5]">{item.summary}</p>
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
