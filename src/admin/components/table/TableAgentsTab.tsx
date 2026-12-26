import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatDistance } from 'date-fns';
import { useDateLocale } from '../../../i18n/dateLocale';
import { activityLogger } from '../../../services/ActivityLogger';
import { userService } from '../../../services/UserService';
import { hasSms, resolveDevice, resolveFeatures } from '../../../lib/tableSettings';
import type { CharacterData } from '../../../types/player';
import { useSelection } from '../../hooks/useSelection';
import { adminPath } from '../../lib/adminNavigation';
import MIcon from '../MIcon';
import { useToast } from '../ToastProvider';
import AgentAvatar from './AgentAvatar';
import TableActionBar from './TableActionBar';
import { presenceSummary, type TableMember } from './tableMembers';
import type { TableDeliverKind, TableView } from './tableView';

type AgentStatus = CharacterData['agentStatus'];

const STATUS: { value: AgentStatus; labelKey: string; tone: string }[] = [
  { value: 'vivo', labelKey: 'table.status.alive', tone: 'text-phosphor-400' },
  { value: 'desaparecido', labelKey: 'table.status.missing', tone: 'text-amber-300' },
  { value: 'morto', labelKey: 'table.status.dead', tone: 'text-red-400' },
];

const ACTIONS: { kind: TableDeliverKind; icon: string; labelKey: string }[] = [
  { kind: 'intel', icon: 'inventory_2', labelKey: 'table.action.documents' },
  { kind: 'achievements', icon: 'emoji_events', labelKey: 'table.action.achievement' },
  { kind: 'sms', icon: 'sms', labelKey: 'table.action.sms' },
  { kind: 'video', icon: 'videocam', labelKey: 'table.action.video' },
  { kind: 'push', icon: 'notifications', labelKey: 'table.action.push' },
];

