import { deleteDoc, doc, collection, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { callFunction } from '../lib/functions';

/** Mesma lista de motivos de backend/functions/safety.js. */
export const REPORT_REASONS = [
  'sexual', 'violence', 'harassment', 'hate', 'privacy', 'copyright', 'scam', 'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** O que a pessoa pode denunciar: a mesa, um contato do SMS ou um item recebido. */
export type SafetyTarget =
  | { kind: 'table'; wsId: string; label: string }
  | {
      kind: 'contact';
      wsId: string;
      label: string;
      targetId: string;
      groupId: string;
      characterId?: string;
      /** Conversa entre jogadores; sem ele, o trecho vem do SMS da história. */
      channel?: 'chat';
    }
  | { kind: 'intel'; wsId: string; label: string; targetId: string };

export interface Block {
  id: string;
  kind: 'table' | 'contact';
  wsId: string;
  targetId: string;
  label: string;
}

class SafetyService {
  private static instance: SafetyService;

  public static getInstance(): SafetyService {
    if (!SafetyService.instance) SafetyService.instance = new SafetyService();
    return SafetyService.instance;
  }

  private uid(): string {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Sessão encerrada.');
    return uid;
  }

  async report(target: SafetyTarget, reason: ReportReason, note: string): Promise<void> {
    const { label: _label, ...payload } = target;
    await callFunction('reportContent', { ...payload, reason, note });
  }

  /** Sai da mesa; com `block`, convites futuros dela são recusados. */
  async leaveTable(wsId: string, block: boolean): Promise<void> {
    await callFunction('leaveTable', { wsId, block });
  }

  /** Esconde as mensagens de um contato do SMS, só para esta conta. */
  async blockContact(target: Extract<SafetyTarget, { kind: 'contact' }>): Promise<void> {
    await setDoc(doc(db, 'users', this.uid(), 'blocks', `contact_${target.targetId}`), {
      kind: 'contact',
      wsId: target.wsId,
      targetId: target.targetId,
      label: target.label.slice(0, 120),
      createdAt: serverTimestamp(),
    });
  }

  async unblock(blockId: string): Promise<void> {
    await deleteDoc(doc(db, 'users', this.uid(), 'blocks', blockId));
  }

  subscribeBlocks(callback: (blocks: Block[]) => void): () => void {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      callback([]);
      return () => undefined;
    }
    return onSnapshot(
      collection(db, 'users', uid, 'blocks'),
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Block)),
      (err) => console.warn('[SafetyService] blocks listener error:', err.code || err),
    );
  }
}

export const safetyService = SafetyService.getInstance();
