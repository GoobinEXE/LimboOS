import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOverlay } from '../../lib/overlayStack';
import { useAdminPanelActive } from './AdminTabPanel';
import type { NpcContact, NpcDialogue, NpcSmsTurn } from '../../types/npcSms';
import { useNpcSmsCatalog } from '../../hooks/useNpcSmsCatalog';
import { npcSmsCatalogService } from '../../services/NpcSmsCatalogService';
import { useToast } from './ToastProvider';
import { useModal } from './ConfirmModal';
import { npcFieldClass, npcLabelClass } from './NpcContactEditorModal';
import { ensureNpcCatalogImported, useNpcContactEditor } from '../hooks/useNpcContactEditor';
import { useAdminCampaigns } from '../hooks/useAdminCampaigns';
import {
  bindingLabels,
  matchesBindingScope,
  type CampaignScope,
} from '../lib/campaignResources';
import type { CampaignScopeRequest, NpcViewId } from '../lib/adminNavigation';
import { useListControls } from '../hooks/useListControls';
import SortSelect from './SortSelect';
import MIcon from './MIcon';
import { previewFromImage } from './assets/previews';
import { useAssetLightbox } from './assets/AssetLightbox';

type TabId = 'contacts' | 'dialogues';

const fieldClass = npcFieldClass;
const labelClass = npcLabelClass;

function emptyDialogue(npcId = ''): NpcDialogue {
  return {
    id: '',
    npcId,
    title: '',
    messages: [{ speaker: 'npc', text: '' }],
    enabled: true,
    source: 'custom',
  };
}

interface NpcSmsPanelProps {
  embedded?: boolean;
  /** Filtro de missão (vem do `?mission=` de Conteúdo). */
  campaignScope?: CampaignScope;
  /** Aba interna controlada pela rota (`/content/npcs` ou `/content/npcs/dialogos`). */
  npcView?: NpcViewId;
  onNpcViewChange?: (view: NpcViewId) => void;
  scopeRequest?: CampaignScopeRequest | null;
  onScopeConsumed?: () => void;
}

