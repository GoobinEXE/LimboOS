import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CharacterData, Group } from '../../types/player';
import { userService } from '../../services/UserService';
import { groupService } from '../../services/GroupService';
import { activityLogger } from '../../services/ActivityLogger';
import { resolveCampaignPlatform } from '../../data/campaigns';
import { useAchievementCatalog } from '../../hooks/useAchievementCatalog';
import IntelDistributionDrawer, { type DeliveryReceipt, type IntelDeliveryTarget } from './IntelDistributionDrawer';
import { achievementGrantDocId } from '../../services/AchievementManager';
import { collection, getDoc, getDocs, doc } from 'firebase/firestore';
import { db } from '../../lib/firebase';

export type { DeliveryReceipt };
import SmsDistributionDrawer, { type SmsTarget } from './SmsDistributionDrawer';
import DeliverShell from './DeliverShell';
import PushDeliverDrawer from './PushDeliverDrawer';
import { useToast } from './ToastProvider';
import { ACHIEVEMENT_TIER_LABELS } from '../lib/achievementLabels';
import MIcon from './MIcon';
import type { AssetPreview } from './assets/types';
import { previewFromImage } from './assets/previews';
import AssetCover from './assets/AssetCover';
import AssetRow from './assets/AssetRow';
import AssetThumb from './assets/AssetThumb';
import AssetViewToggle, { useAssetView } from './assets/AssetViewToggle';
import { useAssetLightbox } from './assets/AssetLightbox';
import { useProgressiveList } from './assets/useProgressiveList';

export type LiveDeliverKind = 'intel' | 'achievements' | 'sms' | 'video' | 'push';

export interface LiveDeliverTarget {
  uid: string;
  characterId: string;
  character: CharacterData;
  label: string;
}

interface LiveDeliverDrawerProps {
  kind: LiveDeliverKind;
  targets: LiveDeliverTarget[];
  /** Missão da sessão (ou dos alvos): filtra os NPCs da distribuição de SMS. */
  missionId?: string | null;
  /** Esquadrão da sessão ativa: alvo opcional do push. */
  groupId?: string | null;
  onClose: () => void;
  onSuccess: (receipt?: DeliveryReceipt) => void;
}

/**
 * Shell de entrega ao vivo: Intel | Conquistas | SMS | Vídeo para alvos online.
 */
export default function LiveDeliverDrawer({
  kind,
  targets,
  missionId,
  groupId,
  onClose,
  onSuccess,
}: LiveDeliverDrawerProps) {
  const { t } = useTranslation('admin');
  const kindLabels: Record<LiveDeliverKind, string> = {
    intel: t('deliver.kind.intel'),
    achievements: t('deliver.kind.achievements'),
    sms: t('deliver.kind.sms'),
    video: t('deliver.kind.video'),
    push: t('deliver.kind.push'),
  };
  if (kind === 'push') {
    return (
      <PushDeliverDrawer targets={targets} missionId={missionId} groupId={groupId} onClose={onClose} onSuccess={onSuccess} />
    );
  }
  if (kind === 'intel' || kind === 'video') {
    return (
      <LiveIntelDeliver
        title={kindLabels[kind]}
        targets={targets}
        broadcastMode={kind === 'video'}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    );
  }

  if (kind === 'achievements') {
    return (
      <AchievementDeliverPane
        targets={targets}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    );
  }

  return <LiveSmsDeliver targets={targets} missionId={missionId} onClose={onClose} onSuccess={onSuccess} />;
}

