import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  groupAchievementsByCategory,
  achievementFromDef,
  type AchievementCategory,
  type AchievementTier,
} from '../../services/AchievementManager';
import { ACHIEVEMENT_CATEGORY_LABELS, ACHIEVEMENT_TIER_LABELS, PLATFORM_LABELS } from '../lib/achievementLabels';
import type { AchievementDef } from '../../types/achievement';
import { useAchievementCatalog } from '../../hooks/useAchievementCatalog';
import { achievementCatalogService } from '../../services/AchievementCatalogService';
import { useToast } from './ToastProvider';
import { useModal } from './ConfirmModal';
import { useAdminCampaigns } from '../hooks/useAdminCampaigns';
import {
  bindingLabels,
  matchesBindingScope,
  type CampaignScope,
} from '../lib/campaignResources';
import type { CampaignScopeRequest } from '../lib/adminNavigation';
import { useAchievementEditor } from '../hooks/useAchievementEditor';
import { useListControls } from '../hooks/useListControls';
import SortSelect from './SortSelect';
import MIcon from './MIcon';
import { previewFromImage } from './assets/previews';
import { useAssetLightbox } from './assets/AssetLightbox';

interface AchievementsPanelProps {
  embedded?: boolean;
  /** Filtro de missão (vem do `?mission=` de Conteúdo). */
  campaignScope?: CampaignScope;
  scopeRequest?: CampaignScopeRequest | null;
  onScopeConsumed?: () => void;
}

