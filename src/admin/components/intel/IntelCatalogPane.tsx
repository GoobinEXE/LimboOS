import React, { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'motion/react';
import { SPRING_SNAP } from '../../../lib/motion';
import type { IntelItem, IntelType } from '../../../types/intel';
import { MediaAsset } from '../../../types/media';
import {
  INTEL_TYPE_OPTIONS,
  INTEL_STATUS_FILTER_LABELS,
  accessLevelClass,
  accessLevelLabel,
  formatFileSize,
  getIntelCatalogStatus,
  intelCatalogStatusClass,
  intelCatalogStatusLabel,
  type IntelStatusFilter,
} from '../../lib/intelDisplay';
import type { Campaign } from '../../../data/campaigns';
import type { CampaignScope } from '../../lib/campaignResources';
import CampaignScopeSelect from '../CampaignScopeSelect';
import SortSelect from '../SortSelect';
import BulkActionBar from '../BulkActionBar';
import type { Selection } from '../../hooks/useSelection';
import type { IntelSortKey } from '../../hooks/useIntelCatalog';
import MIcon from '../MIcon';
import { useAdminScope } from '../../context/AdminScopeContext';
import { previewFromCatalog } from '../assets/previews';
import AssetCover from '../assets/AssetCover';
import AssetThumb from '../assets/AssetThumb';
import AssetAudioButton from '../assets/AssetAudioButton';
import AssetViewToggle, { useAssetView } from '../assets/AssetViewToggle';
import { useAssetLightbox } from '../assets/AssetLightbox';
import { useProgressiveList } from '../assets/useProgressiveList';

interface IntelCatalogPaneProps {
  items: IntelItem[];
  mediaAssetMap: Record<string, MediaAsset>;
  focusedId: string | null;
  search: string;
  filterType: IntelType | 'ALL';
  statusFilter: IntelStatusFilter;
  campaignScope: CampaignScope;
  campaigns: Campaign[];
  /** Sem handler, o filtro de missão fica no cabeçalho de quem hospeda o catálogo. */
  onCampaignScope?: (scope: CampaignScope) => void;
  isLoading?: boolean;
  onSearch: (v: string) => void;
  onFilterType: (v: IntelType | 'ALL') => void;
  onStatusFilter: (v: IntelStatusFilter) => void;
  onEdit: (item: IntelItem) => void;
  onDelete: (item: IntelItem) => void;
  sortKey: IntelSortKey;
  onSortKey: (v: IntelSortKey) => void;
  onDuplicate: (item: IntelItem) => void;
  selection: Selection<string>;
  bulkBusy?: boolean;
  onBulkDelete: (items: IntelItem[]) => void;
  onBulkLink: (items: IntelItem[], campaignId: string | null) => void;
  onDeleteFile: (item: IntelItem) => void;
  onQr: (item: IntelItem) => void;
}

export default function IntelCatalogPane({
  items,
  mediaAssetMap,
  focusedId,
  search,
  filterType,
  statusFilter,
  campaignScope,
  campaigns,
  onCampaignScope,
  isLoading,
  onSearch,
  onFilterType,
  onStatusFilter,
  onEdit,
  onDelete,
  sortKey,
  onSortKey,
  onDuplicate,
  selection,
  bulkBusy = false,
  onBulkDelete,
  onBulkLink,
  onDeleteFile,
  onQr,
}: IntelCatalogPaneProps) {
  const { t } = useTranslation('admin');
  const { isCoGm } = useAdminScope();
  const listRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const visibleIds = items.map((i) => i.id);
  const selectedItems = items.filter((i) => selection.isSelected(i.id));
  const sortOptions: { value: IntelSortKey; label: string }[] = [
    { value: 'default', label: t('intel.catalog.sort.default', { defaultValue: 'Ordem do catálogo' }) },
    { value: 'title', label: t('list.sort.title', { defaultValue: 'Título (A-Z)' }) },
    { value: 'type', label: t('list.sort.type', { defaultValue: 'Tipo' }) },
    { value: 'id', label: t('list.sort.id', { defaultValue: 'ID' }) },
  ];
  const [view, setView] = useAssetView('intel-catalog');
  const { openAsset, lightbox } = useAssetLightbox();
  const previews = useMemo(
    () => items.map((item) => previewFromCatalog(item, mediaAssetMap[item.id])),
    [items, mediaAssetMap],
  );
  const previewById = useMemo(() => new Map(previews.map((p) => [p.id, p])), [previews]);
  const { visible: shown, sentinelRef } = useProgressiveList(
    items,
    `${search}|${filterType}|${statusFilter}|${campaignScope}|${sortKey}|${view}`,
  );
  const linkableCampaigns = campaigns.filter((c) => c.status !== 'Arquivada');

  useEffect(() => {
    if (!focusedId) return;
    const el = rowRefs.current[focusedId];
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [focusedId, items]);

  const actionsFor = (item: IntelItem) => (
    <>
      <IconBtn icon="qr_code_2" title="QR" onClick={() => onQr(item)} />
      <IconBtn icon="edit_note" title={t('intel.catalog.edit')} onClick={() => onEdit(item)} />
      <IconBtn icon="content_copy" title={t('intel.catalog.duplicate', { defaultValue: 'Duplicar' })} onClick={() => onDuplicate(item)} />
      {mediaAssetMap[item.id]?.storagePath && (
        <IconBtn icon="folder_delete" title={t('intel.catalog.removeFile')} onClick={() => onDeleteFile(item)} tone="amber" />
      )}
      <IconBtn icon="delete" title={t('jukebox.removeAction')} onClick={() => onDelete(item)} tone="red" />
    </>
  );

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={SPRING_SNAP}
      className="flex flex-col min-h-0 h-full bg-surface-container-low overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-primary/10 bg-black/30 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <MIcon name="hub" className="text-primary text-base" />
          <div className="min-w-0">
            <p className="font-display font-bold text-[11px] text-bone uppercase tracking-wider truncate">
              {t('intel.catalog.title')}
            </p>
            <p className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em]">
              {t('intel.catalog.visible', { n: items.length })}
              {isLoading ? ' · sync…' : ''}
            </p>
          </div>
        </div>
      </div>

      <div className="p-3 space-y-2 border-b border-primary/5 shrink-0">
        {onCampaignScope && (
          <CampaignScopeSelect value={campaignScope} onChange={onCampaignScope} campaigns={campaigns} />
        )}
        <div className="flex flex-wrap gap-1">
          {(Object.keys(INTEL_STATUS_FILTER_LABELS) as IntelStatusFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onStatusFilter(key)}
              className={`px-2.5 py-1 text-[10px] font-display font-bold uppercase tracking-wider transition rounded-sm ${
                statusFilter === key
                  ? 'text-amber-400 bg-amber-500/10'
                  : 'text-ash-500 hover:text-ash-400'
              }`}
            >
              {INTEL_STATUS_FILTER_LABELS[key]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <SortSelect value={sortKey} onChange={onSortKey} options={sortOptions} className="flex-1" />
          <AssetViewToggle value={view} onChange={setView} />
        </div>
        <div className="relative group">
          <MIcon name="search" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ash-500 text-sm group-focus-within:text-primary" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={t('intel.catalog.search')}
            className="w-full bg-surface-container-lowest text-[10px] font-display font-bold uppercase tracking-[0.15em] pl-8 pr-3 py-2 text-bone outline-none rounded-sm focus:bg-accent-10"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => onFilterType('ALL')}
            className={`px-2 py-1 text-[10px] font-display font-bold uppercase tracking-wider rounded-sm ${
              filterType === 'ALL'
                ? 'text-primary bg-primary/10'
                : 'text-ash-500'
            }`}
          >
            {t('hardware.filter.all')}
          </button>
          {INTEL_TYPE_OPTIONS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => onFilterType(t.value)}
              title={t.label}
              className={`px-2 py-1 text-[10px] font-display font-bold uppercase tracking-wider rounded-sm flex items-center gap-1 ${
                filterType === t.value
                  ? 'text-primary bg-primary/10'
                  : 'text-ash-500'
              }`}
            >
              <MIcon name={t.icon} className="text-xs" />
            </button>
          ))}
        </div>
      </div>

      {selection.count > 0 && (
        <div className="p-2 shrink-0 border-b border-primary/5">
          <BulkActionBar
            count={selection.count}
            onClear={selection.clear}
            onSelectAll={() => selection.selectAll(visibleIds)}
            allSelected={selection.allSelected(visibleIds)}
          >
            <label className="relative flex items-center min-w-0">
              <span className="sr-only">{t('bulk.linkMission', { defaultValue: 'Vincular a missão' })}</span>
              <select
                value=""
                disabled={bulkBusy}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  onBulkLink(selectedItems, v === '__none__' ? null : v);
                }}
                className="lmb-field text-[12px] truncate"
              >
                <option value="">{t('bulk.linkMission', { defaultValue: 'Vincular a missão' })}</option>
                {/* Co-mestre só grava intel ligada a campanha dele; "sem missão" é exclusivo do dono. */}
                {!isCoGm && (
                  <option value="__none__">{t('bulk.unlinkMission', { defaultValue: 'Sem missão' })}</option>
                )}
                {linkableCampaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name || c.id}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => onBulkDelete(selectedItems)}
              className="lmb-btn lmb-btn-danger"
            >
              <MIcon name="delete" className="text-base" />
              {t('bulk.remove', { defaultValue: 'Remover' })}
            </button>
          </BulkActionBar>
        </div>
      )}

      <div ref={listRef} className="flex-1 overflow-y-auto custom-scrollbar min-h-0">
        <AnimatePresence mode="popLayout">
          {items.length === 0 ? (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="p-10 text-center text-ash-500 text-[10px] font-display font-bold uppercase tracking-[0.12em]"
            >
              {t('intel.catalog.empty')}
            </motion.div>
          ) : view === 'cover' ? (
            <motion.div key="covers" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2 p-2">
              {shown.map((item) => {
                const preview = previewById.get(item.id) ?? previewFromCatalog(item, mediaAssetMap[item.id]);
                const catalogStatus = getIntelCatalogStatus(item, mediaAssetMap[item.id]);
                const campaignName =
                  item.campaignId && campaignScope === 'all'
                    ? campaigns.find((c) => c.id === item.campaignId)?.name || item.campaignId
                    : null;
                return (
                  <div
                    key={item.id}
                    ref={(el) => {
                      rowRefs.current[item.id] = el;
                    }}
                    className="flex min-w-0"
                  >
                    <AssetCover
                      preview={preview}
                      selected={selection.isSelected(item.id)}
                      onSelect={() => selection.toggle(item.id)}
                      onOpen={() => openAsset(previews, item.id)}
                      className={`w-full ${focusedId === item.id ? 'shadow-[inset_0_-2px_0_0_var(--color-accent)]' : ''}`}
                      badge={
                        catalogStatus === 'catalogued' ? undefined : (
                          <span className={`block truncate rounded-inset bg-black/75! px-1.5 py-1 text-[11px] font-semibold leading-tight ${intelCatalogStatusClass(catalogStatus)}`}>
                            {intelCatalogStatusLabel(catalogStatus)}
                          </span>
                        )
                      }
                      footer={
                        <>
                          {campaignName && <p title={campaignName} className="truncate text-[11px] text-primary/80">{campaignName}</p>}
                          <div className="-mx-1 flex justify-between">{actionsFor(item)}</div>
                        </>
                      }
                    />
                  </div>
                );
              })}
            </motion.div>
          ) : (
            shown.map((item, index) => {
              const asset = mediaAssetMap[item.id];
              const preview = previewById.get(item.id) ?? previewFromCatalog(item, asset);
              const catalogStatus = getIntelCatalogStatus(item, asset);
              const isOrphan = catalogStatus === 'orphan';
              const focused = focusedId === item.id;
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ delay: Math.min(index * 0.02, 0.2) }}
                  ref={(el) => {
                    rowRefs.current[item.id] = el;
                  }}
                  className={`px-3 py-3 border-b border-border-subtle group transition-colors ${
                    focused
                      ? 'bg-primary/10 border-l-primary'
                      : 'hover:bg-white/5 border-l-transparent'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={selection.isSelected(item.id)}
                      onChange={() => selection.toggle(item.id)}
                      aria-label={item.title}
                      className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                    />
                    <AssetThumb preview={preview} size="md" onOpen={() => openAsset(previews, item.id)} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-display font-bold text-bone uppercase tracking-wide truncate">
                        {item.title}
                      </p>
                      <p className="text-[10px] font-mono text-ash-500 truncate uppercase">
                        {item.id}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        <span
                          className={`text-[10px] font-display font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-sm ${intelCatalogStatusClass(catalogStatus)}`}
                        >
                          {intelCatalogStatusLabel(catalogStatus)}
                        </span>
                        <span
                          className={`text-[10px] font-display font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-sm ${accessLevelClass(item.level)}`}
                        >
                          {accessLevelLabel(item.level)}
                        </span>
                        {item.campaignId && campaignScope === 'all' && (
                          <span className="text-[10px] font-display font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-sm text-primary/80 truncate max-w-[10rem] bg-accent-10">
                            {campaigns.find((c) => c.id === item.campaignId)?.name || item.campaignId}
                          </span>
                        )}
                        {asset?.size ? (
                          <span className="text-[10px] font-mono text-ash-500 uppercase px-1">
                            {formatFileSize(asset.size)}
                          </span>
                        ) : null}
                      </div>
                      {isOrphan && (
                        <button
                          type="button"
                          onClick={() => onEdit(item)}
                          className="mt-1.5 text-[10px] font-display font-bold uppercase tracking-wider text-primary hover:text-primary-container"
                        >
                          {t('intel.catalog.completeMetadata')}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-0.5 mt-2">
                    <span className="mr-auto">
                      <AssetAudioButton preview={preview} />
                    </span>
                    {actionsFor(item)}
                  </div>
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
        <div ref={sentinelRef} aria-hidden />
      </div>
      {lightbox}
    </motion.aside>
  );
}

function IconBtn({
  icon,
  title,
  onClick,
  tone,
}: {
  icon: string;
  title: string;
  onClick: () => void;
  tone?: 'amber' | 'red';
}) {
  const toneClass =
    tone === 'red'
      ? 'hover:text-red-400 hover:bg-red-500/10'
      : tone === 'amber'
        ? 'hover:text-amber-400 hover:bg-amber-500/10'
        : 'hover:text-primary hover:bg-primary/10';
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`p-1.5 text-ash-500 rounded-sm transition text-base ${toneClass}`}
    ><MIcon name={icon} /></button>
  );
}
