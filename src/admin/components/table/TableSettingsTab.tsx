import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { copyText } from '../../../lib/clipboard';
import { activityLogger } from '../../../services/ActivityLogger';
import { campaignAdminService } from '../../../services/CampaignAdminService';
import { groupService } from '../../../services/GroupService';
import { inviteService, inviteUrl } from '../../../services/InviteService';
import { tableService } from '../../../services/TableService';
import type { MasterAccount } from '../../../types/player';
import { useAdminScope } from '../../context/AdminScopeContext';
import type { AdminActiveSession } from '../../hooks/useAdminActiveSession';
import { useAdminNavigate } from '../../hooks/useAdminRoute';
import { useAutosaveText, type AutosaveStatus } from '../../hooks/useAutosaveText';
import { adminPath } from '../../lib/adminNavigation';
import { campaignLabel, masterAccountLabel } from '../../lib/entityLabels';
import { useModal } from '../ConfirmModal';
import MIcon from '../MIcon';
import { useToast } from '../ToastProvider';
import { memberKey, type CharacterEntry } from './tableMembers';
import { usePatchTable, type TableView } from './tableView';

interface TableSettingsTabProps {
  table: TableView;
  characters: CharacterEntry[];
  accounts: MasterAccount[];
  activeSession: AdminActiveSession | null;
  onSessionChange: (session: AdminActiveSession | null) => void;
}

const heading = 'font-display text-sm font-bold text-bone';
const label = 'block text-[12px] font-semibold text-ash-300';
const INVITE_USES = 10;
const INVITE_DAYS = 7;

export default function TableSettingsTab(props: TableSettingsTabProps) {
  return (
    <div className="grid grid-cols-1 gap-x-10 gap-y-9 lg:grid-cols-2">
      <div className="min-w-0 space-y-9">
        <Identity table={props.table} />
        <ActiveMission {...props} />
        <GmNotes groupId={props.table.group.id} />
      </div>
      <div className="min-w-0 space-y-9">
        <Seats {...props} />
        <PlayerInvite table={props.table} />
        <DeleteTable {...props} />
      </div>
    </div>
  );
}

function SaveStatus({ status }: { status: AutosaveStatus }) {
  const { t } = useTranslation('admin');
  return (
    <span role="status" className={`text-[12px] ${status === 'error' ? 'text-red-400' : 'text-ash-500'}`}>
      {status === 'idle' ? '' : t(`table.autosave.${status}`)}
    </span>
  );
}

function Identity({ table: { group } }: { table: TableView }) {
  const { t } = useTranslation('admin');
  const name = useAutosaveText({
    id: `table-name:${group.id}`,
    value: group.name,
    delayMs: null,
    isValid: (text) => text.trim().length > 0,
    save: (text) => groupService.updateGroup(group.id, { name: text.trim() }),
  });
  const description = useAutosaveText({
    id: `table-description:${group.id}`,
    value: group.description ?? '',
    delayMs: null,
    save: (text) => groupService.updateGroup(group.id, { description: text.trim() }),
  });

  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={`table-name-${group.id}`} className={label}>{t('table.settings.name')}</label>
          <SaveStatus status={name.status} />
        </div>
        <input
          id={`table-name-${group.id}`}
          value={name.text}
          maxLength={80}
          onChange={(e) => name.onChange(e.target.value)}
          onBlur={() => void name.flush()}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="lmb-field"
        />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={`table-description-${group.id}`} className={label}>{t('table.settings.description')}</label>
          <SaveStatus status={description.status} />
        </div>
        <textarea
          id={`table-description-${group.id}`}
          value={description.text}
          rows={3}
          maxLength={600}
          onChange={(e) => description.onChange(e.target.value)}
          onBlur={() => void description.flush()}
          className="lmb-field h-auto! resize-y py-2!"
        />
      </div>
    </section>
  );
}