export default function AchievementsPanel({
  embedded = false,
  campaignScope = 'all',
  scopeRequest,
  onScopeConsumed,
}: AchievementsPanelProps) {
  const { t } = useTranslation('admin');
  const { openAsset, lightbox } = useAssetLightbox();
  const toast = useToast();
  const { showConfirm, showAlert, modal } = useModal();
  const { defs, isRemote } = useAchievementCatalog();
  const { campaigns } = useAdminCampaigns();

  const list = useListControls<AchievementDef, 'default' | 'title' | 'id'>({
    storageKey: 'achievements',
    defaultSort: 'default',
    sorters: {
      default: null,
      title: (a, b) => a.title.localeCompare(b.title, 'pt-BR'),
      id: (a, b) => a.id.localeCompare(b.id, 'pt-BR'),
    },
    defaultFilters: { category: 'all' },
  });
  const search = list.query;
  const setSearch = list.setQuery;
  const categoryFilter = list.filters.category as AchievementCategory | 'all';
  const setCategoryFilter = (c: AchievementCategory | 'all') => list.setFilter('category', c);
  const achievementEditor = useAchievementEditor();
  const [importing, setImporting] = useState(false);

  const filteredDefs = useMemo(
    () =>
      list.apply(
        defs.filter(
          (a) =>
            (categoryFilter === 'all' || a.category === categoryFilter) &&
            matchesBindingScope(a.campaignIds, campaignScope),
        ),
        (a, q) =>
          a.title.toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q),
      ),
    [defs, list.apply, categoryFilter, campaignScope],
  );

  const groups = useMemo(() => {
    const asAchievements = filteredDefs.map(achievementFromDef);
    return groupAchievementsByCategory(asAchievements).map((g) => ({
      ...g,
      defs: g.items
        .map((ach) => filteredDefs.find((d) => d.id === ach.id))
        .filter(Boolean) as AchievementDef[],
    }));
  }, [filteredDefs]);

  /** Com uma missão no filtro, a nova conquista já nasce vinculada a ela. */
  const openCreate = (campaignId?: string) => {
    const scoped =
      campaignId ?? (campaignScope !== 'all' && campaignScope !== 'global' ? campaignScope : undefined);
    achievementEditor.openCreate(scoped);
  };

  useEffect(() => {
    if (!scopeRequest) return;
    setCategoryFilter('all');
    setSearch('');
    onScopeConsumed?.();
  }, [scopeRequest]);

  const openEdit = achievementEditor.openEdit;
  const openDuplicate = achievementEditor.openDuplicate;

  const handleImport = async () => {
    const ok = await showConfirm(
      t('achievements.importTitle'),
      t('achievements.importBody'),
      t('achievements.importAction'),
    );
    if (!ok) return;
    setImporting(true);
    try {
      const { imported, skipped } = await achievementCatalogService.importSuggestions();
      toast.success(t('achievements.importOk', { imported, skipped }));
    } catch (err) {
      console.error(err);
      toast.error(t('achievements.importFail'));
    } finally {
      setImporting(false);
    }
  };

  const handleToggleEnabled = async (def: AchievementDef) => {
    if (!isRemote) {
      await showAlert(t('achievements.needImportTitle'), t('achievements.needImportBody'));
      return;
    }
    try {
      await achievementCatalogService.update(def.id, { enabled: !def.enabled });
      toast.success(
        def.enabled ? t('achievements.disabledOk') : t('achievements.enabledOk'),
      );
    } catch (err) {
      console.error(err);
      toast.error(t('achievements.saveFail'));
    }
  };

  const handleDelete = async (def: AchievementDef) => {
    if (!isRemote) {
      await showAlert(t('achievements.needImportTitle'), t('achievements.needImportBody'));
      return;
    }
    const ok = await showConfirm(
      t('achievements.deleteTitle'),
      t('achievements.deleteBody', { title: def.title }),
      t('achievements.deleteAction'),
    );
    if (!ok) return;
    try {
      await achievementCatalogService.remove(def.id);
      toast.success(t('achievements.deleteOk'));
    } catch (err) {
      console.error(err);
      toast.error(t('achievements.deleteFail'));
    }
  };

  const tierBadge = (tier: AchievementTier) => {
    const tone =
      tier === 'legendary'
        ? 'text-amber-300 border-amber-400/40 bg-amber-400/10'
        : tier === 'rare'
          ? 'text-yellow-300 border-yellow-500/30 bg-yellow-500/10'
          : 'text-ash-400 border-border bg-white/5';
    return (
      <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-sm ${tone}`}>
        {ACHIEVEMENT_TIER_LABELS[tier]}
      </span>
    );
  };

  return (
    <section className="space-y-8">
      {modal}
      {lightbox}
      {!embedded && (
        <div className="flex items-center gap-4">
          <div className="w-1.5 h-7 rounded-inset bg-secondary animate-led" />
          <h2 className="font-black uppercase tracking-wider text-lg text-bone">
            {t('achievements.title')}
          </h2>
        </div>
      )}

      <div className="bg-surface-container-low rounded-sm flex flex-col lg:h-[550px] machined-edge overflow-hidden relative">
        <div className="p-4 lg:p-6 border-b border-primary/10 bg-black/40 flex flex-col gap-4 relative z-10">
          <div className="flex justify-between items-center gap-4 flex-wrap">
            <div className="relative w-full max-w-md">
              <MIcon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-ash-700 text-sm" />
              <input
                type="text"
                placeholder={t('achievements.filter')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-black/40 text-[11px] font-black uppercase px-12 py-3 text-bone outline-none transition rounded-sm"
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap sm:ml-auto">
              <SortSelect
                value={list.sortKey}
                onChange={list.setSortKey}
                options={[
                  { value: 'default', label: t('list.sort.default') },
                  { value: 'title', label: t('list.sort.title') },
                  { value: 'id', label: t('list.sort.id') },
                ]}
              />
              <span className="text-[10px] font-black text-ash-500 uppercase tracking-wider shrink-0">
                {filteredDefs.length} {t('achievements.countLabel')}
                {!isRemote && (
                  <span className="ml-2 text-amber-500/80">· {t('achievements.localHint')}</span>
                )}
              </span>
              <button
                type="button"
                disabled={importing}
                onClick={handleImport}
                className="text-[10px] font-black uppercase tracking-wider px-3 py-2 text-secondary hover:bg-secondary/10 rounded-sm disabled:opacity-40"
              >
                {importing ? '…' : t('achievements.import')}
              </button>
              <button
                type="button"
                onClick={() => openCreate()}
                className="text-[10px] font-black uppercase tracking-wider px-3 py-2 bg-primary text-black rounded-sm hover:bg-primary-container"
              >
                {t('achievements.create')}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-sm transition-colors ${
                categoryFilter === 'all'
                  ? 'text-secondary bg-secondary/10'
                  : 'text-ash-500 hover:text-bone'
              }`}
            >
              {t('achievements.allCategories')}
            </button>
            {(Object.keys(ACHIEVEMENT_CATEGORY_LABELS) as AchievementCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-sm transition-colors ${
                  categoryFilter === cat
                    ? 'text-secondary bg-secondary/10'
                    : 'text-ash-500 hover:text-bone'
                }`}
              >
                {ACHIEVEMENT_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 lg:overflow-y-auto p-4 lg:p-8 bg-black/20 custom-scrollbar relative z-10 space-y-8">
          {filteredDefs.length === 0 && (
            <div className="p-24 text-center text-ash-500 flex flex-col items-center">
              <MIcon name="search_off" className="text-6xl mb-4 text-ash-700" />
              <p className="text-[10px] font-black uppercase tracking-[0.12em]">{t('achievements.empty')}</p>
              {campaignScope !== 'all' && campaignScope !== 'global' && (
                <div className="mt-5 flex flex-col items-center gap-3">
                  <p className="text-[12px] text-ash-400 max-w-sm leading-relaxed">
                    {t('scope.emptyForMission')}
                  </p>
                  <button type="button" onClick={() => openCreate()} className="lmb-btn lmb-btn-primary">
                    <MIcon name="add" className="text-base" />
                    {t('achievements.createForMission')}
                  </button>
                </div>
              )}
            </div>
          )}
          {groups.map((group) => (
            <div key={group.category} className="space-y-4">
              <h3 className="text-[10px] font-black uppercase tracking-[0.12em] text-ash-500">
                {ACHIEVEMENT_CATEGORY_LABELS[group.category]} // {group.defs.length}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {group.defs.map((ach) => (
                  <div
                    key={ach.id}
                    className={`bg-surface-sunken p-6 rounded-card flex flex-col gap-4 group transition machined-edge ${
                      ach.enabled === false
                        ? 'opacity-50'
                        : ''
                    }`}
                  >
                    <div className="flex items-start gap-5">
                      <div className="w-14 h-14 shrink-0 overflow-hidden rounded-card shadow-inner">
                        <button
                          type="button"
                          onClick={() =>
                            openAsset(
                              [previewFromImage({ id: 'achievement-icon', title: ach.title, url: ach.iconUrl, typeLabel: t('assetsE.achievementIcon'), icon: 'military_tech' })],
                              'achievement-icon'
                            )
                          }
                          aria-label={t('assetsE.enlargeNamed', { title: ach.title })}
                          className="block w-full h-full cursor-zoom-in"
                        >
                          <img src={ach.iconUrl} alt="" className="w-full h-full object-cover" />
                        </button>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <h4 className="text-sm font-black text-bone uppercase tracking-wider group-hover:text-secondary transition-colors">
                            {ach.title}
                          </h4>
                          {tierBadge(ach.tier)}
                          <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-sm text-ash-400">
                            {PLATFORM_LABELS[
                              ach.platforms.includes('walkman')
                                ? 'walkman'
                                : ach.platforms.includes('nokia')
                                  ? 'nokia'
                                  : 'global'
                            ]}
                          </span>
                          {ach.source === 'suggestion' && (
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-sm text-amber-400/80 bg-accent-10">
                              {t('achievements.badgeSuggestion')}
                            </span>
                          )}
                          {ach.enabled === false && (
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-sm text-red-400/80 bg-red-500/10">
                              {t('achievements.badgeDisabled')}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] font-mono text-ash-500 font-bold uppercase mt-1 tracking-wider">
                          ID: {ach.id}
                        </p>
                        <p className="flex flex-wrap items-center gap-1 mt-1.5 mb-2">
                          <MIcon name={ach.campaignIds === 'global' ? 'public' : 'map'} className="text-sm text-ash-500" />
                          {ach.campaignIds === 'global' ? (
                            <span className="text-[10px] text-ash-400">{t('scope.bindGlobal')}</span>
                          ) : ach.campaignIds.length === 0 ? (
                            <span className="text-[10px] text-amber-300/90">{t('scope.noneBound')}</span>
                          ) : (
                            bindingLabels(ach.campaignIds, campaigns).map((name) => (
                              <span
                                key={name}
                                className="text-[10px] text-primary/80 px-1.5 rounded-inset bg-accent-10"
                              >
                                {name}
                              </span>
                            ))
                          )}
                        </p>
                        {ach.description && (
                          <p className="text-xs text-ash-400 font-medium leading-relaxed">
                            {ach.description}
                          </p>
                        )}
                        <p className="text-xs text-ash-500 mt-2 leading-relaxed">
                          {ach.unlockCondition}
                        </p>
                        <p className="text-[10px] text-ash-700 mt-1 font-mono uppercase">
                          {t('achievements.ruleLabel')} {ach.rule.type}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-2 pt-2 border-t border-border-subtle">
                      <button
                        type="button"
                        onClick={() => openEdit(ach)}
                        disabled={!isRemote}
                        className="flex-1 text-[10px] font-black uppercase tracking-wider py-2 text-ash-400 hover:text-bone rounded-sm disabled:opacity-30"
                      >
                        {t('achievements.edit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => openDuplicate(ach)}
                        className="flex-1 text-[10px] font-black uppercase tracking-wider py-2 text-ash-400 hover:text-bone rounded-sm"
                      >
                        {t('achievements.duplicate')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleEnabled(ach)}
                        disabled={!isRemote}
                        className="flex-1 text-[10px] font-black uppercase tracking-wider py-2 text-ash-400 hover:text-amber-300 rounded-sm disabled:opacity-30"
                      >
                        {ach.enabled === false
                          ? t('achievements.enable')
                          : t('achievements.disable')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(ach)}
                        disabled={!isRemote}
                        className="text-[10px] font-black uppercase tracking-wider px-3 py-2 text-red-400/70 hover:text-red-300 rounded-sm disabled:opacity-30 bg-red-500/10"
                      >
                        {t('achievements.delete')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {achievementEditor.editor}
    </section>
  );
}
