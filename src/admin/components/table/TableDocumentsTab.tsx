import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import RetroSpinner from '../../../components/player/RetroSpinner';
import { activityLogger } from '../../../services/ActivityLogger';
import { intelService } from '../../../services/IntelService';
import type { IntelType } from '../../../types/intel';
import { useDeliveryUndo } from '../../hooks/useDeliveryUndo';
import { useListControls } from '../../hooks/useListControls';
import { useSelection } from '../../hooks/useSelection';
import { campaignLabel } from '../../lib/entityLabels';
import { INTEL_TYPE_OPTIONS } from '../../lib/intelDisplay';
import AssetCover from '../assets/AssetCover';
import { useAssetLightbox } from '../assets/AssetLightbox';
import AssetRow from '../assets/AssetRow';
import AssetViewToggle, { useAssetView } from '../assets/AssetViewToggle';
import type { AssetPreview } from '../assets/types';
import { useProgressiveList } from '../assets/useProgressiveList';
import { useModal } from '../ConfirmModal';
import type { DeliveryReceipt } from '../IntelDistributionDrawer';
import MIcon from '../MIcon';
import SortSelect from '../SortSelect';
import { useToast } from '../ToastProvider';
import OwnerMarks from './OwnerMarks';
import TableActionBar from './TableActionBar';
import TableBulkDrawer, { type BulkMode, type BulkPair } from './TableBulkDrawer';
import TableIntelCreator from './TableIntelCreator';
import type { TableMember } from './tableMembers';
import type { TableView } from './tableView';

interface DocRow {
  id: string;
  preview: AssetPreview;
  owners: ReadonlySet<string>;
  /** Entrega mais recente na mesa (0 se ninguém tem). */
  lastMs: number;
}

type DocSort = 'recent' | 'title' | 'type';

const NO_OWNERS: ReadonlySet<string> = new Set();
const byText = (a: string, b: string) => a.localeCompare(b, 'pt-BR');
const SORTERS: Record<DocSort, (a: DocRow, b: DocRow) => number> = {
  recent: (a, b) => b.lastMs - a.lastMs || byText(a.preview.title, b.preview.title),
  title: (a, b) => byText(a.preview.title, b.preview.title),
  type: (a, b) => byText(a.preview.typeLabel, b.preview.typeLabel) || byText(a.preview.title, b.preview.title),
};

