import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { db } from '../../../lib/firebase';
import {
  collection,
  getDocs,
} from 'firebase/firestore';
import { Campaign } from '../../../data/campaigns';
import { Group, CharacterData, MasterAccount } from '../../../types/player';
import { intelRegistry } from '../../../data/intel_registry';
import { intelService } from '../../../services/IntelService';
import { useModal } from '../ConfirmModal';
import RetroSpinner from '../../../components/player/RetroSpinner';
import IntelDistributionDrawer from '../IntelDistributionDrawer';
import { useRemoteIntelAssets } from '../../hooks/useRemoteIntelAssets';
import { intelTitleLabel } from '../../lib/entityLabels';
import MIcon from '../MIcon';
import type { MediaAsset } from '../../../types/media';
import type { AssetPreview } from '../assets/types';
import { previewFromIntel, previewFromMediaAsset } from '../assets/previews';
import AssetThumb from '../assets/AssetThumb';
import AssetCover from '../assets/AssetCover';
import AssetViewToggle, { useAssetView } from '../assets/AssetViewToggle';
import { useAssetLightbox } from '../assets/AssetLightbox';

interface MissionInventoryTabProps {
  campaign: Campaign;
  groups: Group[];
  allCharacters: { account: MasterAccount; character: CharacterData }[];
}

