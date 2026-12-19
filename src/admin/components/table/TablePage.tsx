import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import RetroSpinner from '../../../components/player/RetroSpinner';
import type { Campaign } from '../../../data/campaigns';
import type { Group, MasterAccount } from '../../../types/player';
import type { IntelTransfer } from '../../../types/table';
import { useAdminScope } from '../../context/AdminScopeContext';
import type { AdminActiveSession } from '../../hooks/useAdminActiveSession';
import { useAdminNavigate } from '../../hooks/useAdminRoute';
import { useDeliveryUndo } from '../../hooks/useDeliveryUndo';
import { useNow } from '../../hooks/useNow';
import { useTableInventory } from '../../hooks/useTableInventory';
import { useTablePresence } from '../../hooks/useTablePresence';
import { adminPath, type TableTabId } from '../../lib/adminNavigation';
import AdminSectionPanels from '../AdminSectionPanels';
import { useAdminPanelActive } from '../AdminTabPanel';
import MIcon from '../MIcon';
import TableAgentsTab from './TableAgentsTab';
import TableDeliver, { type TableDeliverRequest } from './TableDeliver';
import TableDocumentsTab from './TableDocumentsTab';
import TableHeader from './TableHeader';
import TableSessionTab from './TableSessionTab';
import TableSettingsTab from './TableSettingsTab';
import TableTransfersTab from './TableTransfersTab';
import { useTableMembers, type CharacterEntry } from './tableMembers';
import type { TableView } from './tableView';

interface TablePageProps {
  groupId: string;
  tab: TableTabId;
  /** Mesas da pasta; null enquanto a primeira leitura não chega. */
  groups: Group[] | null;
  campaigns: Campaign[];
  accounts: MasterAccount[];
  characters: CharacterEntry[];
  pendingByGroup: ReadonlyMap<string, IntelTransfer[]>;
  activeSession: AdminActiveSession | null;
  onSessionChange: (session: AdminActiveSession | null) => void;
}

/** Página de uma mesa: tudo aqui lida só com os agentes que têm vaga nela. */
export default function TablePage({ groupId, groups, ...rest }: TablePageProps) {
  const { t } = useTranslation('admin');
  const nav = useAdminNavigate();
  const group = groups?.find((g) => g.id === groupId);

  if (!groups) {
    return (
      <div className="flex justify-center py-24" role="status" aria-label={t('loading.data')}>
        <RetroSpinner />
      </div>
    );
  }
  if (!group) {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-center">
        <MIcon name="search_off" className="text-5xl text-ash-700" />
        <div>
          <p className="font-display text-sm font-bold text-bone">{t('table.notFound')}</p>
          <p className="mt-1 text-[13px] text-ash-400">{t('table.notFoundBody')}</p>
        </div>
        <button type="button" onClick={() => nav.go(adminPath.mesa('esquadroes'), { replace: true })} className="lmb-btn">
          {t('table.back')}
        </button>
      </div>
    );
  }
  return <TableBoard group={group} groups={groups} {...rest} />;
}

function TableBoard({
  group,
  groups,
  tab,
  campaigns,
  accounts,
  characters,
  pendingByGroup,
  activeSession,
  onSessionChange,
}: Omit<TablePageProps, 'groupId' | 'groups'> & { group: Group; groups: Group[] }) {
  const nav = useAdminNavigate();
  const { scope } = useAdminScope();
  const panelActive = useAdminPanelActive();
  const offerUndo = useDeliveryUndo();
  const now = useNow(20_000, panelActive);
  const presence = useTablePresence(group.id, panelActive);
  const { members, unresolved } = useTableMembers(group, characters, accounts, presence, now);
  const inventory = useTableInventory(members, scope.campaignIds);
  const [request, setRequest] = useState<TableDeliverRequest | null>(null);
  const [docsAgent, setDocsAgent] = useState<string>('');

  const table = useMemo<TableView>(
    () => ({
      group,
      campaign: campaigns.find((c) => c.id === group.campaignId) ?? null,
      campaigns,
      members,
      unresolved,
      inventory,
      now,
      deliver: (kind, targets) => targets.length > 0 && setRequest({ kind, members: targets }),
    }),
    [group, campaigns, members, unresolved, inventory, now],
  );

  return (
    <div className="space-y-5">
      <TableHeader
        table={table}
        tab={tab}
        groups={groups}
        pendingByGroup={pendingByGroup}
        activeSession={activeSession}
        onSessionChange={onSessionChange}
      />
      <AdminSectionPanels
        active={tab}
        render={(section) => {
          switch (section) {
            case 'agentes':
              return (
                <TableAgentsTab
                  table={table}
                  onOpenDocuments={(member) => {
                    setDocsAgent(member.key);
                    nav.go(adminPath.squad(group.id, 'documentos'));
                  }}
                />
              );
            case 'documentos':
              return <TableDocumentsTab table={table} agentKey={docsAgent} onAgentChange={setDocsAgent} />;
            case 'trocas':
              return <TableTransfersTab table={table} />;
            case 'sessao':
              return <TableSessionTab table={table} />;
            case 'ajustes':
              return (
                <TableSettingsTab
                  table={table}
                  characters={characters}
                  accounts={accounts}
                  activeSession={activeSession}
                  onSessionChange={onSessionChange}
                />
              );
          }
        }}
      />
      {request && (
        <TableDeliver
          key={request.kind}
          {...request}
          group={group}
          inventory={inventory}
          onClose={() => setRequest(null)}
          onDone={(receipt) => {
            offerUndo(receipt, group.campaignId);
            setRequest(null);
          }}
        />
      )}
    </div>
  );
}
