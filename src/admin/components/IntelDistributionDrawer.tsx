import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'motion/react';
import { intelService, type IntelGrantTarget } from '../../services/IntelService';
import { activityLogger } from '../../services/ActivityLogger';
import { getDoc, doc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { CharacterData } from '../../types/player';
import type { IntelItem } from '../../types/intel';
import Screw from '../../components/player/Screw';
import OverlayPortal from './OverlayPortal';
import { ADMIN_SPRING, overlayFade } from '../lib/motion';
import {
  INTEL_FILTER_TAB_LABELS,
  intelTypeFromFilterTab,
  intelTypeIcon,
  type IntelFilterTab,
} from '../lib/intelDisplay';
import MIcon from './MIcon';

/**
 * Recibo de uma entrega ao vivo: só os pares que ainda não tinham o item,
 * para que "Desfazer" nunca revogue algo que o agente já possuía.
 */
export interface DeliveryReceipt {
  kind: 'intel' | 'achievement';
  /** `docId` é o id do documento na subcoleção `intel` ou `achievements`. */
  ids: { uid: string; characterId: string; docId: string }[];
}

export interface IntelDistributionDrawerProps {
  onClose: () => void;
  onSuccess: (receipt?: DeliveryReceipt) => void;
  title?: string;
  character?: CharacterData;
  targets?: IntelGrantTarget[];
  uid?: string;
  existingItemIds?: Set<string>;
  campaignId?: string;
  aliveOnly?: boolean;
  agentStatusByKey?: Record<string, string>;
  /** Quando true, permite transmitir um único vídeo aos alvos (Nokia). */
  broadcastMode?: boolean;
  onExecuteGrant?: (selectedIds: Set<string>) => Promise<void>;
}

export default function IntelDistributionDrawer({
  onClose,
  onSuccess,
  title,
  character,
  targets: targetsProp,
  uid,
  existingItemIds = new Set(),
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
  const [feedback, setFeedback] = useState<string | null>(null);
  const [allIntelItems, setAllIntelItems] = useState<IntelItem[]>([]);
  const [grantIntelOnBroadcast, setGrantIntelOnBroadcast] = useState(true);
  const [visible, setVisible] = useState(true);

  const requestClose = () => {
    if (loading) return;
    setVisible(false);
  };

  const targets = useMemo<IntelGrantTarget[]>(() => {
    if (targetsProp?.length) return targetsProp;
    if (uid && character) return [{ uid, characterId: character.id }];
    return [];
  }, [targetsProp, uid, character]);

  useEffect(() => {
    const unsub = intelService.subscribeToIntelRegistry(setAllIntelItems);
    return unsub;
  }, []);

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
    const q = addSearch.toLowerCase();
    return items.filter(
      (i) =>
        (i.title || '').toLowerCase().includes(q) ||
        (i.id || '').toLowerCase().includes(q)
    );
  }, [allIntelItems, addSearch, addTab, broadcastMode, campaignId]);

  const executeGrant = async () => {
    if (selectedToAdd.size === 0 || targets.length === 0) return;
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
        setFeedback(t('intel.dist.broadcastSent', { n: targets.length }));
      } else if (onExecuteGrant) {
        await onExecuteGrant(selectedToAdd);
        setFeedback(t('intel.dist.linked', { n: selectedToAdd.size }));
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
        setFeedback(t('intel.dist.linked', { n: selectedToAdd.size }));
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
      setFeedback(t('intel.dist.error'));
    } finally {
      setLoading(false);
    }
  };

  const toggleSelect = (id: string, alreadyHas: boolean) => {
    if (alreadyHas) return;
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

  const filterTabs: IntelFilterTab[] = broadcastMode
    ? ['video']
    : ['all', 'audio', 'video', 'visual', 'text', 'meta'];

  const actionLabel = broadcastMode
    ? loading
      ? t('intel.dist.transmitting')
      : t('intel.dist.transmitVideo')
    : loading
      ? t('intel.dist.syncing')
      : t('intel.dist.grant');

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
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={ADMIN_SPRING}
              className="bg-surface-container-low border-l border-seam w-full max-w-2xl shadow-panel flex flex-col h-full relative overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
          <Screw className="top-4 left-4" />
          <Screw className="top-4 right-4 -rotate-90" />
          <Screw className="bottom-4 left-4 -rotate-90" />
          <Screw className="bottom-4 right-4" />
          <div className="noise-overlay" />
          <div className="scanlines" />

          <div className="p-8 border-b-4 border-seam bg-black/40 relative z-10 flex justify-between items-center">
            <div>
              <h3 className="font-black text-xl text-bone uppercase tracking-wider">
                {title || (broadcastMode ? t('intel.dist.videoTitle') : t('intel.dist.title'))}
              </h3>
              {character && (
                <p className="text-[10px] text-ash-500 font-bold uppercase tracking-wider mt-1">
                  {t('intel.dist.target')} <span className="text-primary">{character.codinome}</span>
                </p>
              )}
              {!character && targets.length > 0 && (
                <p className="text-[10px] text-ash-500 font-bold uppercase tracking-wider mt-1">
                  {t('intel.dist.destinations')} <span className="text-primary">{targets.length}</span> {t('intel.dist.agentsSuffix')}
                </p>
              )}
            </div>
            <button
              onClick={requestClose}
              className="p-2 text-ash-500 hover:text-bone transition rounded-sm"
            ><MIcon name="close" /></button>
          </div>

          {!broadcastMode && (
            <div className="flex border-b-2 border-seam bg-black/20 relative z-10 shrink-0 overflow-x-auto">
              {filterTabs.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setAddTab(tab)}
                  className={`flex-1 min-w-[72px] py-4 text-[10px] font-black uppercase tracking-[0.15em] transition ${
                    addTab === tab
                      ? 'text-primary bg-primary/10 border-b-2 border-primary'
                      : 'text-ash-500 hover:text-ash-400'
                  }`}
                >
                  {INTEL_FILTER_TAB_LABELS[tab]}
                </button>
              ))}
            </div>
          )}

          <div className="p-6 border-b-2 border-seam bg-black/40 relative z-10 shrink-0">
            <div className="relative group">
              <MIcon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-ash-700 text-sm" />
              <input
                type="text"
                placeholder={t('intel.dist.search')}
                value={addSearch}
                onChange={(e) => setAddSearch(e.target.value)}
                className="w-full bg-black/60 text-[11px] font-bold uppercase px-12 py-4 text-bone outline-none focus:ring-1 focus:ring-primary transition rounded-sm placeholder:text-ash-800 tracking-wider"
              />
            </div>
          </div>

          {broadcastMode && (
            <div className="px-6 py-4 border-b border-seam bg-black/20 relative z-10">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={grantIntelOnBroadcast}
                  onChange={(e) => setGrantIntelOnBroadcast(e.target.checked)}
                  className="accent-primary"
                />
                <span className="text-[10px] text-ash-500 uppercase tracking-wider">
                  {t('intel.dist.autoUnlock')}
                </span>
              </label>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-black/10 relative z-10">
            <div className="grid grid-cols-1 gap-2">
              {filteredItems.map((item) => {
                const alreadyHas = existingItemIds.has(item.id);
                const isSelected = selectedToAdd.has(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={() => toggleSelect(item.id, alreadyHas)}
                    className={`flex items-center gap-4 px-5 py-4 transition rounded-sm ${
                      alreadyHas
                        ? 'opacity-30 grayscale cursor-not-allowed bg-[#111]'
                        : isSelected
                          ? 'bg-primary/10 cursor-pointer'
                          : 'bg-seam hover:bg-white/5 cursor-pointer group'
                    }`}
                  >
                    <MIcon name={intelTypeIcon(item.type)} className={`text-lg shrink-0 ${ isSelected ? 'text-primary' : 'text-ash-500 group-hover:text-ash-400' }`} />
                    <div
                      className={`w-6 h-6 rounded-sm flex items-center justify-center transition shrink-0 ${
                        isSelected
                          ? 'bg-primary shadow-[0_0_8px_rgba(255,140,0,0.4)]'
                          : 'bg-surface-container-highest'
                      }`}
                    >
                      {isSelected && (
                        <MIcon name="check" className="text-black text-xs font-black" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-[11px] font-black uppercase truncate ${
                          isSelected ? 'text-primary' : 'text-ash-300 group-hover:text-bone'
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="text-[10px] font-mono text-ash-500 font-bold uppercase tracking-wider mt-1">
                        {item.metadata?.chapter || item.metadata?.npc || item.type}
                      </p>
                    </div>
                    {alreadyHas && (
                      <span className="text-[10px] font-black uppercase bg-black/60 text-ash-500 px-3 py-1 rounded-sm">
                        {t('intel.dist.owned')}
                      </span>
                    )}
                  </div>
                );
              })}
              {filteredItems.length === 0 && (
                <div className="py-16 text-center text-ash-500 text-[10px] font-black uppercase tracking-wider">
                  {t('intel.dist.empty')}
                </div>
              )}
            </div>
          </div>

          <div className="p-8 border-t-4 border-seam flex flex-col sm:flex-row justify-between items-center bg-black/40 gap-6 relative z-10 shrink-0">
            <span className="text-[10px] font-black text-ash-500 uppercase tracking-wider">
              {broadcastMode
                ? selectedToAdd.size === 1
                  ? t('intel.dist.videoSelected')
                  : t('intel.dist.selectVideo')
                : t('intel.dist.selected', { n: selectedToAdd.size })}
            </span>
            <div className="flex gap-4 w-full sm:w-auto">
              <button
                onClick={requestClose}
                disabled={loading}
                className="flex-1 sm:flex-none px-6 py-4 text-[10px] font-black text-ash-500 hover:text-bone transition-colors uppercase tracking-wider disabled:opacity-50"
              >
                {t('intel.dist.cancel')}
              </button>
              <motion.button
                onClick={executeGrant}
                disabled={
                  selectedToAdd.size === 0 ||
                  loading ||
                  targets.length === 0 ||
                  (broadcastMode && selectedToAdd.size !== 1)
                }
                whileTap={{ scale: 0.97 }}
                animate={loading ? { scale: [1, 0.98, 1] } : { scale: 1 }}
                transition={loading ? { repeat: Infinity, duration: 0.8 } : ADMIN_SPRING}
                className="flex-2 sm:flex-none bg-primary text-black px-10 py-4 rounded-sm font-black text-[11px] uppercase tracking-wider hover:bg-primary-container transition disabled:opacity-20 glow-orange shadow-lg"
              >
                {actionLabel}
              </motion.button>
            </div>
          </div>

          {feedback && (
            <div className="absolute top-6 left-1/2 -translate-x-1/2 bg-black/90 px-6 py-3 rounded-full text-[10px] font-black text-phosphor-400 uppercase z-50 flex items-center gap-2 shadow-[0_0_15px_rgba(86,185,75,0.3)]">
              <MIcon name="check_circle" className="text-sm" />
              {feedback}
            </div>
          )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </OverlayPortal>
  );
}