export default function TableAgentsTab({
  table,
  onOpenDocuments,
}: {
  table: TableView;
  onOpenDocuments: (member: TableMember) => void;
}) {
  const { t } = useTranslation('admin');
  const { group, members, unresolved, deliver } = table;
  const selection = useSelection<string>();
  const { prune } = selection;

  useEffect(() => prune(members.map((m) => m.key)), [members, prune]);

  if (members.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <MIcon name="group_off" className="text-5xl text-ash-700" />
        <p className="text-[13px] text-ash-400">{t(unresolved > 0 ? 'table.agents.onlyUnresolved' : 'table.agents.empty')}</p>
        <Link to={adminPath.squad(group.id, 'ajustes')} className="lmb-btn lmb-btn-primary">
          {t('table.agents.addAgents')}
        </Link>
      </div>
    );
  }

  const quick = [
    { id: 'all', label: t('table.select.all'), members },
    { id: 'session', label: t('table.inSession'), members: members.filter((m) => m.state === 'session') },
    { id: 'online', label: t('table.select.online'), members: members.filter((m) => m.online) },
    { id: 'alive', label: t('table.select.alive'), members: members.filter((m) => m.character.agentStatus === 'vivo') },
  ];
  const targets = selection.count > 0 ? members.filter((m) => selection.isSelected(m.key)) : members;
  const scopeLabel = selection.count > 0 ? t('table.action.toSelected', { count: targets.length }) : t('table.action.toTable');
  const smsOff = Boolean(table.campaign)
    && !hasSms(resolveDevice(table.campaign, group), resolveFeatures(table.campaign, group));

  return (
    <div className="space-y-4">
      <p className="text-[13px] tabular-nums text-ash-300">{presenceSummary(members)}</p>
      <div role="group" aria-label={t('table.select.label')} className="flex flex-wrap items-center gap-2">
        {quick.map((q) => {
          const keys = q.members.map((m) => m.key);
          const active = keys.length > 0 && keys.length === selection.count && selection.allSelected(keys);
          return (
            <button
              key={q.id}
              type="button"
              aria-pressed={active}
              disabled={keys.length === 0}
              onClick={() => (active ? selection.clear() : selection.selectAll(keys))}
              className={`lmb-btn ${active ? 'lmb-btn-primary' : ''}`}
            >
              {q.label}
              <span className="font-mono tabular-nums tracking-normal">{keys.length}</span>
            </button>
          );
        })}
        {selection.count > 0 && (
          <button type="button" onClick={selection.clear} className="lmb-btn lmb-btn-ghost">
            {t('bulk.clear')}
          </button>
        )}
      </div>

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {members.map((member) => (
          <AgentCard
            key={member.key}
            member={member}
            now={table.now}
            campaignId={group.campaignId}
            docCount={table.inventory.byMember.get(member.key)?.size}
            docsFailed={table.inventory.failed.has(member.key)}
            selected={selection.isSelected(member.key)}
            onToggle={() => selection.toggle(member.key)}
            onOpenDocuments={() => onOpenDocuments(member)}
          />
        ))}
      </ul>

      {unresolved > 0 && (
        <p className="text-[12px] text-ash-400">
          {t('table.agents.unresolved', { count: unresolved })}{' '}
          <Link to={adminPath.squad(group.id, 'ajustes')} className="text-primary hover:underline">
            {t('table.agents.reviewSlots')}
          </Link>
        </p>
      )}

      <TableActionBar label={scopeLabel}>
        <p className="mb-2 text-[12px] font-semibold text-ash-300" aria-live="polite">{scopeLabel}</p>
        {smsOff && <p className="mb-2 text-[12px] text-amber-300">{t('table.agents.noSms')}</p>}
        <div className="grid grid-cols-[repeat(5,auto)] gap-1.5 sm:flex">
          {ACTIONS.map((action) => (
            <button
              key={action.kind}
              type="button"
              onClick={() => deliver(action.kind, targets)}
              aria-label={`${t(action.labelKey)}, ${scopeLabel}`}
              className="flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-control bg-accent-20 px-0.5 py-1.5 sm:px-1 text-primary shadow-hairline transition-colors hover:bg-accent-40 active:translate-y-px sm:flex-1"
            >
              <MIcon name={action.icon} className="text-base" />
              <span className="max-w-full truncate font-display text-[11px] font-bold leading-none">{t(action.labelKey)}</span>
              <span className="max-w-full truncate text-[10px] leading-none text-ash-300">
                {selection.count > 0 ? t('table.action.short', { count: targets.length }) : t('table.action.shortTable')}
              </span>
            </button>
          ))}
        </div>
      </TableActionBar>
    </div>
  );
}

