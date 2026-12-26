import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  type CollectionReference,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { wsCollection } from '../lib/tenantScope';
import type { PlayerNote, TableChatMessage } from '../types/table';

/** Limites das regras do Firestore. */
export const CHAT_MAX_LENGTH = 2000;
export const NOTE_MAX_LENGTH = 10_000;
const CHAT_HISTORY_LIMIT = 150;

/** Quem escreve: as regras conferem o codinome com o do agente. */
export interface TalkAuthor {
  uid: string;
  characterId: string;
  codinome: string;
}

/** Bloco onde a nota mora: o do agente ou o de uma mesa. */
export type NotePad = { kind: 'own'; author: TalkAuthor } | { kind: 'table'; groupId: string; author: TalkAuthor };

/** Conversa e blocos de notas dos jogadores. O mestre não tem acesso a nenhum dos dois. */
class TableTalkService {
  private static instance: TableTalkService;

  public static getInstance(): TableTalkService {
    if (!TableTalkService.instance) TableTalkService.instance = new TableTalkService();
    return TableTalkService.instance;
  }

  /** Mensagens da mesa toda e as diretas da conta, da mais antiga à mais nova. */
  subscribeChat(groupId: string, uid: string, callback: (messages: TableChatMessage[]) => void): () => void {
    const parts = new Map<string, TableChatMessage[]>();
    // As regras só liberam a consulta filtrada por quem pode ler.
    const stops = ['table', uid].map((reader) =>
      onSnapshot(
        query(
          wsCollection('groups', groupId, 'chat'),
          where('audience', 'array-contains', reader),
          orderBy('createdAt', 'desc'),
          limit(CHAT_HISTORY_LIMIT),
        ),
        (snap) => {
          parts.set(reader, snap.docs.map((d) => ({ ...d.data(), id: d.id, groupId }) as TableChatMessage));
          if (parts.size < 2) return;
          callback(
            [...parts.values()]
              .flat()
              .sort((a, b) => (a.createdAt?.toMillis() ?? Infinity) - (b.createdAt?.toMillis() ?? Infinity)),
          );
        },
        (err) => {
          console.warn('[TableTalkService] chat:', err);
          parts.set(reader, []);
          if (parts.size === 2) callback([...parts.values()].flat());
        },
      ),
    );
    return () => stops.forEach((stop) => stop());
  }

  /** Sem `to`, a mensagem vai para a mesa toda. */
  async sendChat(
    groupId: string,
    author: TalkAuthor,
    text: string,
    to?: { uid: string; characterId: string },
  ): Promise<void> {
    await addDoc(wsCollection('groups', groupId, 'chat'), {
      ...author,
      audience: to ? [author.uid, to.uid] : ['table'],
      toCharacterId: to?.characterId ?? null,
      text,
      createdAt: serverTimestamp(),
    });
  }

  private notes(pad: NotePad): CollectionReference {
    return pad.kind === 'own'
      ? collection(db, 'users', pad.author.uid, 'characters', pad.author.characterId, 'notes')
      : wsCollection('groups', pad.groupId, 'notes');
  }

  newNoteId(pad: NotePad): string {
    return doc(this.notes(pad)).id;
  }

  subscribeNotes(pad: NotePad, callback: (notes: PlayerNote[] | null) => void): () => void {
    const groupId = pad.kind === 'table' ? pad.groupId : null;
    return onSnapshot(
      this.notes(pad),
      (snap) =>
        callback(
          snap.docs
            .map((d) => ({ ...d.data(), id: d.id, groupId }) as PlayerNote)
            .sort((a, b) => (b.updatedAt?.toMillis() ?? Infinity) - (a.updatedAt?.toMillis() ?? Infinity)),
        ),
      (err) => {
        console.warn('[TableTalkService] notes:', err);
        callback(null);
      },
    );
  }

  /** `rev` é a versão que a nota passa a ter: a lida mais um, ou 1 em nota nova. */
  async saveNote(pad: NotePad, noteId: string, text: string, rev: number): Promise<void> {
    await setDoc(doc(this.notes(pad), noteId), {
      text,
      rev,
      updatedAt: serverTimestamp(),
      ...(pad.kind === 'table' ? pad.author : {}),
    });
  }

  async deleteNote(pad: NotePad, noteId: string): Promise<void> {
    await deleteDoc(doc(this.notes(pad), noteId));
  }
}

export const tableTalkService = TableTalkService.getInstance();
