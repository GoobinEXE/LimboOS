import type { IntelItem, PlayerIntelCollection, IntelType, AccessLevel } from '../types/intel';
import type { PlayerData } from '../types/player';
import type { GalleryImage } from '../types/player';
import type { MediaAsset } from '../types/media';
import { intelRegistry } from '../data/intel_registry';
import {
  doc,
  getDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { functionScopeArgs, getTenantScope, subscribeScoped, wsDoc } from '../lib/tenantScope';
import { callFunction } from '../lib/functions';
import { mediaService } from './MediaService';
import { normalizeQrPayload } from '../lib/qrCode';
import { isPdfUrl } from '../lib/pdfUrl';
import {
  fetchAudioTapeById,
  fetchAudioTapesByIds,
  fetchAllMediaAssets,
  firestoreUnlockIntel,
  updateRemoteIntel,
  broadcastVideoToCharacters,
  type VideoBroadcastTarget,
} from '../store/firestore';

export interface IntelGrantTarget {
  uid: string;
  characterId: string;
}

export interface IntelGrantOptions {
  campaignId?: string;
  /** Quando definido, ignora personagens cujo status não é 'vivo'. */
  aliveOnly?: boolean;
  /** Mapa uid_characterId → agentStatus para filtro aliveOnly sem round-trip extra. */
  agentStatusByKey?: Record<string, string>;
}

export interface IntelDeleteOptions {
  /** Remove também o arquivo no Storage, se existir storagePath. */
  deleteStorageFile?: boolean;
}

/**
 * IntelService — Serviço unificado para gerenciar todas as operações 
 * do sistema de colecionáveis/Intel.
 *
 * Substitui: TapeManager (resolução + unlock) + lógica espalhada de gallery + conversões ad-hoc.
 */
class IntelService {
  private static instance: IntelService;
  /** Último código QR resolvido — usado para autorizar unlock de mediaAsset remoto. */
  private lastResolvedSourceCode: string | null = null;
  private lastResolvedIntelId: string | null = null;

  private constructor() {}

  public static getInstance(): IntelService {
    if (!IntelService.instance) {
      IntelService.instance = new IntelService();
    }
    return IntelService.instance;
  }

  // --- Sincronização ---

  private registerMediaAssetAsIntel(raw: Record<string, any>): IntelItem | null {
    if (raw.type === 'audio') {
      return intelRegistry.registerRemoteAudio({
        id: raw.id,
        title: raw.metadata?.title || raw.filename,
        artist: raw.metadata?.artist,
        npc: raw.metadata?.npc,
        chapter: raw.metadata?.chapter,
        description: raw.metadata?.description,
        url: raw.url,
        duration: raw.metadata?.duration,
        isSecret: raw.metadata?.isSecret,
        level: raw.metadata?.level || 1,
        campaignId: raw.campaignId,
      });
    } else if (raw.type === 'video') {
      return intelRegistry.registerRemoteVideo({
        id: raw.id,
        title: raw.metadata?.title || raw.filename,
        npc: raw.metadata?.npc,
        chapter: raw.metadata?.chapter,
        description: raw.metadata?.description,
        url: raw.url,
        duration: raw.metadata?.duration,
        isSecret: raw.metadata?.isSecret,
        level: raw.metadata?.level || 1,
        campaignId: raw.campaignId,
        videoFormat: raw.metadata?.videoFormat || 'VHS',
        videoSource: raw.metadata?.videoSource,
        youtubeId: raw.metadata?.youtubeId,
      });
    } else if (raw.type === 'image') {
      return intelRegistry.registerGalleryImage({
        id: raw.id,
        title: raw.metadata?.title || raw.filename,
        description: raw.metadata?.description || '',
        imageUrl: raw.url,
        category: raw.metadata?.category || 'pistas',
        level: raw.metadata?.level || 1,
        campaignId: raw.campaignId,
      } as any);
    } else if (raw.type === 'text' || raw.type === 'document') {
      const intel: IntelItem = {
        id: raw.id,
        campaignId: raw.campaignId,
        type: 'TEXT',
        level: (raw.metadata?.level || 1) as AccessLevel,
        title: raw.metadata?.title || raw.filename || '',
        description: raw.metadata?.description || raw.description || '',
        textContent: raw.textContent || raw.metadata?.textContent || '',
        // Só PDF: um item que já foi áudio ou imagem guarda a URL antiga no documento
        ...(isPdfUrl(raw.url) ? { mediaUrl: raw.url } : {}),
        metadata: {
          npc: raw.metadata?.npc || '',
          artist: raw.metadata?.artist || '',
          chapter: raw.metadata?.chapter || '',
          hint: raw.metadata?.hint || '',
        }
      };
      intelRegistry.register(intel);
      return intel;
    } else if (raw.type === 'meta' || raw.type === 'achievement') {
      const intel: IntelItem = {
        id: raw.id,
        campaignId: raw.campaignId,
        type: 'META',
        level: (raw.metadata?.level || 1) as AccessLevel,
        title: raw.metadata?.title || raw.filename || '',
        description: raw.metadata?.description || raw.description || '',
        metadata: {
          npc: raw.metadata?.npc || '',
          artist: raw.metadata?.artist || '',
          chapter: raw.metadata?.chapter || '',
          icon: raw.metadata?.icon || '',
          hint: raw.metadata?.hint || '',
          unlockCondition: raw.metadata?.unlockCondition || '',
          achievementRuleId: raw.metadata?.achievementRuleId || '',
        }
      };
      intelRegistry.register(intel);
      return intel;
    }
    return null;
  }

  /**
   * Sincroniza o registro local com o Firebase.
   * Útil para o painel administrativo ver todos os itens remotos.
   */
  public async syncRegistryWithFirebase(): Promise<void> {
    const media = await fetchAllMediaAssets();

    media.forEach(m => {
      this.registerMediaAssetAsIntel(m);
    });
  }

  public subscribeToIntelRegistry(onUpdate: (items: IntelItem[]) => void): () => void {
    // Catálogo da pasta ativa (co-mestre: itens das campanhas dele).
    const unsubMedia = subscribeScoped('mediaAssets', 'single', [], (docs) => {
      docs.forEach((d) => {
        this.registerMediaAssetAsIntel({ id: d.id, ...d.data() });
      });
      onUpdate(intelRegistry.getAll());
    }, (err) => console.warn('[IntelService] subscribeToMediaAssets error:', err));

    return () => {
      unsubMedia();
    };
  }

  /**
   * Persiste as alterações de um IntelItem tanto localmente quanto no Firebase.
   */
  public async persistChanges(item: IntelItem): Promise<void> {
    // 1. Atualiza no registro em memória
    intelRegistry.register(item);

    // 2. Persiste no Firebase (se for item remoto)
    await updateRemoteIntel(item);
  }

  /**
   * Concede um ou mais itens de Intel a múltiplos personagens (admin).
   * Usa writeBatch com campaignId e type corretos.
   */
  public async grantIntel(
    targets: IntelGrantTarget[],
    intelIds: string[],
    options?: IntelGrantOptions
  ): Promise<number> {
    if (targets.length === 0 || intelIds.length === 0) return 0;

    const filteredTargets = options?.aliveOnly
      ? targets.filter((t) => {
          const key = `${t.uid}_${t.characterId}`;
          const status = options.agentStatusByKey?.[key];
          return status === undefined || status === 'vivo';
        })
      : targets;

    if (filteredTargets.length === 0) return 0;

    const BATCH_LIMIT = 450;
    let grantCount = 0;
    const workspaceId = getTenantScope()?.wsId ?? null;
    const operations: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];

    for (const intelId of intelIds) {
      const intel = intelRegistry.get(intelId);
      const intelType = intel?.type ?? 'AUDIO';

      for (const { uid, characterId } of filteredTargets) {
        operations.push({
          ref: doc(db, 'users', uid, 'characters', characterId, 'intel', intelId),
          data: {
            intelId,
            type: intelType,
            unlockedAt: serverTimestamp(),
            campaignId: options?.campaignId ?? null,
            workspaceId,
            source: 'admin',
          },
        });
      }
    }

    for (let i = 0; i < operations.length; i += BATCH_LIMIT) {
      const chunk = operations.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      chunk.forEach(({ ref, data }) => batch.set(ref, data, { merge: true }));
      await batch.commit();
      grantCount += chunk.length;
    }

    return grantCount;
  }

  /**
   * Revoga um item de Intel do inventário de um personagem.
   */
  public async revokeIntel(uid: string, characterId: string, intelId: string): Promise<void> {
    await deleteDoc(doc(db, 'users', uid, 'characters', characterId, 'intel', intelId));
  }

  /**
   * Remove um Intel do catálogo (Firestore mediaAssets + registry).
   * Opcionalmente remove o arquivo no Storage.
   */
  public async deleteIntel(item: IntelItem, options?: IntelDeleteOptions): Promise<void> {
    const docSnap = await getDoc(wsDoc('mediaAssets', item.id));
    if (docSnap.exists() && options?.deleteStorageFile) {
      const raw = docSnap.data() as { storagePath?: string; url?: string; filename?: string };
      if (raw.storagePath) {
        const asset: MediaAsset = {
          id: item.id,
          filename: raw.filename || item.id,
          originalName: raw.filename || item.id,
          url: raw.url || item.mediaUrl || '',
          storagePath: raw.storagePath,
          mimeType: '',
          size: 0,
          type: 'other',
          uploadedAt: new Date(),
          uploadedBy: '',
          metadata: {},
        };
        try {
          await mediaService.deleteMedia(asset);
        } catch (err) {
          console.warn('[IntelService] Storage delete failed, removing Firestore doc:', err);
          await deleteDoc(wsDoc('mediaAssets', item.id));
        }
      } else {
        await deleteDoc(wsDoc('mediaAssets', item.id));
      }
    } else if (docSnap.exists()) {
      await deleteDoc(wsDoc('mediaAssets', item.id));
    }

    intelRegistry.unregister(item.id);
  }

  /**
   * Transmite vídeo para personagens (unlock opcional + pendingVideoPlay).
   */
  public async broadcastVideo(
    targets: VideoBroadcastTarget[],
    intelId: string,
    options?: { grantIntel?: boolean; campaignId?: string }
  ): Promise<string> {
    return broadcastVideoToCharacters(targets, intelId, options);
  }

  // --- Resolução ---

  /**
   * Resolve um código QR/ID para um IntelItem.
   * 1. Verifica redirecionamentos QR + mediaAsset via callable (sem listar catálogo)
   * 2. Busca no registro local
   */
  public async resolve(code: string): Promise<IntelItem | null> {
    const normalized = normalizeQrPayload(code);

    // Registry local primeiro (funciona offline / sem Functions deployadas)
    const localDirect = intelRegistry.getByCode(normalized);
    if (localDirect) {
      this.lastResolvedSourceCode = normalized;
      this.lastResolvedIntelId = localDirect.id;
      return localDirect;
    }

    let result: {
      redirectedId: string | null;
      asset: Record<string, unknown> | null;
    } | null = null;

    try {
      result = await callFunction<Record<string, unknown>, {
        redirectedId: string | null;
        asset: Record<string, unknown> | null;
      }>('resolveIntelCode', { code: normalized, ...functionScopeArgs() });
    } catch (err) {
      console.warn('[IntelService] resolveIntelCode falhou, tentando registry local:', err);
      const localFallback = intelRegistry.getByCode(normalized);
      if (localFallback) {
        this.lastResolvedSourceCode = normalized;
        this.lastResolvedIntelId = localFallback.id;
        return localFallback;
      }
      throw err;
    }

    const finalCode = result.redirectedId || normalized;

    const local = intelRegistry.getByCode(finalCode) || intelRegistry.getByCode(normalized);
    if (local) {
      this.lastResolvedSourceCode = normalized;
      this.lastResolvedIntelId = local.id;
      return local;
    }

    if (result.asset) {
      this.lastResolvedSourceCode = normalized;
      const item = this.registerMediaAssetAsIntel({
        id: String(result.asset.id || finalCode),
        ...result.asset,
      });
      if (item) this.lastResolvedIntelId = item.id;
      return item;
    }

    return null;
  }

  // --- Desbloqueio ---

  /**
   * Desbloqueia um IntelItem para o jogador.
   * Ponto de entrada unificado para todos os tipos de Intel (AUDIO, VISUAL, TEXT, META).
   * 
   * Nota: Achievements usam firestoreGrantAchievements (lógica separada de avaliação).
   * Demais tipos persistem em users/{uid}/characters/{charId}/intel.
   */
  public async unlock(
    playerData: PlayerData,
    intelId: string,
    sourceCode?: string,
  ): Promise<{ alreadyOwned: boolean; updatedIds: string[] }> {
    const alreadyOwned = playerData.unlockedIntelIds.includes(intelId);
    const code = sourceCode || (this.lastResolvedSourceCode && this.lastResolvedIntelId === intelId
      ? this.lastResolvedSourceCode
      : undefined);

    // Persiste no Firestore na nova subcoleção 'intel'
    await firestoreUnlockIntel(
      playerData.uid,
      playerData.activeCharacterId,
      intelId,
      playerData.character.campaignId,
      code,
    );

    const updatedIds = alreadyOwned
      ? playerData.unlockedIntelIds
      : [...playerData.unlockedIntelIds, intelId];

    return { alreadyOwned, updatedIds };
  }

  // --- Coleção do Jogador ---

  /** Itens Persistentes da pasta ativa (`config/settings.persistentItemIds`). */
  private async fetchPersistentItemIds(): Promise<Set<string>> {
    if (!getTenantScope()?.wsId) return new Set();
    try {
      const snap = await getDoc(wsDoc('config', 'settings'));
      const ids = snap.exists() ? snap.data().persistentItemIds : null;
      return new Set(Array.isArray(ids) ? ids : []);
    } catch (error) {
      console.warn('[IntelService] Itens persistentes indisponíveis:', error);
      return new Set();
    }
  }

  /**
   * Monta a coleção completa de Intel do jogador a partir dos IDs desbloqueados.
   */
  public async getCollection(
    playerData: PlayerData
  ): Promise<PlayerIntelCollection> {
    // 1. Resolve itens desbloqueados
    const idsToFetch = playerData.unlockedIntelIds.filter(id => !intelRegistry.get(id));
    
    // Batch fetch remote items (max 30 per query via Firestore 'in' operator)
    if (idsToFetch.length > 0) {
      const remoteMediaResults = await fetchAudioTapesByIds(idsToFetch, {
        characterId: playerData.activeCharacterId,
      });

      // Registra os novos itens remotos
      remoteMediaResults.forEach(remoteMedia => {
        if (remoteMedia) {
          this.registerMediaAssetAsIntel(remoteMedia);
        }
      });
    }

    // Agora todos os itens (locais + novos remotos) devem estar no registry
    let resolvedItems: IntelItem[] = playerData.unlockedIntelIds
      .map(id => intelRegistry.get(id))
      .filter((item): item is IntelItem => !!item);

    // 3. ISOLAMENTO DE INVENTÁRIO (INSTÂNCIAS)
    // Mostra itens da campanha ativa, itens globais (sem campaignId) e os
    // Itens Persistentes da pasta, que acompanham o agente entre missões.
    const activeCampaignId = playerData.character.campaignId;
    const persistentIds = await this.fetchPersistentItemIds();
    resolvedItems = resolvedItems.filter(item =>
      !item.campaignId || item.campaignId === activeCampaignId || persistentIds.has(item.id)
    );

    // 4. Monta estrutura organizada
    const byType: Record<IntelType, IntelItem[]> = {
      AUDIO: [],
      VISUAL: [],
      TEXT: [],
      META: [],
      VIDEO: [],
    };

    const byLevel: Record<AccessLevel, IntelItem[]> = {
      1: [],
      2: [],
      3: [],
      4: [],
    };

    for (const item of resolvedItems) {
      byType[item.type].push(item);
      byLevel[item.level].push(item);
    }

    return {
      items: resolvedItems,
      byType,
      byLevel,
      unlockedIds: resolvedItems.map(i => i.id),
      counts: {
        total: resolvedItems.length,
        audio: byType.AUDIO.length,
        visual: byType.VISUAL.length,
        text: byType.TEXT.length,
        meta: byType.META.length,
        video: byType.VIDEO.length,
      },
    };
  }

  /**
   * Resolve todos os IntelItems a partir de IDs (versão síncrona para
   * itens que já estão no registry).
   */
  public resolveFromRegistry(ids: string[]): IntelItem[] {
    return intelRegistry.resolve(ids);
  }

  /**
   * Resolve todos os IDs, incluindo busca assíncrona de itens remotos já desbloqueados.
   */
  public async resolveAll(ids: string[], characterId?: string): Promise<IntelItem[]> {
    const idsToFetch = ids.filter(id => !intelRegistry.get(id));
    
    if (idsToFetch.length > 0) {
      const remoteTapesResults = characterId
        ? await fetchAudioTapesByIds(idsToFetch, { characterId })
        : await Promise.all(idsToFetch.map(id => fetchAudioTapeById(id)));

      remoteTapesResults.forEach(remoteTape => {
        if (remoteTape) {
          this.registerMediaAssetAsIntel(remoteTape);
        }
      });
    }

    return ids
      .map(id => intelRegistry.get(id))
      .filter((item): item is IntelItem => !!item);
  }
}

export const intelService = IntelService.getInstance();