/** Intel e vídeo ao vivo: leva os nomes dos alvos e quantos deles já têm cada item. */
function LiveIntelDeliver({
  title,
  targets,
  broadcastMode,
  onClose,
  onSuccess,
}: {
  title: string;
  targets: LiveDeliverTarget[];
  broadcastMode: boolean;
  onClose: () => void;
  onSuccess: (receipt?: DeliveryReceipt) => void;
}) {
  const [ownedCountById, setOwnedCountById] = useState<Record<string, number>>({});
  const grantTargets = useMemo<IntelDeliveryTarget[]>(
    () =>
      targets.map((target) => ({
        uid: target.uid,
        characterId: target.characterId,
        label: target.character.codinome || target.label,
      })),
    [targets],
  );
  const targetsKey = targets.map((target) => `${target.uid}_${target.characterId}`).join('|');

  useEffect(() => {
    if (broadcastMode) return;
    let alive = true;
    // Leitura negada ou sem rede conta como "não tem": o item continua enviável
    void Promise.all(
      targets.map((target) =>
        getDocs(collection(db, 'users', target.uid, 'characters', target.characterId, 'intel'))
          .then((snap) => snap.docs.map((d) => d.id))
          .catch(() => [] as string[]),
      ),
    ).then((lists) => {
      if (!alive) return;
      const counts: Record<string, number> = {};
      for (const id of lists.flat()) counts[id] = (counts[id] ?? 0) + 1;
      setOwnedCountById(counts);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetsKey, broadcastMode]);

  return (
    <IntelDistributionDrawer
      onClose={onClose}
      onSuccess={onSuccess}
      title={title}
      targets={grantTargets}
      ownedCountById={ownedCountById}
      broadcastMode={broadcastMode}
    />
  );
}

function AchievementDeliverPane({
  targets,
  onClose,
  onSuccess,
}: {
  targets: LiveDeliverTarget[];
  onClose: () => void;
  onSuccess: (receipt?: DeliveryReceipt) => void;
}) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const { achievements } = useAchievementCatalog();
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useAssetView('deliver-achievements');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return achievements;
    return achievements.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        (a.description || '').toLowerCase().includes(q)
    );
  }, [search, achievements]);
  const previewById = useMemo(
    () =>
      new Map<string, AssetPreview>(
        achievements.map((a) => [
          a.id,
          {
            ...previewFromImage({
              id: a.id,
              title: a.title,
              url: a.icon,
              typeLabel: ACHIEVEMENT_TIER_LABELS[a.tier],
              icon: 'military_tech',
            }),
            detail: a.description || undefined,
            description: a.description || undefined,
          },
        ]),
      ),
    [achievements],
  );
  const previews = useMemo(
    () => filtered.flatMap((a) => previewById.get(a.id) ?? []),
    [filtered, previewById],
  );
  // Do catálogo inteiro: a busca pode esconder da lista a conquista já marcada
  const picked = selectedId ? previewById.get(selectedId) : undefined;
  const { visible: shown, sentinelRef } = useProgressiveList(previews, `${search}|${view}`);
  const select = (id: string) => !loading && setSelectedId((cur) => (cur === id ? null : id));
  const { openAsset, lightbox } = useAssetLightbox({
    action: ({ id }) => {
      const selected = selectedId === id;
      return (
        <button
          type="button"
          aria-pressed={selected}
          onClick={() => select(id)}
          className={`lmb-btn shrink-0 ${selected ? 'lmb-btn-solid' : 'lmb-btn-primary'}`}
        >
          {selected && <MIcon name="check" className="text-base" />}
          {t(selected ? 'intel.dist.marked' : 'intel.dist.mark')}
        </button>
      );
    },
  });

  const handleGrant = async () => {
    if (!selectedId || targets.length === 0) return;
    setLoading(true);
    const receipt: DeliveryReceipt = { kind: 'achievement', ids: [] };
    try {
      for (const target of targets) {
        const campaignId = target.character.campaignId || 'unscoped';
        const platform = resolveCampaignPlatform(target.character.campaignId);
        // Só entra no recibo quem ainda não tinha a conquista (o desfazer não revoga o que já era do agente)
        // Mesmo id que grantUserAchievement grava (id com "__" já é id de concessão)
        const docId = selectedId.includes('__') ? selectedId : achievementGrantDocId(selectedId, campaignId);
        const already = await getDoc(
          doc(db, 'users', target.uid, 'characters', target.characterId, 'achievements', docId),
        )
          .then((snap) => snap.exists())
          .catch(() => true);
        if (!already) receipt.ids.push({ uid: target.uid, characterId: target.characterId, docId });
        await userService.grantUserAchievement(target.uid, target.characterId, selectedId, {
          campaignId,
          platform,
        });
      }
      activityLogger.logAdmin(
        'mestre',
        'achievement_grant_live',
        `Outorgou ${selectedId} para ${targets.length} agente(s) ao vivo`,
        { achievementId: selectedId, count: targets.length }
      );
      toast.success(t('deliver.toast.achievementOk', { n: targets.length }));
      onSuccess(receipt);
      onClose();
    } catch (err) {
      console.error(err);
      toast.error(t('deliver.toast.achievementFail'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <DeliverShell title={t('deliver.kind.achievements')} targets={targets} onClose={loading ? undefined : onClose}>
      <div className="flex items-center gap-3 border-b border-border-subtle px-4 py-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={t('deliver.searchAchievementLabel')}
          placeholder={t('deliver.searchAchievementLabel')}
          className="lmb-field min-w-0 flex-1"
        />
        <AssetViewToggle value={view} onChange={setView} />
      </div>
      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
        {view === 'cover' ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {shown.map((preview) => (
              <AssetCover
                key={preview.id}
                preview={preview}
                selected={selectedId === preview.id}
                onSelect={() => select(preview.id)}
                onOpen={() => openAsset(previews, preview.id)}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {shown.map((preview) => (
              <AssetRow
                key={preview.id}
                single
                preview={preview}
                selected={selectedId === preview.id}
                onSelect={() => select(preview.id)}
                onOpen={() => openAsset(previews, preview.id)}
              />
            ))}
          </div>
        )}
        <div ref={sentinelRef} aria-hidden />
        {filtered.length === 0 && (
          <p className="p-12 text-center text-[13px] text-ash-400">{t('live.deliver.noAchievements')}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle bg-surface-raised p-3 sm:px-4">
        {picked && (
          <div className="flex min-w-0 basis-full items-center gap-2.5 sm:flex-1 sm:basis-0">
            <AssetThumb preview={picked} size="sm" onOpen={() => openAsset([picked], picked.id)} />
            <p title={picked.title} className="truncate text-[13px] font-semibold text-bone">{picked.title}</p>
          </div>
        )}
        <button type="button" disabled={loading} onClick={onClose} className="lmb-btn lmb-btn-ghost flex-1 sm:flex-none">
          {t('common.cancel')}
        </button>
        <button
          type="button"
          disabled={loading || !selectedId}
          onClick={() => void handleGrant()}
          className="lmb-btn lmb-btn-solid flex-2 sm:flex-none"
        >
          {loading && <MIcon name="progress_activity" className="text-base motion-safe:animate-spin" />}
          {loading ? t('live.deliver.awarding') : t('live.deliver.awardTo', { n: targets.length })}
        </button>
      </div>
      {lightbox}
    </DeliverShell>
  );
}

/** SMS ao vivo: resolve o esquadrão de cada alvo e abre a distribuição unificada. */
function LiveSmsDeliver({
  targets,
  missionId,
  onClose,
  onSuccess,
}: {
  targets: LiveDeliverTarget[];
  missionId?: string | null;
  onClose: () => void;
  onSuccess: (receipt?: DeliveryReceipt) => void;
}) {
  const { t } = useTranslation('admin');
  const [groups, setGroups] = useState<Group[]>([]);

  useEffect(() => groupService.subscribeToGroups(setGroups), []);

  const smsTargets = useMemo(
    (): SmsTarget[] =>
      targets.map((target) => {
        const group = groups.find((g) =>
          (g.characterSlots || []).some((s) => s.uid === target.uid && s.characterId === target.characterId)
        );
        return {
          uid: target.uid,
          characterId: target.characterId,
          codinome: target.character.codinome,
          phoneNumber: target.character.phoneNumber,
          groupId: group?.id ?? null,
          groupName: group?.name,
          label: target.label,
        };
      }),
    [targets, groups]
  );

  return (
    <SmsDistributionDrawer
      title={t('deliver.kind.sms')}
      targets={smsTargets}
      missionId={missionId}
      onClose={onClose}
      onSuccess={onSuccess}
      logAction="npc_sms_distributed_live"
      logContext="SMS ao vivo"
    />
  );
}
