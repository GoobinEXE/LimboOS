import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Timestamp } from 'firebase/firestore';
import type { Campaign } from '../../../data/campaigns';
import { activityLogger } from '../../../services/ActivityLogger';
import { groupService } from '../../../services/GroupService';
import type { MasterAccount } from '../../../types/player';
import { useAdminScope } from '../../context/AdminScopeContext';
import { masterAccountLabel } from '../../lib/entityLabels';
import MIcon from '../MIcon';
import { useToast } from '../ToastProvider';
import { memberKey, type CharacterEntry } from './tableMembers';

/** Nome e agentes; missão, datas e o resto ficam na página da mesa, que abre em seguida. */
export default function CreateTableForm({
  campaigns,
  characters,
  accounts,
  onCancel,
  onCreated,
}: {
  campaigns: Campaign[];
  characters: CharacterEntry[];
  accounts: MasterAccount[];
  onCancel: () => void;
  onCreated: (groupId: string) => void;
}) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const { isOwner } = useAdminScope();
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [campaignId, setCampaignId] = useState('');
  const [saving, setSaving] = useState(false);

  const agents = useMemo(() => {
    const byUid = new Map(accounts.map((a) => [a.uid, a]));
    return characters
      .filter(({ char }) => !char.archived)
      .map(({ uid, char }) => ({
        key: memberKey(uid, char.id),
        uid,
        characterId: char.id,
        name: char.codinome?.trim() || t('entity.agentNoCodename'),
        player: masterAccountLabel(byUid.get(uid), t('entity.accountNoName')),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [characters, accounts, t]);

  const query = search.trim().toLowerCase();
  // Quem já foi marcado continua à vista mesmo fora da busca
  const shown = agents.filter(
    (a) => !query || picked.has(a.key) || a.name.toLowerCase().includes(query) || a.player.toLowerCase().includes(query),
  );
  // As regras só deixam o co-mestre criar mesa ligada a uma missão dele.
  const needsMission = !isOwner;
  const canCreate = name.trim().length > 0 && picked.size > 0 && (!needsMission || Boolean(campaignId)) && !saving;

  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setSaving(true);
    try {
      const slots = agents
        .filter((a) => picked.has(a.key))
        .map(({ uid, characterId }) => ({ uid, characterId, joinedAt: Timestamp.now() }));
      const id = await groupService.createGroup(name.trim(), slots, [], campaignId || undefined, campaignId ? [campaignId] : []);
      activityLogger.logAdmin('mestre', 'group_created', `Grupo criado: ${name.trim()}`, {
        players: slots.length,
        ...(campaignId ? { campaignId } : {}),
      });
      onCreated(id);
    } catch (err) {
      console.error('[CreateTableForm]', err);
      toast.error(t('table.create.fail'));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="max-w-2xl space-y-5 rounded-card bg-surface-container-low p-4 shadow-hairline sm:p-6">
      <div className="space-y-1.5">
        <label htmlFor="new-table-name" className="block text-[12px] font-semibold text-ash-300">{t('table.settings.name')}</label>
        <input
          id="new-table-name"
          value={name}
          maxLength={80}
          autoFocus
          required
          onChange={(e) => setName(e.target.value)}
          className="lmb-field"
        />
      </div>

      {needsMission && (
        <div className="space-y-1.5">
          <label htmlFor="new-table-mission" className="block text-[12px] font-semibold text-ash-300">{t('table.settings.mission')}</label>
          <select id="new-table-mission" value={campaignId} required onChange={(e) => setCampaignId(e.target.value)} className="lmb-field">
            <option value="">{t('table.settings.pickMission')}</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      )}

      <fieldset className="min-w-0 space-y-2">
        <legend className="mb-1.5 text-[12px] font-semibold text-ash-300">{t('squads.members', { n: picked.size })}</legend>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          placeholder={t('table.settings.searchAgent')}
          aria-label={t('table.settings.searchAgent')}
          className="lmb-field"
        />
        {shown.length === 0 ? (
          <p className="py-4 text-[13px] text-ash-400">{t(query ? 'squads.noneFound' : 'squads.noneAvailable')}</p>
        ) : (
          <ul className="custom-scrollbar max-h-72 space-y-1 overflow-y-auto">
            {shown.map((agent) => {
              const on = picked.has(agent.key);
              return (
                <li key={agent.key}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(agent.key)}
                    className={`flex min-h-11 w-full min-w-0 items-center gap-3 rounded-control px-3 py-1.5 text-left transition-colors ${
                      on ? 'bg-accent-10' : 'hover:bg-surface-container'
                    }`}
                  >
                    <MIcon name={on ? 'check_box' : 'check_box_outline_blank'} className={`text-lg ${on ? 'text-primary' : 'text-ash-500'}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[13px] font-semibold ${on ? 'text-primary' : 'text-bone'}`}>{agent.name}</span>
                      <span className="block truncate text-[12px] text-ash-500">{agent.player}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      <div className="flex justify-end gap-2">
        <button type="button" disabled={saving} onClick={onCancel} className="lmb-btn lmb-btn-ghost">{t('common.cancel')}</button>
        <button type="submit" disabled={!canCreate} className="lmb-btn lmb-btn-solid">
          {saving && <MIcon name="progress_activity" className="animate-spin text-sm" />}
          {t('table.create.action')}
        </button>
      </div>
    </form>
  );
}
