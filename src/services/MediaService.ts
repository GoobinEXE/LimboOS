import {
  addDoc,
  deleteDoc,
  where,
  serverTimestamp,
  updateDoc,
  getDoc,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import { storage } from '../lib/firebase';
import {
  getScopedDocs,
  requireTenantScope,
  subscribeScoped,
  wsCollection,
  wsDoc,
} from '../lib/tenantScope';
import { fileTitle, prepareUpload } from '../lib/uploadPrep';
import { MediaAsset, MediaType } from '../types/media';

function uploadedMillis(a: MediaAsset): number {
  const v = a.uploadedAt as unknown as { toMillis?: () => number; getTime?: () => number } | undefined;
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (typeof v?.getTime === 'function') return v.getTime();
  return 0;
}

function toAssets(docs: QueryDocumentSnapshot<DocumentData>[]): MediaAsset[] {
  return docs
    .map((d) => ({ id: d.id, ...d.data() }) as MediaAsset)
    .sort((a, b) => uploadedMillis(b) - uploadedMillis(a));
}

export type UploadMediaOptions = {
  folderIds?: string[];
  onProgress?: (progress: number) => void;
  /**
   * Campanha do item. Sem campanha o item fica só na biblioteca do dono;
   * co-mestre sempre grava numa campanha dele.
   */
  campaignId?: string | null;
  /** Só o texto do documento entrou: imagens e notas de rodapé ficaram de fora. */
  onPartialText?: () => void;
};

class MediaService {
  private collectionName = 'mediaAssets';

  private sanitizeFilename(name: string): string {
    const base = name.split(/[/\\]/).pop() || 'upload';
    return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'upload';
  }

  /**
   * Prepara o arquivo, envia e cria o registro na biblioteca. HEIC sobe como JPG; `.docx`,
   * `.txt` e `.md` viram documento de texto, sem arquivo no Storage.
   * `folderIds` (opcional) grava IDs de pastas em metadata.tags.
   */
  async uploadMedia(
    original: File,
    uploadedBy: string,
    onProgressOrOptions?: ((progress: number) => void) | UploadMediaOptions,
  ): Promise<MediaAsset> {
    const options: UploadMediaOptions =
      typeof onProgressOrOptions === 'function'
        ? { onProgress: onProgressOrOptions }
        : onProgressOrOptions || {};

    const scope = requireTenantScope();
    const campaignId =
      options.campaignId
      ?? (scope.campaignIds === null ? null : scope.campaignIds[0] ?? null);
    if (scope.campaignIds !== null && (!campaignId || !scope.campaignIds.includes(campaignId))) {
      throw new Error('Escolha uma das suas campanhas para enviar a mídia.');
    }
    const folderIds = [...new Set((options.folderIds || []).filter(Boolean))];

    const prepared = await prepareUpload(original);
    if (prepared.kind === 'text') {
      if (prepared.partial) options.onPartialText?.();
      const textAsset: Omit<MediaAsset, 'id'> & { campaignId: string | null } = {
        filename: original.name,
        originalName: original.name,
        url: '',
        storagePath: '',
        mimeType: 'text/plain',
        size: original.size,
        type: 'text',
        textContent: prepared.text,
        uploadedAt: serverTimestamp() as any,
        uploadedBy: scope.actorName || uploadedBy,
        metadata: {
          title: fileTitle(original.name),
          ...(folderIds.length > 0 ? { tags: folderIds } : {}),
        },
        campaignId,
      };
      const docRef = await addDoc(wsCollection(this.collectionName), textAsset);
      options.onProgress?.(100);
      return { id: docRef.id, ...textAsset };
    }

    const { file, type } = prepared;
    const timestamp = Date.now();
    const safeName = this.sanitizeFilename(file.name);
    const base = campaignId
      ? `workspaces/${scope.wsId}/campaigns/${campaignId}/media`
      : `workspaces/${scope.wsId}/media`;
    const storagePath = `${base}/${type}/${timestamp}_${safeName}`;
    const storageRef = ref(storage, storagePath);

    return new Promise((resolve, reject) => {
      const uploadTask = uploadBytesResumable(storageRef, file, {
        contentType: file.type,
      });

      uploadTask.on(
        'state_changed',
        (snapshot) => {
          const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
          options.onProgress?.(progress);
        },
        (error) => reject(error),
        async () => {
          try {
            const url = await getDownloadURL(uploadTask.snapshot.ref);

            const metadata: MediaAsset['metadata'] = {
              title: safeName.replace(/\.[^/.]+$/, ''),
            };

            if (type === 'audio' && typeof (file as File & { duration?: number }).duration === 'number') {
              metadata.duration = Math.round((file as File & { duration?: number }).duration!);
            }

            if (folderIds.length > 0) {
              metadata.tags = folderIds;
            }

            const assetData: Omit<MediaAsset, 'id'> & { campaignId: string | null } = {
              filename: safeName,
              originalName: original.name,
              url,
              storagePath,
              mimeType: file.type,
              size: file.size,
              type,
              uploadedAt: serverTimestamp() as any,
              uploadedBy: scope.actorName || uploadedBy,
              metadata,
              campaignId,
            };

            const docRef = await addDoc(wsCollection(this.collectionName), assetData);
            resolve({ id: docRef.id, ...assetData } as MediaAsset);
          } catch (error) {
            reject(error);
          }
        },
      );
    });
  }

  /** Mídia da pasta (co-mestre: só das campanhas dele), mais recente primeiro. */
  subscribeToMedia(callback: (assets: MediaAsset[]) => void, type?: MediaType) {
    return subscribeScoped(
      this.collectionName,
      'single',
      type ? [where('type', '==', type)] : [],
      (docs) => callback(toAssets(docs)),
      (err) => console.warn('[MediaService] subscribeToMedia error:', err),
    );
  }

  async deleteMedia(asset: MediaAsset) {
    try {
      // Documento de texto não tem arquivo, e a raiz do bucket recusa a exclusão
      if (asset.storagePath) {
        await deleteObject(ref(storage, asset.storagePath)).catch((err) => {
          console.warn('File not found in storage, proceeding with Firestore deletion', err);
        });
      }
      await deleteDoc(wsDoc(this.collectionName, asset.id));
    } catch (error) {
      console.error('Error deleting media asset:', error);
      throw error;
    }
  }

  /**
   * Merge parcial de metadata (não substitui o objeto inteiro).
   */
  async updateMetadata(assetId: string, metadata: Partial<MediaAsset['metadata']>) {
    const docRef = wsDoc(this.collectionName, assetId);
    const snap = await getDoc(docRef);
    if (!snap.exists()) throw new Error('Asset não encontrado.');
    const existing = (snap.data().metadata || {}) as MediaAsset['metadata'];
    const merged = { ...existing, ...metadata };
    await updateDoc(docRef, { metadata: merged });
  }

  async getAllMedia(type?: MediaType): Promise<MediaAsset[]> {
    const docs = await getScopedDocs(this.collectionName, 'single', type ? [where('type', '==', type)] : []);
    return toAssets(docs);
  }
}

export const mediaService = new MediaService();
