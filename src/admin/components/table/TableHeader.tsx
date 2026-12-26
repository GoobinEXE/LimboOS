import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { PlayerDeviceType } from '../../../data/campaigns';
import { resolveDevice } from '../../../lib/tableSettings';
import type { Group } from '../../../types/player';
import type { AdminActiveSession } from '../../hooks/useAdminActiveSession';
import { useAdminNavigate } from '../../hooks/useAdminRoute';
import { TABLE_TABS, adminPath, type TableTabId } from '../../lib/adminNavigation';
import { campaignLabel } from '../../lib/entityLabels';
import AdminSubTabs from '../AdminSubTabs';
import MIcon from '../MIcon';
import SegmentedControl, { type SegmentOption } from './SegmentedControl';
import { usePatchTable, type TableView } from './tableView';

const FOLLOW = 'follow';

interface TableHeaderProps {
  table: TableView;
  tab: TableTabId;
  /** Todas as mesas da pasta, para pular de uma à outra. */
  groups: Group[];
  pendingByGroup: ReadonlyMap<string, unknown[]>;
  activeSession: AdminActiveSession | null;
  onSessionChange: (session: AdminActiveSession | null) => void;
}

/**
 * Cabeçalho da mesa. Nome, presença, sessão e abas ficam presos no topo; no
 * celular a troca de aparelho vem logo abaixo e rola junto, para sobrar tela.
 */
export default function TableHeader({
  table,
  tab,
  groups,
  pendingByGroup,
  activeSession,
  onSessionChange,
}: TableHeaderProps) {
  const { t } = useTranslation('admin');
  const nav = useAdminNavigate();
  const { group, campaigns, members } = table;
  const pending = pendingByGroup.get(group.id)?.length ?? 0;
  const online = members.filter((m) => m.online).length;
  const isSession = activeSession?.groupId === group.id;

  const tabs = TABLE_TABS.map((def) => ({
    id: def.id,
    label: def.id === 'trocas' && pending > 0 ? `${t(def.labelKey)} (${pending})` : t(def.labelKey),
    icon: def.icon,
  }));

  return (
    <>
      <header className="sticky -top-5 z-30 -mx-4 bg-surface px-4 pt-3 sm:-top-6 sm:-mx-6 sm:px-6">
        <div className="flex items-center gap-2 pb-2">
          <Link
            to={adminPath.mesa('esquadroes')}
            aria-label={t('table.back')}
            title={t('table.back')}
            className="lmb-btn lmb-btn-ghost lmb-btn-icon -ml-2 shrink-0 text-lg"
          >
            <MIcon name="arrow_back" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1">
              <h2 className="min-w-0 truncate font-display text-lg font-bold leading-tight text-bone sm:text-xl">{group.name}</h2>
              {groups.length > 1 && (
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ash-400 transition-colors hover:bg-white/5 hover:text-bone has-[:focus-visible]:outline-1 has-[:focus-visible]:outline-accent">
                  <MIcon name="expand_more" className="text-lg" />
                  <select
                    value={group.id}
                    onChange={(e) => nav.go(adminPath.squad(e.target.value, tab))}
                    aria-label={t('table.switch')}
                    title={t('table.switch')}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  >
                    {groups.map((g) => {
                      const waiting = pendingByGroup.get(g.id)?.length ?? 0;
                      return (
                        <option key={g.id} value={g.id}>
                          {waiting > 0 ? `${g.name} (${waiting})` : g.name}
                        </option>
                      );
                    })}
                  </select>
                </span>
              )}
            </div>
            <p className="flex min-w-0 items-center gap-1.5 text-[12px] leading-snug text-ash-400">
              <span className={`lmb-led ${online > 0 ? 'text-phosphor-400' : 'text-ash-600'}`} aria-hidden />
              <span className="shrink-0 tabular-nums">{t('table.onlineOf', { n: online, total: members.length })}</span>
              <span aria-hidden>·</span>
              {group.campaignId ? (
                <Link to={adminPath.mission(group.campaignId)} className="min-w-0 truncate hover:text-bone hover:underline">
                  {campaignLabel(group.campaignId, campaigns)}
                </Link>
              ) : (
                <Link to={adminPath.squad(group.id, 'ajustes')} className="min-w-0 truncate text-amber-300 hover:underline">
                  {t('table.noMission')}
                </Link>
              )}
            </p>
          </div>
          <DeviceSwitch table={table} className="hidden xl:flex" />
          {isSession ? (
            <Link to={adminPath.live()} className="lmb-btn lmb-btn-primary shrink-0" title={t('table.session.openLive')}>
              <MIcon name="sensors" className="text-base" />
              <span className="max-sm:sr-only">{t('table.session.isActive')}</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => onSessionChange({ groupId: group.id, campaignId: group.campaignId ?? '' })}
              className="lmb-btn shrink-0"
              title={t('table.session.makeActive')}
            >
              <MIcon name="sensors" className="text-base" />
              <span className="max-sm:sr-only">{t('table.session.makeActive')}</span>
            </button>
          )}
        </div>
        <AdminSubTabs
          tabs={tabs}
          active={tab}
          onChange={(next) => next !== tab && nav.go(adminPath.squad(group.id, next))}
          indicatorId="admin-table-sub"
          ariaLabel={group.name}
        />
      </header>
      {/* No celular, listas longas ganham a altura do seletor; ele segue nas outras abas. */}
      <DeviceSwitch
        table={table}
        className={tab === 'documentos' || tab === 'trocas' ? 'hidden sm:flex xl:hidden' : 'flex xl:hidden'}
      />
    </>
  );
}

/** Aparelho que os jogadores veem. `null` no grupo segue o da missão. */
function DeviceSwitch({ table: { group, campaign }, className }: { table: TableView; className: string }) {
  const { t } = useTranslation('admin');
  const patchTable = usePatchTable(group);
  const names: Record<PlayerDeviceType, string> = {
    standard: t('table.device.standard'),
    walkman: t('achievements.platform.walkman'),
    nokia: t('achievements.platform.nokia'),
  };
  const options: SegmentOption<PlayerDeviceType | typeof FOLLOW>[] = [
    { value: FOLLOW, label: t('table.device.follow'), icon: 'rocket_launch' },
    { value: 'standard', label: names.standard, icon: 'devices' },
    { value: 'walkman', label: names.walkman, icon: 'headphones' },
    { value: 'nokia', label: names.nokia, icon: 'smartphone' },
  ];
  const current = names[resolveDevice(campaign, group)];

  return (
    <div className={`min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 ${className}`}>
      <span className="shrink-0 text-[12px] text-ash-400" aria-live="polite">
        {t('table.device.now', { device: current })}
      </span>
      <SegmentedControl
        value={group.playerType ?? FOLLOW}
        options={options}
        onChange={(value) =>
          void patchTable({ playerType: value === FOLLOW ? null : value }, `aparelho ${value === FOLLOW ? 'segue a missão' : value}`)
        }
        ariaLabel={t('table.device.label')}
        className="w-full max-w-md sm:w-auto"
        iconsFromSm
      />
    </div>
  );
}