export default function MissionInventoryTab({
  campaign,
  groups,
  allCharacters,
}: MissionInventoryTabProps) {
  const { t } = useTranslation('admin');
  const [loading, setLoading] = useState(true);
  const [characterInventories, setCharacterInventories] = useState<
    Record<string, { id: string; unlockedAt: unknown }[]>
  >({});
  const [showGrantModal, setShowGrantModal] = useState<{ charId: string; uid: string } | null>(
    null
  );
  const [view, setView] = useAssetView('mission-inventory');
  const { openAsset, lightbox } = useAssetLightbox();
  const [showBroadcast, setShowBroadcast] = useState(false);

  const campaignCharacters = useMemo(() => {
    return allCharacters.filter(({ character }) => {
      if (character.campaignId === campaign.id) return true;
      return groups.some(
        (g) =>
          g.campaignId === campaign.id &&
          g.characterSlots?.some((slot) => slot.characterId === character.id)
      );
    });
  }, [allCharacters, groups, campaign.id]);

  const loadInventories = async () => {
    setLoading(true);

    try {
      const results = await Promise.all(
        campaignCharacters.map(async (item) => {
          try {
            const intelSnap = await getDocs(
              collection(db, 'users', item.account.uid, 'characters', item.character.id, 'intel')
            );
            const items = intelSnap.docs
              .map((d) => ({
                id: d.id,
                unlockedAt: d.data().unlockedAt,
                campaignId: d.data().campaignId,
              }))
              .filter((t) => !t.campaignId || t.campaignId === campaign.id);

            return { key: `${item.account.uid}_${item.character.id}`, items };
          } catch (err) {
            console.error('Error loading inventory for char', item.character.id, err);
            return { key: `${item.account.uid}_${item.character.id}`, items: [] };
          }
        })
      );

      const inventories: Record<string, { id: string; unlockedAt: unknown }[]> = {};
      results.forEach((res) => {
        inventories[res.key] = res.items;
      });

      setCharacterInventories(inventories);
    } catch (err) {
      console.error('Critical error in bulk loading inventories:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInventories();
  }, [campaign.id, campaignCharacters]);

  const remoteAssets = useRemoteIntelAssets(
    Object.values(characterInventories).flatMap((items) => items.map((i) => i.id))
  );

  const { showConfirm, modal } = useModal();

  const handleExecuteBulk = async (selectedIds: Set<string>) => {
    if (!showGrantModal) return;
    await intelService.grantIntel(
      [{ uid: showGrantModal.uid, characterId: showGrantModal.charId }],
      [...selectedIds],
      { campaignId: campaign.id }
    );
  };

  const remoteTitleSources = useMemo(
    () => Object.values(remoteAssets).map((a) => ({ id: a.id, title: a.metadata?.title, ...a })),
    [remoteAssets]
  );

  /** Prévia do item do inventário: catálogo local, mídia remota ou, na falta dos dois, um marcador. */
  const previewOf = (intelId: string): AssetPreview => {
    const intel = intelRegistry.get(intelId);
    if (intel) return previewFromIntel(intel);
    const asset = remoteAssets[intelId];
    if (asset) return previewFromMediaAsset(asset);
    return {
      id: intelId,
      title: intelTitleLabel(intelId, remoteTitleSources),
      kind: 'file',
      icon: 'description',
      typeLabel: t('entity.intelUnknown'),
    };
  };

  const handleRevokeIntel = async (uid: string, charId: string, intelId: string) => {
    const ok = await showConfirm(
      t('missions.inventory.revokeTitle'),
      t('missions.inventory.revokeBodyNamed', { title: previewOf(intelId).title }),
      t('jukebox.removeAction')
    );
    if (!ok) return;
    try {
      await intelService.revokeIntel(uid, charId, intelId);
      await loadInventories();
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 opacity-50">
        <RetroSpinner />
        <p className="text-[10px] font-display font-bold text-primary uppercase tracking-wider mt-4 animate-led">
          {t('missions.inventory.loading')}
        </p>
      </div>
    );
  }

  return (
    <>
      {modal}
      {lightbox}
      <div className="space-y-8">
        {campaignCharacters.length > 0 && (
          <div className="flex justify-end">
            <AssetViewToggle value={view} onChange={setView} />
          </div>
        )}
        {campaignCharacters.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-black/30 p-5 rounded-sm">
            <div className="min-w-0">
              <h4 className="text-[11px] font-display font-bold uppercase tracking-[0.1em] text-primary">
                {t('missions.inventory.broadcastTitle')}
              </h4>
              <p className="text-[11px] text-ash-400 leading-relaxed mt-1">
                {t('missions.inventory.broadcastBody', { n: campaignCharacters.length })}
              </p>
            </div>
            <button type="button" onClick={() => setShowBroadcast(true)} className="lmb-btn lmb-btn-primary shrink-0">
              <MIcon name="cast" className="text-base" />
              {t('missions.inventory.broadcastAction')}
            </button>
          </div>
        )}

        {campaignCharacters.length === 0 && (
          <div className="py-24 text-center rounded-sm flex flex-col items-center">
            <MIcon name="person_off" className="text-5xl text-ash-700 mb-4" />
            <p className="text-[11px] font-display font-bold uppercase tracking-wider text-ash-500">
              {t('missions.inventory.noAgents')}
            </p>
            <p className="text-[10px] text-ash-500 mt-2 uppercase tracking-wider">
              {t('missions.inventory.noAgentsHint')}
            </p>
          </div>
        )}

        {campaignCharacters.map(({ account, character }) => {
          const compositeKey = `${account.uid}_${character.id}`;
          const items = characterInventories[compositeKey] || [];
          return (
            <div
              key={compositeKey}
              className="bg-black/40 rounded-sm p-4 lg:p-6 group transition shadow-inner hover:bg-accent-10"
            >
              <div className="flex flex-wrap justify-between items-center gap-3 mb-6 border-b border-border-subtle pb-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className={`shrink-0 w-10 h-10 rounded-sm bg-black flex items-center justify-center font-black text-sm ${
                      character.agentStatus === 'vivo' ? 'text-phosphor-500' : 'text-red-500'
                    }`}
                  >
                    {(character.codinome || '?')[0].toUpperCase()}
                  </div>
                  <div>
                    <h4 className="font-display font-bold text-sm text-bone uppercase tracking-wider">
                      {character.codinome}
                    </h4>
                    <p className="text-[10px] font-mono font-bold text-ash-500 uppercase tracking-wider mt-0.5">
                      {t('missions.inventory.master')} {account.masterName || account.email}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-display font-bold text-primary/40 uppercase tracking-wider whitespace-nowrap bg-primary/5 px-3 py-1 rounded-sm">
                    {t('missions.inventory.items', { n: items.length })}
                  </span>
                  <button
                    onClick={() => setShowGrantModal({ charId: character.id, uid: account.uid })}
                    className="bg-primary/10 text-primary px-4 py-2 rounded-sm font-display font-bold text-[10px] tracking-wider uppercase hover:bg-primary hover:text-black transition active:translate-y-px glow-orange flex items-center gap-2"
                  >
                    <MIcon name="add" className="text-sm" /> {t('missions.inventory.grant')}
                  </button>
                </div>
              </div>

              <div
                className={
                  view === 'cover'
                    ? 'grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4'
                    : 'flex flex-col gap-2'
                }
              >
                {(() => {
                  const previews = items.map((item) => previewOf(item.id));
                  return previews.map((preview) => {
                    const revoke = (
                      <button
                        type="button"
                        onClick={() => handleRevokeIntel(account.uid, character.id, preview.id)}
                        aria-label={t('missions.inventory.revokeNamed', { title: preview.title })}
                        className="text-ash-500 hover:text-red-500 transition-colors bg-black/40 p-1 rounded-sm hover:bg-red-500/10 min-w-9 min-h-9 inline-flex items-center justify-center"
                      >
                        <MIcon name="close" className="text-sm" />
                      </button>
                    );
                    if (view === 'cover') {
                      return (
                        <AssetCover
                          key={preview.id}
                          preview={preview}
                          footer={<div className="flex justify-end">{revoke}</div>}
                          onOpen={() => openAsset(previews, preview.id)}
                        />
                      );
                    }
                    return (
                      <div
                        key={preview.id}
                        className="flex items-center gap-3 bg-surface-container-lowest p-2 rounded-sm transition hover:bg-accent-10"
                      >
                        <AssetThumb
                          preview={preview}
                          size="sm"
                          onOpen={() => openAsset(previews, preview.id)}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-display font-bold text-[10px] text-bone uppercase tracking-wider truncate">
                            {preview.title}
                          </p>
                          <p className="text-[10px] font-mono text-ash-500 uppercase mt-1 truncate">
                            {preview.detail || preview.typeLabel}
                          </p>
                        </div>
                        {revoke}
                      </div>
                    );
                  });
                })()}
                {items.length === 0 && (
                  <div className="col-span-full py-6 text-center rounded-sm">
                    <span className="text-[10px] font-display font-bold uppercase tracking-wider text-ash-500">
                      {t('missions.inventory.empty')}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showBroadcast && (
        <IntelDistributionDrawer
          broadcastMode
          campaignId={campaign.id}
          targets={campaignCharacters.map(({ account, character }) => ({
            uid: account.uid,
            characterId: character.id,
          }))}
          title={t('missions.video.title')}
          onClose={() => setShowBroadcast(false)}
          onSuccess={() => setShowBroadcast(false)}
        />
      )}

      {showGrantModal &&
        (() => {
          const char = allCharacters.find(
            (c) =>
              c.character.id === showGrantModal.charId && c.account.uid === showGrantModal.uid
          )?.character;
          if (!char) return null;
          const compositeKey = `${showGrantModal.uid}_${showGrantModal.charId}`;
          return (
            <IntelDistributionDrawer
              targets={[{ uid: showGrantModal.uid, characterId: showGrantModal.charId }]}
              character={char}
              campaignId={campaign.id}
              existingItemIds={new Set(characterInventories[compositeKey]?.map((t) => t.id) || [])}
              onClose={() => setShowGrantModal(null)}
              onSuccess={loadInventories}
              onExecuteGrant={handleExecuteBulk}
            />
          );
        })()}
    </>
  );
}
