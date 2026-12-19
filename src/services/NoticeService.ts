import {
  collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import { db } from '../lib/firebase';

export type NoticeCategory = 'updates' | 'service' | 'news' | 'gm' | 'reminders';

/** Aviso na caixa da conta (users/{uid}/notices). Só Functions criam. */
export interface Notice {
  id: string;
  source: 'platform' | 'gm';
  category: NoticeCategory;
  title: string;
  body: string;
  /** Caminho interno (/suporte) ou endereço do LimboOS, já validado pela Function. */
  link: string | null;
  wsId: string | null;
  senderLabel: string | null;
  read: boolean;
  createdAt: Date | null;
  expiresAt: Date | null;
}

export interface AppRelease {
  version: string;
  build: number;
  minSupportedBuild: number;
  releasedAt: string | null;
  minAndroid: string | null;
  apkUrl: string;
  pageUrl: string;
  sizeBytes: number;
  sha256: string;
  notes: { pt: string[]; en: string[] };
}

const INBOX_LIMIT = 40;

const toDate = (value: unknown): Date | null =>
  value && typeof (value as Timestamp).toDate === 'function' ? (value as Timestamp).toDate() : null;

class NoticeService {
  private static instance: NoticeService;

  public static getInstance(): NoticeService {
    if (!NoticeService.instance) NoticeService.instance = new NoticeService();
    return NoticeService.instance;
  }

  /** Avisos recentes da conta, sem os vencidos (a rotina diária apaga o resto). */
  public subscribe(uid: string, onChange: (notices: Notice[]) => void): () => void {
    const q = query(collection(db, 'users', uid, 'notices'), orderBy('createdAt', 'desc'), limit(INBOX_LIMIT));
    return onSnapshot(q, (snap) => {
      const now = Date.now();
      onChange(snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            source: data.source === 'gm' ? 'gm' : 'platform',
            category: data.category,
            title: String(data.title ?? ''),
            body: String(data.body ?? ''),
            link: typeof data.link === 'string' ? data.link : null,
            wsId: typeof data.wsId === 'string' ? data.wsId : null,
            senderLabel: typeof data.senderLabel === 'string' ? data.senderLabel : null,
            read: Boolean(data.readAt),
            createdAt: toDate(data.createdAt),
            expiresAt: toDate(data.expiresAt),
          } satisfies Notice;
        })
        .filter((n) => !n.expiresAt || n.expiresAt.getTime() > now));
    }, (err) => console.warn('[Notices] caixa:', err));
  }

  public markRead(uid: string, id: string): Promise<void> {
    return updateDoc(doc(db, 'users', uid, 'notices', id), { readAt: serverTimestamp() });
  }

  public remove(uid: string, id: string): Promise<void> {
    return deleteDoc(doc(db, 'users', uid, 'notices', id));
  }

  /** Versão publicada do app Android (Function syncAppRelease). Leitura pública. */
  public subscribeRelease(onChange: (release: AppRelease | null) => void): () => void {
    return onSnapshot(doc(db, 'appConfig', 'android'), (snap) => {
      const data = snap.data();
      if (!data || !Number.isInteger(data.build) || typeof data.apkUrl !== 'string') {
        onChange(null);
        return;
      }
      onChange({
        version: String(data.version),
        build: data.build,
        minSupportedBuild: Number.isInteger(data.minSupportedBuild) ? data.minSupportedBuild : 0,
        releasedAt: data.releasedAt ?? null,
        minAndroid: data.minAndroid ?? null,
        apkUrl: data.apkUrl,
        pageUrl: String(data.pageUrl),
        sizeBytes: Number(data.sizeBytes) || 0,
        sha256: String(data.sha256 ?? ''),
        notes: { pt: data.notes?.pt ?? [], en: data.notes?.en ?? [] },
      });
    }, (err) => console.warn('[Notices] versão:', err));
  }
}

export const noticeService = NoticeService.getInstance();