export default function NpcSmsPanel({
  embedded = false,
  campaignScope = 'all',
  npcView,
  onNpcViewChange,
  scopeRequest,
  onScopeConsumed,
}: NpcSmsPanelProps) {
  const { t } = useTranslation('admin');
  const { openAsset, lightbox } = useAssetLightbox();
  const toast = useToast();
  const { showConfirm, showAlert, modal } = useModal();
  const { contacts, dialogues, isRemote, hasRemoteContacts, hasRemoteDialogues, getContact } =
    useNpcSmsCatalog();
  const { campaigns } = useAdminCampaigns();

  const [localTab, setLocalTab] = useState<TabId>('contacts');
  const tab: TabId = npcView ? (npcView === 'dialogos' ? 'dialogues' : 'contacts') : localTab;
  const setTab = (id: TabId) => {
    if (onNpcViewChange) onNpcViewChange(id === 'dialogues' ? 'dialogos' : 'contatos');
    else setLocalTab(id);
  };
  const list = useListControls<NpcContact | NpcDialogue, 'default' | 'title' | 'id'>({
    storageKey: 'npcs',
    defaultSort: 'default',
    sorters: {
      default: null,
      title: (a, b) => ('name' in a ? a.name : a.title).localeCompare('name' in b ? b.name : b.title, 'pt-BR'),
      id: (a, b) => a.id.localeCompare(b.id, 'pt-BR'),
    },
    defaultFilters: { npc: 'all' },
  });
  const search = list.query;
  const setSearch = list.setQuery;
  const npcFilter = list.filters.npc;
  const setNpcFilter = (v: string) => list.setFilter('npc', v);
  const [importing, setImporting] = useState(false);

  const contactEditor = useNpcContactEditor();
  const [dialogueEditor, setDialogueEditor] = useState<NpcDialogue | null>(null);
  const [isEdit, setIsEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const panelActive = useAdminPanelActive();
  useOverlay(panelActive && dialogueEditor !== null, () => !saving && setDialogueEditor(null), { id: 'npc-dialogue' });

  const filteredContacts = useMemo(
    () =>
      list.apply(
        contacts.filter((c) => matchesBindingScope(c.campaignIds, campaignScope)),
        (c, q) =>
          (c as NpcContact).name.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          (c as NpcContact).number.toLowerCase().includes(q),
      ) as NpcContact[],
    [contacts, list.apply, campaignScope],
  );

  /** Diálogo herda a missão do NPC que o envia. */
  const scopedNpcIds = useMemo(
    () =>
      new Set(
        contacts.filter((c) => matchesBindingScope(c.campaignIds, campaignScope)).map((c) => c.id),
      ),
    [contacts, campaignScope],
  );

  const filteredDialogues = useMemo(
    () =>
      list.apply(
        dialogues.filter((d) => {
          if (campaignScope !== 'all' && !scopedNpcIds.has(d.npcId)) return false;
          return npcFilter === 'all' || d.npcId === npcFilter;
        }),
        (d, q) =>
          (d as NpcDialogue).title.toLowerCase().includes(q) ||
          d.id.toLowerCase().includes(q) ||
          (d as NpcDialogue).npcId.toLowerCase().includes(q),
      ) as NpcDialogue[],
    [dialogues, list.apply, npcFilter, campaignScope, scopedNpcIds],
  );

  const requireRemoteContacts = async () => {
    if (hasRemoteContacts) return true;
    await showAlert(t('npcSms.needImportTitle'), t('npcSms.needImportBody'));
    return false;
  };

  const requireRemoteDialogues = async () => {
    if (hasRemoteDialogues) return true;
    await showAlert(t('npcSms.needImportTitle'), t('npcSms.needImportBody'));
    return false;
  };

  const handleImport = async () => {
    const ok = await showConfirm(
      t('npcSms.importTitle'),
      t('npcSms.importBody'),
      t('npcSms.importAction'),
    );
    if (!ok) return;
    setImporting(true);
    try {
      const r = await npcSmsCatalogService.importSuggestions();
      toast.success(
        t('npcSms.importOk', {
          contacts: r.contactsImported,
          dialogues: r.dialoguesImported,
          skipped: r.contactsSkipped + r.dialoguesSkipped,
        }),
      );
    } catch (err) {
      console.error(err);
      toast.error(t('npcSms.importFail'));
    } finally {
      setImporting(false);
    }
  };

  const scopedCampaignId =
    campaignScope !== 'all' && campaignScope !== 'global' ? campaignScope : undefined;

  /** Com uma missão no filtro, o novo NPC já nasce vinculado a ela. */
  const openCreateContact = (campaignId?: string) => {
    contactEditor.openCreate(campaignId ?? scopedCampaignId);
  };

  useEffect(() => {
    if (!scopeRequest) return;
    setNpcFilter('all');
    setSearch('');
    onScopeConsumed?.();
  }, [scopeRequest]);

  const openEditContact = contactEditor.openEdit;
  const openDuplicateContact = contactEditor.openDuplicate;

  const openCreateDialogue = () => {
    const defaultNpc =
      (npcFilter !== 'all' ? npcFilter : undefined) ||
      contacts.find((c) => scopedNpcIds.has(c.id))?.id ||
      contacts[0]?.id ||
      '';
    setIsEdit(false);
    setDialogueEditor(emptyDialogue(defaultNpc));
  };

  const openEditDialogue = (d: NpcDialogue) => {
    setIsEdit(true);
    setDialogueEditor({
      ...d,
      messages: d.messages.map((m) => ({ ...m })),
    });
  };

  const ensureImportedBeforeCreate = (hasRemote: boolean) =>
    ensureNpcCatalogImported(hasRemote, showConfirm, () => toast.error(t('npcSms.importFail')), t);

  const saveDialogue = async () => {
    if (!dialogueEditor) return;
    const id = dialogueEditor.id.trim().toLowerCase().replace(/\s+/g, '_');
    if (!id || !dialogueEditor.title.trim() || !dialogueEditor.npcId) {
      toast.error(t('npcSms.validationDialogue'));
      return;
    }
    const messages = dialogueEditor.messages.filter((m) => m.text.trim());
    if (messages.length === 0) {
      toast.error(t('npcSms.validationTurns'));
      return;
    }
    if (!isEdit && !(await ensureImportedBeforeCreate(hasRemoteDialogues))) return;
    setSaving(true);
    try {
      const payload = {
        ...dialogueEditor,
        id,
        title: dialogueEditor.title.trim(),
        messages,
        source: isEdit ? dialogueEditor.source : ('custom' as const),
      };
      if (isEdit) {
        const { id: _id, source: _s, ...patch } = payload;
        await npcSmsCatalogService.updateDialogue(id, patch);
      } else {
        await npcSmsCatalogService.createDialogue(payload);
      }
      toast.success(t('npcSms.saveOk'));
      setDialogueEditor(null);
    } catch (err) {
      console.error(err);
      toast.error(t('npcSms.saveFail'));
    } finally {
      setSaving(false);
    }
  };

  const toggleContact = async (c: NpcContact) => {
    if (!(await requireRemoteContacts())) return;
    try {
      await npcSmsCatalogService.updateContact(c.id, { enabled: !c.enabled });
      toast.success(c.enabled ? t('npcSms.disabledOk') : t('npcSms.enabledOk'));
    } catch {
      toast.error(t('npcSms.saveFail'));
    }
  };

  const toggleDialogue = async (d: NpcDialogue) => {
    if (!(await requireRemoteDialogues())) return;
    try {
      await npcSmsCatalogService.updateDialogue(d.id, { enabled: !d.enabled });
      toast.success(d.enabled ? t('npcSms.disabledOk') : t('npcSms.enabledOk'));
    } catch {
      toast.error(t('npcSms.saveFail'));
    }
  };

  const deleteContact = async (c: NpcContact) => {
    if (!(await requireRemoteContacts())) return;
    const ok = await showConfirm(
      t('npcSms.deleteContactTitle'),
      t('npcSms.deleteContactBody', { name: c.name }),
      t('npcSms.deleteAction'),
    );
    if (!ok) return;
    try {
      await npcSmsCatalogService.removeContact(c.id);
      toast.success(t('npcSms.deleteOk'));
    } catch {
      toast.error(t('npcSms.deleteFail'));
    }
  };

  const deleteDialogue = async (d: NpcDialogue) => {
    if (!(await requireRemoteDialogues())) return;
    const ok = await showConfirm(
      t('npcSms.deleteDialogueTitle'),
      t('npcSms.deleteDialogueBody', { title: d.title }),
      t('npcSms.deleteAction'),
    );
    if (!ok) return;
    try {
      await npcSmsCatalogService.removeDialogue(d.id);
      toast.success(t('npcSms.deleteOk'));
    } catch {
      toast.error(t('npcSms.deleteFail'));
    }
  };

  const updateTurn = (index: number, patch: Partial<NpcSmsTurn>) => {
    setDialogueEditor((d) => {
      if (!d) return d;
      const messages = d.messages.map((m, i) => (i === index ? { ...m, ...patch } : m));
      return { ...d, messages };
    });
  };

  const addTurn = () => {
    setDialogueEditor((d) => {
      if (!d) return d;
      const last = d.messages[d.messages.length - 1];
      const nextSpeaker = last?.speaker === 'npc' ? 'player' : 'npc';
      return { ...d, messages: [...d.messages, { speaker: nextSpeaker, text: '' }] };
    });
  };

  const removeTurn = (index: number) => {
    setDialogueEditor((d) => {
      if (!d || d.messages.length <= 1) return d;
      return { ...d, messages: d.messages.filter((_, i) => i !== index) };
    });
  };

  const moveTurn = (index: number, dir: -1 | 1) => {
    setDialogueEditor((d) => {
      if (!d) return d;
      const j = index + dir;
      if (j < 0 || j >= d.messages.length) return d;
      const messages = [...d.messages];
      [messages[index], messages[j]] = [messages[j], messages[index]];
      return { ...d, messages };
    });
  };

  return (
    <section className="space-y-8">
      {modal}
      {lightbox}
      {!embedded && (
        <div className="flex items-center gap-4">
          <div className="w-2 h-8 bg-secondary rounded-full animate-led shadow-[0_0_10px_rgba(198,198,198,0.4)]" />
          <h2 className="font-black uppercase tracking-wider text-lg text-bone">{t('npcSms.title')}</h2>
        </div>
      )}

      <div className="bg-surface-container-low rounded-sm flex flex-col lg:h-[580px] shadow-panel overflow-hidden relative">
        <div className="p-4 lg:p-6 border-b border-primary/10 bg-black/40 flex flex-col gap-4 relative z-10">
          <div className="flex justify-between items-center gap-4 flex-wrap">
            <div className="flex gap-2">
              {(['contacts', 'dialogues'] as TabId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`text-[10px] font-black uppercase tracking-wider px-4 py-2 rounded-sm ${
                    tab === id
                      ? 'text-secondary bg-secondary/10'
                      : 'text-ash-500'
                  }`}
                >
                  {id === 'contacts' ? t('npcSms.tabContacts') : t('npcSms.tabDialogues')}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <SortSelect
                value={list.sortKey}
                onChange={list.setSortKey}
                options={[
                  { value: 'default', label: t('list.sort.default') },
                  { value: 'title', label: t('list.sort.title') },
                  { value: 'id', label: t('list.sort.id') },
                ]}
              />
              <span className="text-[10px] font-black text-ash-500 uppercase tracking-wider">
                {tab === 'contacts' ? filteredContacts.length : filteredDialogues.length}{' '}
                {tab === 'contacts' ? t('npcSms.countContacts') : t('npcSms.countDialogues')}
                {!isRemote && (
                  <span className="ml-2 text-amber-500/80">· {t('npcSms.localHint')}</span>
                )}
              </span>
              <button
                type="button"
                disabled={importing}
                onClick={handleImport}
                className="text-[10px] font-black uppercase tracking-wider px-3 py-2 text-secondary hover:bg-secondary/10 rounded-sm disabled:opacity-40"
              >
                {importing ? '…' : t('npcSms.import')}
              </button>
              <button
                type="button"
                onClick={() => (tab === 'contacts' ? openCreateContact() : openCreateDialogue())}
                className="text-[10px] font-black uppercase tracking-wider px-3 py-2 bg-primary text-black rounded-sm"
              >
                {tab === 'contacts' ? t('npcSms.createContact') : t('npcSms.createDialogue')}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <MIcon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-ash-700 text-sm" />
              <input
                type="text"
                placeholder={t('npcSms.filter')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-black/40 text-[11px] font-black uppercase px-12 py-3 text-bone outline-none rounded-sm"
              />
            </div>
            {tab === 'dialogues' && (
              <select
                className={`${fieldClass} max-w-[200px]`}
                value={npcFilter}
                onChange={(e) => setNpcFilter(e.target.value)}
              >
                <option value="all">{t('npcSms.allNpcs')}</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex-1 lg:overflow-y-auto p-3 lg:p-6 bg-black/20 custom-scrollbar relative z-10 space-y-3">
          {tab === 'contacts' &&
            filteredContacts.map((c) => (
              <div
                key={c.id}
                className={`bg-black p-4 rounded-card flex flex-wrap lg:flex-nowrap items-center gap-4 ${
                  c.enabled === false ? 'opacity-50' : ''
                }`}
              >
                <div className="w-12 h-12 rounded-lg overflow-hidden bg-black shrink-0 flex items-center justify-center">
                  {c.avatarUrl ? (
                    <button
                      type="button"
                      onClick={() => openAsset(
                        [previewFromImage({ id: 'npc-avatar', title: c.name, url: c.avatarUrl!, typeLabel: t('npcSms.avatar'), icon: 'person' })],
                        'npc-avatar'
                      )}
                      aria-label={t('assetsE.enlargeNamed', { title: c.name })}
                      className="block w-full h-full cursor-zoom-in"
                    >
                      <img src={c.avatarUrl} alt="" className="w-full h-full object-cover" />
                    </button>
                  ) : (
                    <MIcon name="person" className="text-ash-500" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-black text-bone uppercase tracking-wider">{c.name}</h4>
                    <span className="text-[10px] font-mono text-ash-500">{c.id}</span>
                    {c.source === 'suggestion' && (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-sm text-amber-400/80 bg-accent-10">
                        {t('npcSms.badgeSuggestion')}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-ash-400 font-mono mt-1">{c.number}</p>
                  <p className="flex flex-wrap items-center gap-1 mt-1.5">
                    <MIcon name={c.campaignIds === 'global' ? 'public' : 'map'} className="text-sm text-ash-500" />
                    {c.campaignIds === 'global' ? (
                      <span className="text-[10px] text-ash-400">{t('scope.bindGlobal')}</span>
                    ) : c.campaignIds.length === 0 ? (
                      <span className="text-[10px] text-amber-300/90">{t('scope.noneBound')}</span>
                    ) : (
                      bindingLabels(c.campaignIds, campaigns).map((name) => (
                        <span
                          key={name}
                          className="text-[10px] text-primary/80 px-1.5 rounded-inset bg-accent-10"
                        >
                          {name}
                        </span>
                      ))
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 basis-full lg:basis-auto shrink-0 max-lg:pt-3 max-lg:border-t border-border-subtle">
                  <button
                    type="button"
                    disabled={!hasRemoteContacts}
                    onClick={() => openEditContact(c)}
                    className="text-[10px] font-black uppercase tracking-wider px-3 py-2 text-ash-400 hover:text-bone rounded-sm disabled:opacity-30"
                  >
                    {t('npcSms.edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openDuplicateContact(c)}
                    className="text-[10px] font-black uppercase tracking-wider px-3 py-2 text-ash-400 hover:text-bone rounded-sm"
                  >
                    {t('npcSms.duplicate')}
                  </button>
                  <button
                    type="button"
                    disabled={!hasRemoteContacts}
                    onClick={() => toggleContact(c)}
                    className="text-[10px] font-black uppercase tracking-wider px-3 py-2 text-ash-400 rounded-sm disabled:opacity-30"
                  >
                    {c.enabled === false ? t('npcSms.enable') : t('npcSms.disable')}
                  </button>
                  <button
                    type="button"
                    disabled={!hasRemoteContacts}
                    onClick={() => deleteContact(c)}
                    className="text-[10px] font-black uppercase tracking-wider px-3 py-2 text-red-400/70 rounded-sm disabled:opacity-30 bg-red-500/10"
                  >
                    {t('npcSms.delete')}
                  </button>
                </div>
              </div>
            ))}

          {tab === 'dialogues' &&
            filteredDialogues.map((d) => {
              const contact = getContact(d.npcId);
              return (
                <div
                  key={d.id}
                  className={`bg-black p-4 rounded-card ${
                    d.enabled === false ? 'opacity-50' : ''
                  }`}
                >
                  <div className="flex flex-col lg:flex-row items-start justify-between gap-3 lg:gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <h4 className="text-sm font-black text-bone uppercase tracking-wider">
                          {d.title}
                        </h4>
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-sm text-primary bg-accent-10">
                          {contact?.name || d.npcId}
                        </span>
                        <span className="text-[10px] font-mono text-ash-500">{d.messages.length} SMS</span>
                      </div>
                      <p className="text-[10px] text-ash-500 line-clamp-2 italic">
                        &ldquo;{d.messages[0]?.text || ''}&rdquo;
                      </p>
                      <p className="text-[10px] font-mono text-ash-700 mt-1">{d.id}</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!hasRemoteDialogues}
                        onClick={() => openEditDialogue(d)}
                        className="text-[10px] font-black uppercase tracking-wider px-3 py-2 text-ash-400 hover:text-bone rounded-sm disabled:opacity-30"
                      >
                        {t('npcSms.edit')}
                      </button>
                      <button
                        type="button"
                        disabled={!hasRemoteDialogues}
                        onClick={() => toggleDialogue(d)}
                        className="text-[10px] font-black uppercase tracking-wider px-3 py-2 text-ash-400 rounded-sm disabled:opacity-30"
                      >
                        {d.enabled === false ? t('npcSms.enable') : t('npcSms.disable')}
                      </button>
                      <button
                        type="button"
                        disabled={!hasRemoteDialogues}
                        onClick={() => deleteDialogue(d)}
                        className="text-[10px] font-black uppercase tracking-wider px-3 py-2 text-red-400/70 rounded-sm disabled:opacity-30 bg-red-500/10"
                      >
                        {t('npcSms.delete')}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

          {((tab === 'contacts' && filteredContacts.length === 0) ||
            (tab === 'dialogues' && filteredDialogues.length === 0)) && (
            <div className="p-20 text-center text-ash-500 flex flex-col items-center">
              <MIcon name="sms" className="text-6xl mb-4 text-ash-700" />
              <p className="text-[10px] font-black uppercase tracking-[0.12em]">{t('npcSms.empty')}</p>
              {scopedCampaignId && (
                <div className="mt-5 flex flex-col items-center gap-3">
                  <p className="text-[12px] text-ash-400 max-w-sm leading-relaxed">
                    {tab === 'contacts' ? t('scope.emptyForMission') : t('npcSms.emptyDialoguesForMission')}
                  </p>
                  {tab === 'contacts' && (
                    <button
                      type="button"
                      onClick={() => openCreateContact()}
                      className="lmb-btn lmb-btn-primary"
                    >
                      <MIcon name="person_add" className="text-base" />
                      {t('npcSms.createForMission')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {contactEditor.editor}

      {/* Dialogue editor */}
      {dialogueEditor && (
        <div
          className="fixed inset-0 z-[9000] flex items-center justify-center bg-surface-scrim p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !saving) setDialogueEditor(null);
          }}
        >
          <div className="bg-seam w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-card shadow-panel overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex justify-between items-center bg-black/40 shrink-0">
              <h3 className="text-xs font-black uppercase tracking-[0.1em] text-bone">
                {isEdit ? t('npcSms.editDialogue') : t('npcSms.createDialogue')}
              </h3>
              <button type="button" onClick={() => !saving && setDialogueEditor(null)} className=" text-ash-500"><MIcon name="close" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>ID</label>
                  <input
                    className={fieldClass}
                    disabled={isEdit}
                    value={dialogueEditor.id}
                    placeholder="nil_echo_conv_6"
                    onChange={(e) => setDialogueEditor({ ...dialogueEditor, id: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelClass}>NPC</label>
                  <select
                    className={fieldClass}
                    value={dialogueEditor.npcId}
                    onChange={(e) =>
                      setDialogueEditor({ ...dialogueEditor, npcId: e.target.value })
                    }
                  >
                    <option value="">{t('npcSms.selectNpc')}</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>{t('npcSms.dialogueTitle')}</label>
                  <input
                    className={fieldClass}
                    value={dialogueEditor.title}
                    onChange={(e) =>
                      setDialogueEditor({ ...dialogueEditor, title: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className={labelClass + ' mb-0'}>{t('npcSms.turns')}</label>
                  <button
                    type="button"
                    onClick={addTurn}
                    className="text-[10px] font-black uppercase tracking-wider text-secondary px-2 py-1 rounded-sm"
                  >
                    + {t('npcSms.addTurn')}
                  </button>
                </div>
                {dialogueEditor.messages.map((m, i) => (
                  <div key={i} className="bg-black/40 p-3 rounded-sm space-y-2">
                    <div className="flex items-center gap-2">
                      <select
                        className={`${fieldClass} max-w-[120px]`}
                        value={m.speaker}
                        onChange={(e) =>
                          updateTurn(i, {
                            speaker: e.target.value as NpcSmsTurn['speaker'],
                          })
                        }
                      >
                        <option value="npc">NPC</option>
                        <option value="player">PLAYER</option>
                      </select>
                      <button type="button" onClick={() => moveTurn(i, -1)} className="text-ash-500 hover:text-bone text-sm"><MIcon name="arrow_upward" /></button>
                      <button type="button" onClick={() => moveTurn(i, 1)} className="text-ash-500 hover:text-bone text-sm"><MIcon name="arrow_downward" /></button>
                      <button type="button" onClick={() => removeTurn(i)} className="text-red-500/60 hover:text-red-400 text-sm ml-auto"><MIcon name="delete" /></button>
                    </div>
                    <textarea
                      className={`${fieldClass} min-h-[64px] normal-case`}
                      value={m.text}
                      onChange={(e) => updateTurn(i, { text: e.target.value })}
                    />
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-ash-400">
                <input
                  type="checkbox"
                  checked={dialogueEditor.enabled}
                  onChange={(e) =>
                    setDialogueEditor({ ...dialogueEditor, enabled: e.target.checked })
                  }
                />
                {t('npcSms.active')}
              </label>
            </div>
            <div className="px-6 py-4 border-t border-border flex gap-3 bg-black/40 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => setDialogueEditor(null)}
                className="flex-1 px-4 py-3 text-[10px] font-black uppercase tracking-wider text-ash-500 bg-[#333] rounded-sm"
              >
                {t('npcSms.cancel')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={saveDialogue}
                className="flex-1 px-4 py-3 text-[10px] font-black uppercase tracking-wider bg-primary text-black rounded-sm disabled:opacity-40"
              >
                {saving ? '…' : t('npcSms.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