/** Só escolhe entre as missões já liberadas; liberar e retirar continua em Missões › Vínculos. */
function ActiveMission({ table: { group, campaigns }, activeSession, onSessionChange }: TableSettingsTabProps) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const allowed = useMemo(
    () => [...new Set([...(group.unlockedCampaigns ?? []), ...(group.campaignId ? [group.campaignId] : [])])],
    [group.unlockedCampaigns, group.campaignId],
  );

  const choose = async (campaignId: string) => {
    setSaving(true);
    try {
      // A missão que sai de ativa continua liberada para a mesa.
      const previous = group.campaignId;
      if (previous && !(group.unlockedCampaigns ?? []).includes(previous)) {
        await groupService.updateGroup(group.id, { unlockedCampaigns: allowed });
      }
      if (campaignId) await campaignAdminService.assignToGroup(group.id, campaignId);
      else await campaignAdminService.unassignFromGroup(group.id);
      const logCampaign = campaignId || previous;
      activityLogger.logAdmin(
        'mestre',
        'group_updated',
        `${group.name}: missão ativa ${campaignId ? campaignLabel(campaignId, campaigns) : 'removida'}`,
        { groupId: group.id, ...(logCampaign ? { campaignId: logCampaign } : {}) },
      );
      if (activeSession?.groupId === group.id) onSessionChange({ groupId: group.id, campaignId });
    } catch (err) {
      console.error('[Mesa] missão ativa:', err);
      toast.error(t('table.saveFail'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-2.5">
      <h3 className={heading}>{t('table.settings.mission')}</h3>
      {allowed.length === 0 ? (
        <p className="text-[13px] text-ash-400">{t('table.settings.noAllowed')}</p>
      ) : (
        <select
          value={group.campaignId ?? ''}
          disabled={saving}
          onChange={(e) => void choose(e.target.value)}
          aria-label={t('table.settings.mission')}
          className="lmb-field"
        >
          <option value="">{t('table.noMission')}</option>
          {allowed.map((id) => (
            <option key={id} value={id}>{campaignLabel(id, campaigns)}</option>
          ))}
        </select>
      )}
      <Link
        to={group.campaignId ? adminPath.mission(group.campaignId, 'vinculos') : adminPath.missions()}
        className="inline-flex min-h-9 items-center gap-1.5 text-[12px] text-primary hover:underline pointer-coarse:min-h-11"
      >
        <MIcon name="add_link" className="text-sm" />
        {t(group.campaignId ? 'table.settings.editLinks' : 'table.settings.openMissions')}
      </Link>
    </section>
  );
}

function GmNotes({ groupId }: { groupId: string }) {
  const { t } = useTranslation('admin');
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => tableService.subscribeGmNotes(groupId, setStored), [groupId]);
  const notes = useAutosaveText({
    id: `table-notes:${groupId}`,
    value: stored ?? '',
    save: (text) => tableService.saveGmNotes(groupId, text),
  });

  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={`table-notes-${groupId}`} className={heading}>{t('table.settings.notes')}</label>
        <SaveStatus status={notes.status} />
      </div>
      <textarea
        id={`table-notes-${groupId}`}
        value={notes.text}
        disabled={stored === null}
        rows={9}
        aria-describedby={`table-notes-hint-${groupId}`}
        onChange={(e) => notes.onChange(e.target.value)}
        onBlur={() => void notes.flush()}
        className="lmb-field h-auto! resize-y py-2.5! leading-relaxed"
      />
      <p id={`table-notes-hint-${groupId}`} className="text-[12px] text-ash-500">{t('table.settings.notesHint')}</p>
    </section>
  );
}

