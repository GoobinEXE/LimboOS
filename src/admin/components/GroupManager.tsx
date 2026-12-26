import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'motion/react';
import type { Campaign } from '../../data/campaigns';
import type { Group, MasterAccount } from '../../types/player';
import type { IntelTransfer } from '../../types/table';
import type { AdminActiveSession } from '../hooks/useAdminActiveSession';
import { useAdminNavigate } from '../hooks/useAdminRoute';
import { useNow } from '../hooks/useNow';
import { useTablesPresence, type PresenceByCharacter } from '../hooks/useTablePresence';
import { adminPath } from '../lib/adminNavigation';
import { campaignLabel } from '../lib/entityLabels';
import { ADMIN_FADE, listItem, staggerDelay } from '../lib/motion';
import { useAdminPanelActive } from './AdminTabPanel';
import MIcon from './MIcon';
import CreateTableForm from './table/CreateTableForm';
import { presenceSummary, useTableMembers, type CharacterEntry } from './table/tableMembers';

interface GroupManagerProps {
  groups: Group[] | null;
  campaigns: Campaign[];
  accounts: MasterAccount[];
  characters: CharacterEntry[];
  pendingByGroup: ReadonlyMap<string, IntelTransfer[]>;
  activeSession: AdminActiveSession | null;
}

const NO_PRESENCE: PresenceByCharacter = new Map();

/** Esquadrões da pasta: cada cartão abre a página da mesa, onde está toda a gestão. */
export default function GroupManager({ groups, campaigns, accounts, characters, pendingByGroup, activeSession }: GroupManagerProps) {
  const { t } = useTranslation('admin');
  const nav = useAdminNavigate();
  const panelActive = useAdminPanelActive();
  const now = useNow(30_000, panelActive);
  const ids = useMemo(() => (groups ?? []).map((g) => g.id), [groups]);
  const presence = useTablesPresence(ids, panelActive);
  const [creating, setCreating] = useState(false);

  if (creating) {
    return (
      <CreateTableForm
        campaigns={campaigns}
        characters={characters}
        accounts={accounts}
        onCancel={() => setCreating(false)}
        onCreated={(groupId) => {
          setCreating(false);
          nav.go(adminPath.squad(groupId));
        }}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <button type="button" onClick={() => setCreating(true)} className="lmb-btn lmb-btn-primary">
          <MIcon name="group_add" className="text-base" />
          {t('squads.newSquad')}
        </button>
      </div>

      {groups === null ? (
        <p role="status" className="py-16 text-center text-[13px] text-ash-400">{t('loading.data')}</p>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-20 text-center">
          <MIcon name="groups_2" className="text-6xl text-ash-700" />
          <p className="text-[13px] text-ash-400">{t('squads.empty')}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {groups.map((group, index) => (
              <motion.li
                key={group.id}
                layout
                variants={listItem}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={{ ...ADMIN_FADE, delay: staggerDelay(index) }}
              >
                <TableCard
                  group={group}
                  campaigns={campaigns}
                  accounts={accounts}
                  characters={characters}
                  presence={presence.get(group.id) ?? NO_PRESENCE}
                  now={now}
                  pending={pendingByGroup.get(group.id)?.length ?? 0}
                  isSession={activeSession?.groupId === group.id}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

const STATUS_COUNTS = [
  { key: 'alive', status: 'vivo', swatch: 'bg-phosphor-500', text: 'text-phosphor-400' },
  { key: 'missing', status: 'desaparecido', swatch: 'bg-yellow-500', text: 'text-yellow-400' },
  { key: 'dead', status: 'morto', swatch: 'bg-red-500', text: 'text-red-400' },
] as const;

function TableCard({
  group,
  campaigns,
  accounts,
  characters,
  presence,
  now,
  pending,
  isSession,
}: {
  group: Group;
  campaigns: Campaign[];
  accounts: MasterAccount[];
  characters: CharacterEntry[];
  presence: PresenceByCharacter;
  now: number;
  pending: number;
  isSession: boolean;
}) {
  const { t } = useTranslation('admin');
  const { members } = useTableMembers(group, characters, accounts, presence, now);
  const online = members.filter((m) => m.online).length;

  return (
    <Link
      to={adminPath.squad(group.id)}
      className="flex h-full min-w-0 flex-col gap-3 rounded-card bg-surface-container-low p-4 shadow-hairline transition-colors hover:bg-surface-container active:translate-y-px"
    >
      <span className="flex min-w-0 items-start gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-base font-bold text-bone">{group.name}</span>
          <span className={`block truncate text-[12px] ${group.campaignId ? 'text-ash-400' : 'text-amber-300'}`}>
            {group.campaignId ? campaignLabel(group.campaignId, campaigns) : t('table.noMission')}
          </span>
        </span>
        {isSession && (
          <span className="flex shrink-0 items-center gap-1.5 rounded-inset bg-accent-20 px-2 py-1 text-[11px] font-semibold text-primary">
            <MIcon name="sensors" className="text-[13px]" />
            {t('table.session.isActive')}
          </span>
        )}
      </span>

      <span className="line-clamp-2 min-h-[1lh] text-[13px] leading-snug text-ash-300">
        {members.length > 0 ? members.map((m) => m.codinome).join(', ') : t('table.agents.empty')}
      </span>

      <span className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]">
        <span className={`flex items-center gap-1.5 tabular-nums ${online > 0 ? 'text-phosphor-400' : 'text-ash-500'}`}>
          <span className="lmb-led" aria-hidden />
          {presenceSummary(members) || t('table.agents.empty')}
        </span>
        <span className="flex items-center gap-2.5">
          {STATUS_COUNTS.map((s) => (
            <span key={s.key} title={t(`reports.metric.${s.key}`)} className={`flex items-center gap-1 tabular-nums ${s.text}`}>
              <span className={`h-1.5 w-1.5 rounded-[1px] ${s.swatch}`} aria-hidden />
              <span className="sr-only">{t(`reports.metric.${s.key}`)}:</span>
              {members.filter((m) => m.character.agentStatus === s.status).length}
            </span>
          ))}
        </span>
        {pending > 0 && (
          <span className="flex items-center gap-1.5 font-semibold text-primary">
            <MIcon name="swap_horiz" className="text-sm" />
            {t('table.transfers.waiting', { count: pending })}
          </span>
        )}
      </span>
    </Link>
  );
}
