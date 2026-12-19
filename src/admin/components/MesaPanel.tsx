import React from 'react';
import { useTranslation } from 'react-i18next';
import type { Campaign } from '../../data/campaigns';
import type { Group, MasterAccount } from '../../types/player';
import type { IntelTransfer } from '../../types/table';
import type { AdminActiveSession } from '../hooks/useAdminActiveSession';
import GroupManager from './GroupManager';
import UserRegistry from './UserRegistry';
import TerminalPanel from './TerminalPanel';
import AdminSubTabs from './AdminSubTabs';
import AdminSectionPanels from './AdminSectionPanels';
import AdminTabPanel, { AdminRouteEnter } from './AdminTabPanel';
import TablePage from './table/TablePage';
import type { CharacterEntry } from './table/tableMembers';
import { DEFAULT_TABLE_TAB, MESA_SECTIONS, adminPath, type MesaSectionId, type RouteOf } from '../lib/adminNavigation';
import { useAdminNavigate } from '../hooks/useAdminRoute';

interface MesaPanelProps {
  route: RouteOf<'mesa'>;
  isAdmin: boolean;
  /** Mesas da pasta; null enquanto a primeira leitura não chega. */
  groups: Group[] | null;
  campaigns: Campaign[];
  accounts: MasterAccount[];
  characters: CharacterEntry[];
  pendingByGroup: ReadonlyMap<string, IntelTransfer[]>;
  activeSession: AdminActiveSession | null;
  onSessionChange: (session: AdminActiveSession | null) => void;
}

/**
 * Mesa: pessoas e permissões. Esquadrões (padrão), Agentes & Contas e Acesso
 * de hardware (DOS/Mac persistente). Um esquadrão aberto vira a página da mesa,
 * e as seções ficam montadas e ocultas para a volta encontrar tudo no lugar.
 */
export default function MesaPanel({ route, isAdmin, ...tables }: MesaPanelProps) {
  const { t } = useTranslation('admin');
  const nav = useAdminNavigate();

  const tabs = MESA_SECTIONS.map((s) => ({ id: s.id, label: t(s.labelKey), icon: s.icon }));
  const openTableId = route.section === 'esquadroes' ? route.squadId : undefined;

  const changeSection = (section: MesaSectionId) => {
    if (section !== route.section || route.accountUid || route.squadId) nav.go(adminPath.mesa(section));
  };

  return (
    <>
      <AdminTabPanel active={!openTableId}>
        <div className="space-y-6">
          <header className="flex items-end justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <span className="w-1 h-9 bg-accent shrink-0" aria-hidden />
              <div className="min-w-0">
                <h2 className="font-display font-bold uppercase tracking-[0.18em] text-xl text-bone leading-none">{t('mesa.title')}</h2>
              </div>
            </div>
          </header>

          <AdminSubTabs
            tabs={tabs}
            active={route.section}
            onChange={changeSection}
            indicatorId="admin-mesa-sub"
            ariaLabel={t('mesa.title')}
          />

          <AdminSectionPanels
            active={route.section}
            render={(section) => {
              switch (section) {
                case 'esquadroes':
                  return <GroupManager {...tables} />;
                case 'contas':
                  return (
                    <UserRegistry
                      isAdmin={isAdmin}
                      embedded
                      accountUid={route.accountUid}
                      agentId={route.agentId}
                    />
                  );
                case 'acesso':
                  return <TerminalPanel embedded />;
              }
            }}
          />
        </div>
      </AdminTabPanel>

      {openTableId && (
        <AdminRouteEnter key={openTableId}>
          <TablePage {...tables} groupId={openTableId} tab={route.tableTab ?? DEFAULT_TABLE_TAB} />
        </AdminRouteEnter>
      )}
    </>
  );
}