/** Vagas da mesa, inclusive as de agente arquivado ou apagado, que só saem por aqui. */
function Seats({ table: { group }, characters, accounts }: TableSettingsTabProps) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const { showConfirm, modal } = useModal();
  const [search, setSearch] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const accountByUid = useMemo(() => new Map(accounts.map((a) => [a.uid, a])), [accounts]);
  const charByKey = useMemo(() => new Map(characters.map(({ uid, char }) => [memberKey(uid, char.id), char])), [characters]);

  const playerName = (uid: string) => masterAccountLabel(accountByUid.get(uid), t('entity.accountNoName'));
  const slots = group.characterSlots ?? [];
  const seated = new Set(slots.map((s) => s.characterId));
  const query = search.trim().toLowerCase();
  const available = characters
    .filter(({ char }) => !char.archived && !seated.has(char.id))
    .map(({ uid, char }) => ({ uid, id: char.id, name: char.codinome?.trim() || t('entity.agentNoCodename'), player: playerName(uid) }))
    .filter((c) => !query || c.name.toLowerCase().includes(query) || c.player.toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const run = async (key: string, work: () => Promise<void>, log: string) => {
    setBusyKey(key);
    try {
      await work();
      activityLogger.logAdmin('mestre', 'group_updated', `${group.name}: ${log}`, {
        groupId: group.id,
        ...(group.campaignId ? { campaignId: group.campaignId } : {}),
      });
    } catch (err) {
      console.error('[Mesa] vagas:', err);
      toast.error(t('table.saveFail'));
    } finally {
      setBusyKey(null);
    }
  };

  const remove = async (key: string, characterId: string, name: string) => {
    const ok = await showConfirm(t('squads.confirm.removeTitle'), t('squads.confirm.removeBody', { name }), t('squads.confirm.removeAction'));
    if (ok) await run(key, () => groupService.removeCharacterFromGroup(group.id, characterId), `${name} saiu`);
  };

  return (
    <section className="space-y-3">
      {modal}
      <h3 className={heading}>{t('table.settings.agents')}</h3>
      {slots.length === 0 ? (
        <p className="text-[13px] text-ash-400">{t('table.agents.empty')}</p>
      ) : (
        <ul className="space-y-1">
          {slots.map((slot) => {
            const key = memberKey(slot.uid, slot.characterId);
            const char = charByKey.get(key);
            const name = char?.codinome?.trim() || t('entity.agentNoCodename');
            return (
              <li key={key} className="flex min-w-0 items-center gap-3 rounded-control bg-surface-container-low py-1 pl-3 pr-1">
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-[13px] font-semibold ${char && !char.archived ? 'text-bone' : 'text-ash-400'}`}>{name}</p>
                  <p className="truncate text-[12px] text-ash-500">
                    {!char ? t('table.settings.agentGone') : char.archived ? t('table.settings.agentArchived', { name: playerName(slot.uid) }) : playerName(slot.uid)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyKey === key}
                  onClick={() => void remove(key, slot.characterId, name)}
                  aria-label={t('table.settings.removeAgent', { name })}
                  className="lmb-btn lmb-btn-ghost lmb-btn-icon hover:text-red-400!"
                >
                  <MIcon name="close" className="text-base" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="space-y-2 pt-1">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('table.settings.searchAgent')}
          aria-label={t('table.settings.searchAgent')}
          className="lmb-field"
        />
        {available.length === 0 ? (
          <p className="text-[12px] text-ash-500">{t(query ? 'squads.noneFound' : 'squads.noneAvailable')}</p>
        ) : (
          <ul className="custom-scrollbar max-h-64 space-y-1 overflow-y-auto">
            {available.map((c) => {
              const key = memberKey(c.uid, c.id);
              return (
                <li key={key}>
                  <button
                    type="button"
                    disabled={busyKey === key}
                    onClick={() => void run(key, () => groupService.addCharacterToGroup(group.id, c.uid, c.id), `${c.name} entrou`)}
                    aria-label={t('table.settings.addAgent', { name: c.name })}
                    className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-control px-3 py-1.5 text-left transition-colors hover:bg-surface-container disabled:opacity-50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-bone">{c.name}</span>
                      <span className="block truncate text-[12px] text-ash-500">{c.player}</span>
                    </span>
                    <MIcon name="add" className="text-base text-primary" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Convite de jogador que já entra nesta mesa. Só o dono da pasta convida. */
function PlayerInvite({ table: { group } }: { table: TableView }) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const { isOwner } = useAdminScope();
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const campaignId = group.campaignId;
  useEffect(() => setUrl(null), [campaignId]);
  if (!isOwner || !campaignId) return null;

  const copy = async (link: string) => {
    try {
      await copyText(link);
      toast.success(t('team.toast.copied'));
    } catch {
      toast.success(t('team.toast.created'));
    }
  };
  const create = async () => {
    setBusy(true);
    try {
      const invite = await inviteService.create({
        kind: 'player',
        campaignId,
        squadId: group.id,
        maxUses: INVITE_USES,
        expiresInDays: INVITE_DAYS,
      });
      const link = inviteUrl(invite.token);
      setUrl(link);
      await copy(link);
    } catch (err) {
      console.error('[Mesa] convite:', err);
      toast.error(t('team.toast.createFail'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-2.5">
      <h3 className={heading}>{t('table.settings.invite')}</h3>
      <p className="text-[12px] text-ash-400">{t('table.settings.inviteHint', { uses: INVITE_USES, days: INVITE_DAYS })}</p>
      {url ? (
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <input readOnly value={url} aria-label={t('table.settings.invite')} onFocus={(e) => e.currentTarget.select()} className="lmb-field min-w-0 flex-1 font-mono text-[12px]!" />
            <button type="button" onClick={() => void copy(url)} className="lmb-btn shrink-0">
              <MIcon name="content_copy" className="text-sm" />
              {t('team.copy')}
            </button>
          </div>
          <p className="text-[12px] text-ash-500">{t('team.linkOnce')}</p>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => void create()} className="lmb-btn">
          <MIcon name="person_add" className="text-base" />
          {t('table.settings.inviteAction')}
        </button>
      )}
    </section>
  );
}

function DeleteTable({ table: { group }, activeSession, onSessionChange }: TableSettingsTabProps) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const nav = useAdminNavigate();
  const { showConfirm, modal } = useModal();

  const remove = async () => {
    const ok = await showConfirm(
      t('table.settings.deleteTitle', { name: group.name }),
      t('table.settings.deleteBody'),
      t('table.settings.delete'),
    );
    if (!ok) return;
    // Sai antes de apagar, senão a página pisca como "mesa não existe".
    nav.go(adminPath.mesa('esquadroes'), { replace: true });
    try {
      await groupService.deleteGroup(group.id);
      activityLogger.logAdmin('mestre', 'group_deleted', `Grupo excluído: ${group.name}`, {
        groupId: group.id,
        ...(group.campaignId ? { campaignId: group.campaignId } : {}),
      });
      if (activeSession?.groupId === group.id) onSessionChange(null);
    } catch (err) {
      console.error('[Mesa] apagar:', err);
      toast.error(t('table.settings.deleteFail'));
    }
  };

  return (
    <section className="pt-2">
      {modal}
      <button type="button" onClick={() => void remove()} className="lmb-btn lmb-btn-danger">
        <MIcon name="delete" className="text-base" />
        {t('table.settings.delete')}
      </button>
    </section>
  );
}
