import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, type Timestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { intelRegistry } from '../../data/intel_registry';
import { intelService } from '../../services/IntelService';
import type { IntelItem, IntelType } from '../../types/intel';
import { previewFromIntel, previewFromMediaAsset } from '../components/assets/previews';
import type { AssetPreview } from '../components/assets/types';
import { memberKey } from '../components/table/tableMembers';
import { adminT } from '../lib/adminText';
import { intelTypeIcon, intelTypeLabel } from '../lib/intelDisplay';
import { useRemoteIntelAssets } from './useRemoteIntelAssets';

export interface OwnedIntel {
  id: string;
  /** Missão em que o documento foi entregue; null quando vale para qualquer uma. */
  campaignId: string | null;
  unlockedAtMs: number;
}

interface PreviewFallback {
  title?: string;
  type?: IntelType | null;
}

export interface TableInventory {
  /** Documentos por agente (`uid_characterId`). */
  byMember: ReadonlyMap<string, ReadonlyMap<string, OwnedIntel>>;
  /** Todos os agentes da mesa já responderam (mesmo que com erro). */
  ready: boolean;
  /** Agentes cujo inventário não pôde ser lido. */
  failed: ReadonlySet<string>;
  catalog: IntelItem[];
  previewOf: (intelId: string, fallback?: PreviewFallback) => AssetPreview;
  /** Missão a que o documento pertence para o jogador: a do catálogo ou, sem ela, a da entrega. */
  campaignOf: (intelId: string) => string | null;
}

/**
 * Inventário vivo da mesa: uma assinatura de `users/{uid}/characters/{id}/intel`
 * por agente das vagas. Co-mestre só recebe o que é das campanhas dele ou não tem
 * campanha, como no inventário da missão.
 */
export function useTableInventory(
  slots: readonly { uid: string; characterId: string }[],
  allowedCampaignIds: readonly string[] | null,
): TableInventory {
  const [byMember, setByMember] = useState<ReadonlyMap<string, ReadonlyMap<string, OwnedIntel>>>(() => new Map());
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  /** null até a biblioteca da pasta responder; enquanto isso vale o que já está em memória. */
  const [library, setLibrary] = useState<IntelItem[] | null>(null);
  const catalog = useMemo(() => library ?? intelRegistry.getAll(), [library]);

  const slotsKey = slots.map((s) => `${s.uid}/${s.characterId}`).sort().join('|');
  const scopeKey = allowedCampaignIds ? allowedCampaignIds.join('|') : null;

  useEffect(() => intelService.subscribeToIntelRegistry(setLibrary), []);

  useEffect(() => {
    const entries = slotsKey ? slotsKey.split('|').map((pair) => pair.split('/')) : [];
    const allowed = scopeKey === null ? null : new Set(scopeKey.split('|'));
    const keys = new Set(entries.map(([uid, characterId]) => memberKey(uid, characterId)));
    setByMember((prev) => new Map([...prev].filter(([key]) => keys.has(key))));
    setFailed(new Set());

    const unsubs = entries.map(([uid, characterId]) => {
      const key = memberKey(uid, characterId);
      return onSnapshot(
        collection(db, 'users', uid, 'characters', characterId, 'intel'),
        (snap) => {
          const owned = new Map<string, OwnedIntel>();
          snap.docs.forEach((d) => {
            const data = d.data({ serverTimestamps: 'estimate' });
            const campaignId = typeof data.campaignId === 'string' && data.campaignId ? data.campaignId : null;
            if (allowed && campaignId && !allowed.has(campaignId)) return;
            owned.set(d.id, {
              id: d.id,
              campaignId,
              unlockedAtMs: (data.unlockedAt as Timestamp | null | undefined)?.toMillis?.() ?? 0,
            });
          });
          setByMember((prev) => new Map(prev).set(key, owned));
        },
        (err) => {
          console.warn('[useTableInventory]', key, err);
          setFailed((prev) => new Set(prev).add(key));
          setByMember((prev) => new Map(prev).set(key, new Map()));
        },
      );
    });
    return () => unsubs.forEach((unsub) => unsub());
  }, [slotsKey, scopeKey]);

  const catalogById = useMemo(() => new Map(catalog.map((item) => [item.id, item])), [catalog]);

  // Documento fora do catálogo alcançável (outra missão do co-mestre, item removido).
  // Espera o catálogo chegar, senão pediria pelo id o que já está a caminho.
  const unknownIds = useMemo(() => {
    const ids = new Set<string>();
    if (library) byMember.forEach((owned) => owned.forEach((_, id) => !catalogById.has(id) && ids.add(id)));
    return [...ids].sort();
  }, [byMember, library, catalogById]);
  const remoteAssets = useRemoteIntelAssets(unknownIds);

  const previewOf = useCallback(
    (intelId: string, fallback?: PreviewFallback): AssetPreview => {
      const item = catalogById.get(intelId);
      if (item) return previewFromIntel(item);
      const asset = remoteAssets[intelId];
      if (asset) return previewFromMediaAsset(asset);
      return {
        id: intelId,
        title: fallback?.title || adminT('entity.intelUnknown'),
        kind: 'file',
        icon: fallback?.type ? intelTypeIcon(fallback.type) : 'description',
        typeLabel: fallback?.type ? intelTypeLabel(fallback.type) : adminT('assets.type.document'),
      };
    },
    [catalogById, remoteAssets],
  );

  const campaignOf = useCallback(
    (intelId: string): string | null => {
      const item = catalogById.get(intelId);
      if (item) return item.campaignId || null;
      for (const owned of byMember.values()) {
        const doc = owned.get(intelId);
        if (doc) return doc.campaignId;
      }
      return null;
    },
    [catalogById, byMember],
  );

  const ready = slots.every((s) => byMember.has(memberKey(s.uid, s.characterId)));

  return useMemo(
    () => ({ byMember, ready, failed, catalog, previewOf, campaignOf }),
    [byMember, ready, failed, catalog, previewOf, campaignOf],
  );
}
