import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'motion/react';
import { intelService, type IntelGrantTarget } from '../../services/IntelService';
import { activityLogger } from '../../services/ActivityLogger';
import { getDoc, doc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { CharacterData } from '../../types/player';
import type { IntelItem } from '../../types/intel';
import type { MediaAsset } from '../../types/media';
import { mediaService } from '../../services/MediaService';
import Screw from '../../components/player/Screw';
import OverlayPortal from './OverlayPortal';
import { ADMIN_SPRING, overlayFade } from '../lib/motion';
import {
  INTEL_FILTER_TAB_LABELS,
  intelTypeFromFilterTab,
  type IntelFilterTab,
} from '../lib/intelDisplay';
import MIcon from './MIcon';
import type { AssetPreview } from './assets/types';
import { previewFromCatalog } from './assets/previews';
import AssetCover from './assets/AssetCover';
import AssetRow from './assets/AssetRow';
import AssetThumb from './assets/AssetThumb';
import AssetViewToggle, { useAssetView } from './assets/AssetViewToggle';
import { useAssetLightbox } from './assets/AssetLightbox';
import { useProgressiveList } from './assets/useProgressiveList';

/**
 * Recibo de uma entrega ao vivo: só os pares que ainda não tinham o item,
 * para que "Desfazer" nunca revogue algo que o agente já possuía.
 */
export interface DeliveryReceipt {
  kind: 'intel' | 'achievement';
  /** `docId` é o id do documento na subcoleção `intel` ou `achievements`. */
  ids: { uid: string; characterId: string; docId: string }[];
}

/** Destinatário com o nome do agente; sem `label`, a gaveta busca o codinome no perfil. */
export type IntelDeliveryTarget = IntelGrantTarget & { label?: string };

export interface IntelDistributionDrawerProps {
  onClose: () => void;
  onSuccess: (receipt?: DeliveryReceipt) => void;
  title?: string;
  character?: CharacterData;
  targets?: IntelDeliveryTarget[];
  uid?: string;
  /** Itens que todos os destinatários já têm: aparecem, mas não são enviados de novo. */
  existingItemIds?: Set<string>;
  /**
   * Quantos destinatários já têm cada item. Quem só parte tem continua enviável, com a
   * contagem à vista. Presente, vale no lugar de `existingItemIds`.
   */
  ownedCountById?: Record<string, number>;
  campaignId?: string;
  aliveOnly?: boolean;
  agentStatusByKey?: Record<string, string>;
  /** Quando true, permite transmitir um único vídeo aos alvos (Nokia). */
  broadcastMode?: boolean;
  onExecuteGrant?: (selectedIds: Set<string>) => Promise<void>;
}

const NO_ITEMS: ReadonlySet<string> = new Set();
const targetKey = (target: IntelGrantTarget) => `${target.uid}_${target.characterId}`;

/** Nomes para conferir antes de enviar: rótulo de quem abriu a gaveta ou o codinome do perfil. */
function useTargetNames(targets: IntelDeliveryTarget[], character: CharacterData | undefined): string[] {
  const [fetched, setFetched] = useState<Record<string, string>>({});
  const missing = character ? [] : targets.filter((target) => !target.label);
  const missingKey = missing.map(targetKey).join('|');

  useEffect(() => {
    if (missing.length === 0) return;
    let alive = true;
    void Promise.all(
      missing.map((target) =>
        getDoc(doc(db, 'users', target.uid, 'characters', target.characterId))
          .then((snap) => [targetKey(target), String(snap.data()?.codinome ?? '')] as const)
          .catch(() => [targetKey(target), ''] as const),
      ),
    ).then((entries) => {
      if (alive) setFetched(Object.fromEntries(entries));
    });
    return () => {
      alive = false;
    };
    // missing é refeito a cada render de quem chama; a chave diz se a lista mudou
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey]);

  if (character && targets.length === 1) return [character.codinome];
  return targets.map((target) => target.label || fetched[targetKey(target)] || '').filter(Boolean);
}

export default function IntelDistributionDrawer({
  onClose,
  onSuccess,
  title,
  character,
  targets: targetsProp,
  uid,
  existingItemIds = NO_ITEMS as Set<string>,
  ownedCountById,
  campaignId,
  aliveOnly,
  agentStatusByKey,
  broadcastMode = false,
  onExecuteGrant,
}: IntelDistributionDrawerProps) {
  const { t } = useTranslation('admin');
  const [addTab, setAddTab] = useState<IntelFilterTab>('all');
  const [addSearch, setAddSearch] = useState('');
  const [selectedToAdd, setSelectedToAdd] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [allIntelItems, setAllIntelItems] = useState<IntelItem[]>([]);
  const [mediaById, setMediaById] = useState<Map<string, MediaAsset>>(new Map());
  const [grantIntelOnBroadcast, setGrantIntelOnBroadcast] = useState(true);
  const [visible, setVisible] = useState(true);
  const [view, setView] = useAssetView('deliver', 'cover');

  const requestClose = () => {
    if (loading) return;
    setVisible(false);
  };

  const targets = useMemo<IntelDeliveryTarget[]>(() => {
    if (targetsProp?.length) return targetsProp;
    if (uid && character) return [{ uid, characterId: character.id }];
    return [];
  }, [targetsProp, uid, character]);

  useEffect(() => {
    const unsub = intelService.subscribeToIntelRegistry(setAllIntelItems);
    return unsub;
  }, []);

  // Tamanho do PDF e arquivo sem metadados só existem na biblioteca
  useEffect(() => mediaService.subscribeToMedia((assets) => setMediaById(new Map(assets.map((a) => [a.id, a])))), []);

  // Quem está fora de ação não recebe com `aliveOnly`, então também não entra na conferência
  const recipients = useMemo(
    () =>
      aliveOnly
        ? targets.filter((target) => {
            const status = agentStatusByKey?.[targetKey(target)];
            return status === undefined || status === 'vivo';
          })
        : targets,
    [targets, aliveOnly, agentStatusByKey],
  );
  const recipientNames = useTargetNames(recipients, character);
  const canSend = targets.length > 0 || Boolean(onExecuteGrant);

  const filteredItems = useMemo(() => {
    let items = allIntelItems;
    if (broadcastMode) {
      items = items.filter((i) => i.type === 'VIDEO');
      if (campaignId) {
        items = items.filter((i) => !i.campaignId || i.campaignId === campaignId);
      }
    } else {
      const typeFilter = intelTypeFromFilterTab(addTab);
      if (typeFilter) items = items.filter((i) => i.type === typeFilter);
    }
    const q = addSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        (i.title || '').toLowerCase().includes(q) ||
        (i.id || '').toLowerCase().includes(q) ||
        (i.metadata?.npc || '').toLowerCase().includes(q)
    );
  }, [allIntelItems, addSearch, addTab, broadcastMode, campaignId]);

  const previews = useMemo(
    () => filteredItems.map((item) => previewFromCatalog(item, mediaById.get(item.id))),
    [filteredItems, mediaById],
  );
  const selectedPreviews = useMemo(() => {
    const byId = new Map(allIntelItems.map((i) => [i.id, i]));
    return [...selectedToAdd].flatMap((id) => {
      const item = byId.get(id);
      return item ? [previewFromCatalog(item, mediaById.get(id))] : [];
    });
  }, [allIntelItems, mediaById, selectedToAdd]);
  const { visible: shown, sentinelRef } = useProgressiveList(previews, `${addTab}|${addSearch}|${view}`);

  const ownedBy = (id: string) => {
    if (ownedCountById) return ownedCountById[id] ?? 0;
    return existingItemIds.has(id) ? Math.max(targets.length, 1) : 0;
  };
  /** Todos já têm: nada a entregar. Na transmissão não vale, porque o vídeo toca de novo. */
  const isOwned = (id: string) => !broadcastMode && ownedBy(id) >= Math.max(targets.length, 1);

  const ownedLabel = (id: string) => {
    if (targets.length <= 1) return t('intel.dist.alreadyHas');
    const owned = ownedBy(id);
    return owned >= targets.length
      ? t('intel.dist.allHave')
      : t('intel.dist.someHave', { owned, total: targets.length });
  };

  const executeGrant = async () => {
    if (selectedToAdd.size === 0 || !canSend) return;
    setLoading(true);
    setFeedback(null);
    let receipt: DeliveryReceipt | undefined;
    try {
      if (broadcastMode && selectedToAdd.size === 1) {
        const intelId = [...selectedToAdd][0];
        await intelService.broadcastVideo(targets, intelId, {
          grantIntel: grantIntelOnBroadcast,
          campaignId,
        });
        activityLogger.logAdmin(
          'mestre',
          'video_broadcast',
          `Transmitiu vídeo ${intelId} para ${targets.length} agente(s)`,
          { intelId, campaignId, targets: targets.length }
        );
        setFeedback({ ok: true, text: t('intel.dist.broadcastSent', { n: targets.length }) });
      } else if (onExecuteGrant) {
        await onExecuteGrant(selectedToAdd);
        setFeedback({ ok: true, text: t('intel.dist.linked', { n: selectedToAdd.size }) });
      } else {
        // Antes de conceder: quais pares ainda não têm o item (base do "Desfazer")
        try {
          const pairs = targets.flatMap((tg) =>
            [...selectedToAdd].map((docId) => ({ uid: tg.uid, characterId: tg.characterId, docId })),
          );
          const exists = await Promise.all(
            pairs.map((p) =>
              getDoc(doc(db, 'users', p.uid, 'characters', p.characterId, 'intel', p.docId))
                .then((snap) => snap.exists())
                .catch(() => true),
            ),
          );
          receipt = { kind: 'intel', ids: pairs.filter((_, i) => !exists[i]) };
        } catch {
          receipt = undefined;
        }
        await intelService.grantIntel(targets, [...selectedToAdd], {
          campaignId,
          aliveOnly,
          agentStatusByKey,
        });
        setFeedback({ ok: true, text: t('intel.dist.linked', { n: selectedToAdd.size }) });
        if (character) {
          activityLogger.logAdmin(
            'mestre',
            'inventory_add',
            `Adicionou ${selectedToAdd.size} itens para ${character.codinome}`,
            { uid: targets[0]?.uid, charId: character.id, items: [...selectedToAdd] }
          );
        }
      }
      setSelectedToAdd(new Set());
      setTimeout(() => {
        onSuccess(receipt);
        onClose();
      }, 1000);
    } catch {
      setFeedback({ ok: false, text: t('intel.dist.error') });
    } finally {
      setLoading(false);
    }
  };

  const toggleSelect = (id: string) => {
    if (loading || (isOwned(id) && !selectedToAdd.has(id))) return;
    setSelectedToAdd((prev) => {
      const next = new Set(prev);
      if (broadcastMode) {
        return next.has(id) ? new Set() : new Set([id]);
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const { openAsset, lightbox } = useAssetLightbox({
    action: ({ id }) => {
      const selected = selectedToAdd.has(id);
      if (isOwned(id) && !selected) return <OwnedChip>{ownedLabel(id)}</OwnedChip>;
      return (
        <button
          type="button"
          aria-pressed={selected}
          onClick={() => toggleSelect(id)}
          className={`lmb-btn shrink-0 ${selected ? 'lmb-btn-solid' : 'lmb-btn-primary'}`}
        >
          {selected && <MIcon name="check" className="text-base" />}
          {t(selected ? 'intel.dist.marked' : 'intel.dist.mark')}
        </button>
      );
    },
  });

  const badgeFor = (preview: AssetPreview) => {
    if (ownedBy(preview.id) > 0) return <OwnedChip>{ownedLabel(preview.id)}</OwnedChip>;
    return null;
  };

  const filterTabs: IntelFilterTab[] = ['all', 'audio', 'video', 'visual', 'text', 'meta'];
  const count = selectedToAdd.size;
  const heading = title || (broadcastMode ? t('intel.dist.videoTitle') : t('intel.dist.title'));
  const actionLabel = broadcastMode
    ? loading
      ? t('intel.dist.transmitting')
      : t('intel.dist.transmitVideo')
    : loading
      ? t('intel.dist.syncing')
      : count > 0
        ? t('intel.dist.send', { count })
        : t('intel.dist.sendIdle');

  return (
    <OverlayPortal open onClose={loading ? undefined : requestClose}>
      <AnimatePresence onExitComplete={() => { if (!visible) onClose(); }}>
        {visible && (
          <motion.div
            key="intel-dist-backdrop"
            variants={overlayFade}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-[300] flex justify-end bg-surface-scrim"
            onClick={() => {
              if (!loading) requestClose();
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={heading}
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={ADMIN_SPRING}
              className={`bg-surface-container-low w-full shadow-panel flex flex-col h-full relative overflow-hidden ${
                view === 'cover' ? 'max-w-4xl' : 'max-w-2xl'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <Screw className="top-4 left-4" />
              <div className="noise-overlay" />
              <div className="scanlines" />

              <div className="relative z-10 flex shrink-0 items-center justify-between gap-3 bg-black/40 py-3 pl-10 pr-3 sm:py-4 sm:pl-12 sm:pr-4">
                <h3 className="text-display min-w-0 truncate text-lg text-bone">{heading}</h3>
                <button
                  type="button"
                  onClick={requestClose}
                  disabled={loading}
                  aria-label={t('common.close')}
                  className="lmb-btn lmb-btn-ghost lmb-btn-icon shrink-0 text-lg"
                ><MIcon name="close" /></button>
              </div>

              {!broadcastMode && (
                <div
                  role="group"
                  aria-label={t('intel.dist.filterLabel')}
                  className="no-scrollbar relative z-10 flex shrink-0 overflow-x-auto border-b border-seam bg-black/20"
                >
                  {filterTabs.map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      aria-pressed={addTab === tab}
                      onClick={() => setAddTab(tab)}
                      className={`h-11 min-w-[72px] flex-1 px-3 font-display text-[11px] font-bold uppercase tracking-[0.1em] transition-colors focus-visible:-outline-offset-2! ${
                        addTab === tab
                          ? 'bg-accent-10 text-primary shadow-[inset_0_-2px_0_0_var(--color-accent)]'
                          : 'text-ash-500 hover:bg-white/5 hover:text-bone'
                      }`}
                    >
                      {INTEL_FILTER_TAB_LABELS[tab]}
                    </button>
                  ))}
                </div>
              )}

              <div className="relative z-10 flex shrink-0 items-center gap-3 border-b border-seam px-3 py-3 sm:px-4">
                <div className="relative min-w-0 flex-1">
                  <MIcon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base text-ash-500" />
                  <input
                    type="search"
                    aria-label={t('intel.dist.searchLabel')}
                    placeholder={t('intel.dist.searchLabel')}
                    value={addSearch}
                    onChange={(e) => setAddSearch(e.target.value)}
                    className="lmb-field pl-10"
                  />
                </div>
                <AssetViewToggle value={view} onChange={setView} />
              </div>

              {broadcastMode && (
                <label className="relative z-10 flex min-h-11 shrink-0 cursor-pointer items-center gap-3 border-b border-seam px-4 py-2.5">
                  <input
                    type="checkbox"
                    checked={grantIntelOnBroadcast}
                    onChange={(e) => setGrantIntelOnBroadcast(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span className="text-[13px] text-ash-300">{t('intel.dist.autoUnlock')}</span>
                </label>
              )}

              <div className="custom-scrollbar relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain bg-black/10 p-3 sm:p-4">
                {view === 'cover' ? (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                    {shown.map((preview) => (
                      <AssetCover
                        key={preview.id}
                        preview={preview}
                        selected={selectedToAdd.has(preview.id)}
                        disabled={isOwned(preview.id) && !selectedToAdd.has(preview.id)}
                        badge={badgeFor(preview)}
                        onSelect={() => toggleSelect(preview.id)}
                        onOpen={() => openAsset(previews, preview.id)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {shown.map((preview) => (
                      <AssetRow
                        key={preview.id}
                        preview={preview}
                        selected={selectedToAdd.has(preview.id)}
                        disabled={isOwned(preview.id) && !selectedToAdd.has(preview.id)}
                        single={broadcastMode}
                        badge={badgeFor(preview)}
                        onSelect={() => toggleSelect(preview.id)}
                        onOpen={() => openAsset(previews, preview.id)}
                      />
                    ))}
                  </div>
                )}
                <div ref={sentinelRef} aria-hidden />
                {previews.length === 0 && (
                  <p className="py-16 text-center text-[13px] text-ash-400">
                    {t(addSearch.trim() ? 'intel.dist.emptySearch' : 'intel.dist.empty')}
                  </p>
                )}
              </div>

              <div className="relative z-10 shrink-0 border-t border-seam bg-surface-raised">
                {selectedPreviews.length > 0 && (
                  <ul aria-label={t('bulk.selected', { count })} className="custom-scrollbar flex gap-2 overflow-x-auto px-3 pt-3 sm:px-4">
                    {selectedPreviews.map((preview) => (
                      <li key={preview.id} className="flex w-44 shrink-0 items-center gap-2 rounded-control bg-surface-container p-1">
                        <AssetThumb preview={preview} size="md" onOpen={() => openAsset(selectedPreviews, preview.id)} />
                        <span title={preview.title} className="line-clamp-2 min-w-0 flex-1 text-[12px] leading-tight text-bone wrap-anywhere">
                          {preview.title}
                        </span>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => toggleSelect(preview.id)}
                          aria-label={t('intel.dist.unmarkName', { name: preview.title })}
                          title={t('intel.dist.unmark')}
                          className="flex h-11 w-8 shrink-0 items-center justify-center rounded-control text-base text-ash-400 transition-colors hover:bg-white/5 hover:text-bone"
                        >
                          <MIcon name="close" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                  <div className="min-w-0 text-[13px] leading-snug" aria-live="polite">
                    {recipients.length > 0 && (
                      <p className="line-clamp-2 text-ash-400" title={recipientNames.join(', ')}>
                        {t('intel.dist.to')}{' '}
                        <span className="font-semibold text-bone">
                          {recipientNames.length === recipients.length
                            ? recipientNames.join(', ')
                            : t('intel.dist.agents', { count: recipients.length })}
                        </span>
                      </p>
                    )}
                    <p className="text-ash-500">
                      {count > 0 ? t('bulk.selected', { count }) : t(broadcastMode ? 'intel.dist.pickVideo' : 'intel.dist.pickItems')}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={requestClose} disabled={loading} className="lmb-btn lmb-btn-ghost flex-1 sm:flex-none">
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void executeGrant()}
                      disabled={count === 0 || loading || !canSend || (broadcastMode && count !== 1)}
                      className="lmb-btn lmb-btn-solid flex-2 sm:flex-none"
                    >
                      {loading && <MIcon name="progress_activity" className="text-base motion-safe:animate-spin" />}
                      {actionLabel}
                    </button>
                  </div>
                </div>
              </div>

              {feedback && (
                <div
                  role="status"
                  className={`absolute left-1/2 top-16 z-50 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-control bg-black/90 px-4 py-2.5 text-[13px] font-semibold shadow-panel ${
                    feedback.ok ? 'text-phosphor-400' : 'text-red-300'
                  }`}
                >
                  <MIcon name={feedback.ok ? 'check_circle' : 'error'} className="text-base" />
                  {feedback.text}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {lightbox}
    </OverlayPortal>
  );
}

function OwnedChip({ children }: { children: React.ReactNode }) {
  return (
    <span
      className="line-clamp-2 rounded-inset bg-black/75 px-1.5 py-1 text-left text-[11px] font-semibold leading-tight text-bone"
      title={typeof children === 'string' ? children : undefined}
    >
      {children}
    </span>
  );
}