export default function TableDocumentsTab({
  table,
  agentKey,
  onAgentChange,
}: {
  table: TableView;
  /** Filtro por agente (`uid_characterId`); vazio mostra a mesa toda. */
  agentKey: string;
  onAgentChange: (key: string) => void;
}) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const offerUndo = useDeliveryUndo();
  const { showConfirmWithOption, modal } = useModal();
  const { openAsset, lightbox } = useAssetLightbox();
  const { group, members, inventory, campaigns, deliver } = table;
  const { byMember, catalog, previewOf, campaignOf } = inventory;
  const [view, setView] = useAssetView('table-documents');
  const controls = useListControls<DocRow, DocSort>({
    storageKey: `table-docs.${group.id}`,
    defaultSort: 'recent',
    sorters: SORTERS,
    defaultFilters: { type: 'ALL', mission: 'active', show: 'held' },
  });
  const selection = useSelection<string>();
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [bulk, setBulk] = useState<BulkMode | null>(null);
  const [creatorKey, setCreatorKey] = useState(0);
  /**
   * Ordem fixada na primeira entrega ou recolhida feita pela lista. Sem isso, "mais
   * recentes" trocaria as linhas de lugar a cada toque e o próximo cairia em outro documento.
   */
  const [pinned, setPinned] = useState<{ key: string; ids: string[] } | null>(null);

  const agent = members.find((m) => m.key === agentKey);
  useEffect(() => {
    if (agentKey && members.length > 0 && !agent) onAgentChange('');
  }, [agentKey, agent, members.length, onAgentChange]);

  const activeMissionId = group.campaignId;
  const onlyMission = Boolean(activeMissionId) && controls.filters.mission === 'active';
  const showMissing = controls.filters.show === 'missing';
  const typeFilter = controls.filters.type as IntelType | 'ALL';

  const ownership = useMemo(() => {
    const owners = new Map<string, Set<string>>();
    const lastMs = new Map<string, number>();
    members.forEach((m) =>
      byMember.get(m.key)?.forEach((doc, id) => {
        owners.set(id, (owners.get(id) ?? new Set()).add(m.key));
        lastMs.set(id, Math.max(lastMs.get(id) ?? 0, doc.unlockedAtMs));
      }),
    );
    return { owners, lastMs };
  }, [members, byMember]);

  const ownersOf = useCallback((id: string) => ownership.owners.get(id) ?? NO_OWNERS, [ownership]);

  const filterKey = [controls.query, controls.sortKey, typeFilter, controls.filters.mission, controls.filters.show, agentKey].join('|');
  const pinnedIds = pinned?.key === filterKey ? pinned.ids : null;

  /** Sem agente escolhido, "falta" é o que ninguém tem; com agente, é o que falta para ele. */
  const rows = useMemo(() => {
    const keep = new Set(pinnedIds);
    const ids = new Set<string>([...ownership.owners.keys(), ...keep]);
    if (showMissing) catalog.forEach((item) => ids.add(item.id));
    const list: DocRow[] = [];
    ids.forEach((id) => {
      const owners = ownersOf(id);
      const held = agent ? owners.has(agent.key) : owners.size > 0;
      if (held === showMissing && !keep.has(id)) return;
      const campaignId = campaignOf(id);
      if (onlyMission && campaignId && campaignId !== activeMissionId) return;
      const preview = previewOf(id);
      if (typeFilter !== 'ALL' && preview.intelType !== typeFilter) return;
      list.push({ id, preview, owners, lastMs: ownership.lastMs.get(id) ?? 0 });
    });
    const sorted = controls.apply(
      list,
      (row, q) => row.preview.title.toLowerCase().includes(q) || (row.preview.detail ?? '').toLowerCase().includes(q),
    );
    if (!pinnedIds) return sorted;
    const position = new Map(pinnedIds.map((id, i) => [id, i]));
    return sorted.sort((a, b) => (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity) || 0);
  }, [pinnedIds, ownership, ownersOf, catalog, showMissing, agent, onlyMission, activeMissionId, typeFilter, campaignOf, previewOf, controls.apply]);

  const { prune } = selection;
  useEffect(() => prune(rows.map((r) => r.id)), [rows, prune]);

  const pinOrder = () => {
    if (!pinnedIds) setPinned({ key: filterKey, ids: rows.map((r) => r.id) });
  };
  const { visible, sentinelRef } = useProgressiveList(rows, filterKey);
  const previews = useMemo(() => rows.map((r) => r.preview), [rows]);
  const selectedPreviews = previews.filter((p) => selection.isSelected(p.id));

  const logMeta = group.campaignId ? { campaignId: group.campaignId } : {};

  /** Entrega só os pares que faltam; cada documento leva a missão a que pertence. */
  const givePairs = async (pairs: BulkPair[]): Promise<boolean> => {
    const byDoc = new Map<string, TableMember[]>();
    pairs.forEach(({ member, intelId }) => byDoc.set(intelId, [...(byDoc.get(intelId) ?? []), member]));
    const receipt: DeliveryReceipt = { kind: 'intel', ids: [] };
    try {
      for (const [intelId, targets] of byDoc) {
        await intelService.grantIntel(targets.map(({ uid, characterId }) => ({ uid, characterId })), [intelId], {
          campaignId: campaignOf(intelId) ?? group.campaignId,
        });
        receipt.ids.push(...targets.map(({ uid, characterId }) => ({ uid, characterId, docId: intelId })));
      }
      activityLogger.logAdmin('mestre', 'table_intel_granted', `Entregou ${byDoc.size} documento(s) na mesa ${group.name}`, {
        groupId: group.id,
        items: [...byDoc.keys()],
        ...logMeta,
      });
      return true;
    } catch (err) {
      console.error('[Mesa] entregar:', err);
      toast.error(t('table.docs.giveFail'));
      return false;
    } finally {
      offerUndo(receipt, group.campaignId);
    }
  };

  const takePairs = async (pairs: BulkPair[]): Promise<boolean> => {
    const results = await Promise.allSettled(
      pairs.map(({ member, intelId }) => intelService.revokeIntel(member.uid, member.characterId, intelId)),
    );
    const done = results.filter((r) => r.status === 'fulfilled').length;
    if (done > 0) {
      activityLogger.logAdmin('mestre', 'table_intel_revoked', `Recolheu ${done} documento(s) na mesa ${group.name}`, {
        groupId: group.id,
        items: [...new Set(pairs.map((p) => p.intelId))],
        ...logMeta,
      });
      toast.success(t('table.docs.taken', { count: done }));
    }
    if (done < pairs.length) {
      console.error('[Mesa] recolher:', results.find((r) => r.status === 'rejected'));
      toast.error(t('table.docs.takeFail'));
      return false;
    }
    return true;
  };

  const runMark = async (pair: BulkPair, run: (pairs: BulkPair[]) => Promise<boolean>) => {
    const key = `${pair.member.key}|${pair.intelId}`;
    pinOrder();
    setBusy((prev) => new Set(prev).add(key));
    await run([pair]);
    setBusy((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const takeOne = async (member: TableMember, row: DocRow) => {
    const { confirmed } = await showConfirmWithOption(
      t('table.docs.takeTitle'),
      t('table.docs.takeBody', { title: row.preview.title, name: member.codinome }),
      t('table.docs.takeAction'),
      { danger: true, cancelLabel: t('common.cancel') },
    );
    if (confirmed) await runMark({ member, intelId: row.id }, takePairs);
  };

  const marksFor = (row: DocRow, compact: boolean) => (
    <OwnerMarks
      title={row.preview.title}
      members={members}
      owners={row.owners}
      unreadable={inventory.failed}
      compact={compact}
      busy={(memberKey) => busy.has(`${memberKey}|${row.id}`)}
      onGive={(member) => void runMark({ member, intelId: row.id }, givePairs)}
      onTake={(member) => void takeOne(member, row)}
    />
  );

  const deliverTargets = agent ? [agent] : members;
  const emptyText = controls.query.trim() || typeFilter !== 'ALL'
    ? t('table.docs.noMatch')
    : showMissing
      ? t(agent ? 'table.docs.emptyMissingAgent' : 'table.docs.emptyMissing', { name: agent?.codinome })
      : agent
        ? t('table.docs.emptyAgent', { name: agent.codinome })
        : t('table.docs.empty');

  if (members.length === 0) {
    return <p className="py-16 text-center text-[13px] text-ash-400">{t('table.agents.empty')}</p>;
  }

  return (
    <div className="space-y-4">
      {modal}
      {lightbox}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => { setPinned(null); deliver('intel', deliverTargets); }} className="lmb-btn lmb-btn-primary max-sm:flex-1">
          <MIcon name="inventory_2" className="text-base" />
          <span className="truncate">
            {agent ? t('table.docs.fromCatalogAgent', { name: agent.codinome }) : t('table.docs.fromCatalog')}
          </span>
        </button>
        <button type="button" onClick={() => { setPinned(null); setCreatorKey((k) => k + 1); }} className="lmb-btn max-sm:flex-1">
          <MIcon name="add" className="text-base" />
          {t('table.docs.create')}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(12rem,1fr)_repeat(4,minmax(8.5rem,auto))_auto]">
        <input
          type="search"
          value={controls.query}
          onChange={(e) => controls.setQuery(e.target.value)}
          placeholder={t('table.docs.search')}
          aria-label={t('table.docs.search')}
          className="lmb-field col-span-2 lg:col-span-1"
        />
        <select
          value={agent?.key ?? ''}
          onChange={(e) => onAgentChange(e.target.value)}
          aria-label={t('table.docs.filterAgent')}
          className="lmb-field"
        >
          <option value="">{t('table.docs.allAgents')}</option>
          {members.map((m) => (
            <option key={m.key} value={m.key}>{m.codinome}</option>
          ))}
        </select>
        <select
          value={controls.filters.show}
          onChange={(e) => controls.setFilter('show', e.target.value)}
          aria-label={t('table.docs.filterShow')}
          className="lmb-field"
        >
          <option value="held">{agent ? t('table.docs.showAgentHas', { name: agent.codinome }) : t('table.docs.showHeld')}</option>
          <option value="missing">{agent ? t('table.docs.showAgentMissing', { name: agent.codinome }) : t('table.docs.showMissing')}</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => controls.setFilter('type', e.target.value)}
          aria-label={t('table.docs.filterType')}
          className="lmb-field"
        >
          <option value="ALL">{t('table.docs.allTypes')}</option>
          {INTEL_TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <SortSelect
          value={controls.sortKey}
          onChange={controls.setSortKey}
          options={[
            { value: 'recent', label: t('list.sort.recent') },
            { value: 'title', label: t('list.sort.title') },
            { value: 'type', label: t('list.sort.type') },
          ]}
        />
        <div className="col-span-2 flex items-center justify-between gap-3 lg:col-span-1">
          {activeMissionId && (
            <label className="flex min-h-9 min-w-0 cursor-pointer items-center gap-2 text-[12px] text-ash-300 lg:hidden">
              <MissionCheckbox checked={onlyMission} onChange={(on) => controls.setFilter('mission', on ? 'active' : 'all')} />
              <span className="truncate">{t('table.docs.onlyMission', { mission: campaignLabel(activeMissionId, campaigns) })}</span>
            </label>
          )}
          <AssetViewToggle value={view} onChange={setView} className="ml-auto" />
        </div>
      </div>
      {activeMissionId && (
        <label className="hidden w-fit cursor-pointer items-center gap-2 text-[12px] text-ash-300 lg:flex">
          <MissionCheckbox checked={onlyMission} onChange={(on) => controls.setFilter('mission', on ? 'active' : 'all')} />
          {t('table.docs.onlyMission', { mission: campaignLabel(activeMissionId, campaigns) })}
        </label>
      )}

      {inventory.failed.size > 0 && (
        <p role="alert" className="text-[12px] text-amber-300">
          {t('table.docs.loadFail', {
            names: members.filter((m) => inventory.failed.has(m.key)).map((m) => m.codinome).join(', '),
          })}
        </p>
      )}

      {!inventory.ready ? (
        <div className="flex justify-center py-16" role="status" aria-label={t('table.docs.loading')}>
          <RetroSpinner />
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-14 text-center">
          <MIcon name="inventory_2" className="text-4xl text-ash-700" />
          <p className="max-w-sm text-[13px] text-ash-400">{emptyText}</p>
          {onlyMission && (
            <button type="button" onClick={() => controls.setFilter('mission', 'all')} className="lmb-btn">
              {t('table.docs.seeAllMissions')}
            </button>
          )}
        </div>
      ) : view === 'cover' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {visible.map((row) => (
            <AssetCover
              key={row.id}
              preview={row.preview}
              selected={selection.isSelected(row.id)}
              onSelect={() => selection.toggle(row.id)}
              onOpen={() => openAsset(previews, row.id)}
              footer={marksFor(row, true)}
            />
          ))}
        </div>
      ) : (
        <ul className="space-y-1.5">
          {visible.map((row) => (
            <li
              key={row.id}
              className={`rounded-control transition-colors md:flex md:items-center ${
                selection.isSelected(row.id) ? 'bg-accent-10' : 'bg-surface-container-low'
              }`}
            >
              <div className="min-w-0 md:flex-1">
                <AssetRow
                  preview={row.preview}
                  selected={selection.isSelected(row.id)}
                  onSelect={() => selection.toggle(row.id)}
                  onOpen={() => openAsset(previews, row.id)}
                />
              </div>
              <div className="px-2 pb-2 pt-1.5 md:w-1/2 md:py-1.5 xl:w-2/5">{marksFor(row, false)}</div>
            </li>
          ))}
        </ul>
      )}
      <div ref={sentinelRef} aria-hidden />

      {selection.count > 0 && (
        <TableActionBar label={t('bulk.selected', { count: selection.count })}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto text-[12px] font-semibold text-primary" aria-live="polite">
              {t('bulk.selected', { count: selection.count })}
            </span>
            {!selection.allSelected(rows.map((r) => r.id)) && (
              <button type="button" onClick={() => selection.selectAll(rows.map((r) => r.id))} className="lmb-btn lmb-btn-ghost px-2!">
                {t('table.docs.selectAll', { n: rows.length })}
              </button>
            )}
            <button type="button" onClick={selection.clear} className="lmb-btn lmb-btn-ghost px-2!">
              {t('bulk.clear')}
            </button>
            <div className="flex w-full gap-2 sm:w-auto">
              <button type="button" onClick={() => setBulk('give')} className="lmb-btn lmb-btn-primary flex-1 sm:flex-none">
                {t('table.bulk.give')}
              </button>
              <button
                type="button"
                disabled={selectedPreviews.every((p) => ownersOf(p.id).size === 0)}
                onClick={() => setBulk('take')}
                className="lmb-btn lmb-btn-danger flex-1 sm:flex-none"
              >
                {t('table.bulk.take')}
              </button>
            </div>
          </div>
        </TableActionBar>
      )}

      {bulk && (
        <TableBulkDrawer
          key={bulk}
          mode={bulk}
          previews={selectedPreviews}
          members={members.filter((m) => !inventory.failed.has(m.key))}
          ownersOf={ownersOf}
          initialAgent={agent?.key}
          onClose={() => setBulk(null)}
          onConfirm={async (pairs) => {
            const ok = await (bulk === 'give' ? givePairs(pairs) : takePairs(pairs));
            if (ok) selection.clear();
            return ok;
          }}
        />
      )}

      {creatorKey > 0 && (
        <TableIntelCreator
          openKey={creatorKey}
          campaignId={group.campaignId}
          campaigns={campaigns}
          onCreated={() => {
            // Ninguém tem o documento novo: mostra a lista em que ele aparece, pronto para entregar.
            controls.setQuery('');
            controls.setFilter('type', 'ALL');
            controls.setFilter('show', 'missing');
          }}
        />
      )}
    </div>
  );
}

function MissionCheckbox({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-accent" />;
}