function AgentCard({
  member,
  now,
  campaignId,
  docCount,
  docsFailed,
  selected,
  onToggle,
  onOpenDocuments,
}: {
  member: TableMember;
  now: number;
  campaignId?: string;
  docCount: number | undefined;
  docsFailed: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpenDocuments: () => void;
}) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const dateLocale = useDateLocale();
  const [busy, setBusy] = useState(false);
  const { uid, characterId, character, codinome } = member;
  const status = STATUS.find((s) => s.value === character.agentStatus) ?? STATUS[0];

  const ago = (ms: number) => formatDistance(Math.min(ms, now), now, { addSuffix: true, locale: dateLocale });
  const seen = member.online
    ? t(member.state === 'session' ? 'table.inSession' : 'table.elsewhere')
    : member.lastSeenMs !== null
      ? t('table.seen', { when: ago(member.lastSeenMs) })
      : member.lastLoginMs !== null
        ? t('table.lastLogin', { when: ago(member.lastLoginMs) })
        : t('table.neverSeen');

  const patchAgent = async (patch: Partial<CharacterData>, category: string, message: string) => {
    setBusy(true);
    try {
      await userService.updateCharacter(uid, characterId, patch);
      activityLogger.logAdmin('mestre', category, message, { uid, charId: characterId, ...(campaignId ? { campaignId } : {}) });
    } catch (err) {
      console.error('[Mesa] agente:', err);
      toast.error(t('table.agents.saveFail', { name: codinome }));
    } finally {
      setBusy(false);
    }
  };

  // Acesso só deste agente: o painel Acesso age na conta inteira, que pode ter agentes em outras mesas.
  const access = [
    {
      id: 'dos',
      icon: 'terminal',
      label: t('table.agents.dos'),
      on: Boolean(character.hasTerminalAccess),
      toggle: (on: boolean) =>
        patchAgent({ hasTerminalAccess: on, forceTerminalOpen: false }, on ? 'grant_terminal' : 'revoke_terminal', `${on ? 'Liberou' : 'Revogou'} acesso DOS: ${codinome}`),
    },
    {
      id: 'mac',
      icon: 'laptop_mac',
      label: t('table.agents.mac'),
      on: Boolean(character.hasMacAccess),
      toggle: (on: boolean) =>
        patchAgent({ hasMacAccess: on, forceMacOpen: false }, on ? 'grant_mac' : 'revoke_mac', `${on ? 'Liberou' : 'Revogou'} acesso Docintosh: ${codinome}`),
    },
  ];

  return (
    <li className={`flex flex-col gap-3 rounded-card p-3 shadow-hairline transition-colors ${selected ? 'bg-accent-10' : 'bg-surface-container-low'}`}>
      <button
        type="button"
        aria-pressed={selected}
        aria-label={t('table.agents.select', { name: codinome })}
        onClick={onToggle}
        className="flex min-w-0 items-center gap-3 rounded-control text-left"
      >
        <AgentAvatar member={member} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-display text-sm font-bold ${selected ? 'text-primary' : 'text-bone'}`}>{codinome}</span>
          <span className="block truncate text-[12px] text-ash-400">{member.playerName}</span>
          <span className={`block truncate text-[12px] ${member.state === 'session' ? 'text-phosphor-400' : member.online ? 'text-ash-200' : 'text-ash-500'}`}>{seen}</span>
        </span>
        <span
          aria-hidden
          className={`flex h-6 w-6 shrink-0 items-center justify-center self-start rounded-control text-base ${
            selected ? 'bg-accent text-black' : 'bg-surface-sunken text-transparent shadow-pressed'
          }`}
        >
          <MIcon name="check" />
        </span>
      </button>

      <div className="grid grid-cols-3 gap-1.5">
        <select
          value={character.agentStatus}
          disabled={busy}
          aria-label={t('table.agents.status', { name: codinome })}
          onChange={(e) => {
            const next = e.target.value as AgentStatus;
            void patchAgent({ agentStatus: next }, 'character_update', `Status de ${codinome}: ${next}`);
          }}
          className={`lmb-field px-2! text-[12px]! ${status.tone}`}
        >
          {STATUS.map((s) => (
            <option key={s.value} value={s.value}>{t(s.labelKey)}</option>
          ))}
        </select>
        {access.map((a) => (
          <button
            key={a.id}
            type="button"
            role="switch"
            aria-checked={a.on}
            aria-label={t('table.agents.access', { device: a.label, name: codinome })}
            disabled={busy}
            onClick={() => void a.toggle(!a.on)}
            className={`flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-control px-2 font-display text-[11px] font-bold transition-colors active:translate-y-px disabled:opacity-50 pointer-coarse:min-h-11 ${
              a.on ? 'bg-accent-20 text-primary shadow-hairline' : 'bg-surface-sunken text-ash-500 shadow-pressed hover:text-bone'
            }`}
          >
            <MIcon name={a.icon} className="text-sm" />
            <span className="truncate">{a.label}</span>
          </button>
        ))}
      </div>

      <div className="flex gap-1.5">
        <button type="button" onClick={onOpenDocuments} className="lmb-btn min-w-0 flex-1 tracking-normal! normal-case! text-[12px]!">
          <MIcon name="inventory_2" className="text-sm" />
          <span className="truncate">
            {docsFailed
              ? t('table.agents.docsFail')
              : docCount === undefined
                ? t('table.agents.docsLoading')
                : t('table.agents.docs', { count: docCount })}
          </span>
        </button>
        <Link to={adminPath.agent(uid, characterId)} className="lmb-btn tracking-normal! normal-case! text-[12px]!">
          <MIcon name="badge" className="text-sm" />
          {t('table.agents.dossier')}
        </Link>
      </div>
    </li>
  );
}
