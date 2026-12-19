import { limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { callFunction } from '../lib/functions';
import { requireWsId, wsCollection, wsDoc } from '../lib/tenantScope';
import type { IntelTransfer, IntelTransferStatus, TablePresence } from '../types/table';

const TRANSFER_HISTORY_LIMIT = 80;

/**
 * Mesa em jogo: presença dos agentes, entrega de documentos entre jogadores e
 * anotações do mestre. Os campos da própria mesa continuam em `GroupService`.
 */
class TableService {
  private static instance: TableService;

  public static getInstance(): TableService {
    if (!TableService.instance) TableService.instance = new TableService();
    return TableService.instance;
  }

  /** Presença por `characterId`. Quem já saiu continua no mapa com `online: false`. */
  subscribePresence(groupId: string, callback: (byCharacter: Map<string, TablePresence>) => void): () => void {
    return onSnapshot(
      wsCollection('groups', groupId, 'presence'),
      (snap) =>
        callback(new Map(snap.docs.map((d) => [d.id, { ...d.data(), characterId: d.id } as TablePresence]))),
      (err) => {
        console.warn('[TableService] presence:', err);
        callback(new Map());
      },
    );
  }

  /** Sinal do aparelho do jogador. `online: false` avisa a saída sem esperar a janela vencer. */
  async publishPresence(
    groupId: string,
    presence: Pick<TablePresence, 'characterId' | 'uid' | 'codinome' | 'campaignId' | 'online'>,
  ): Promise<void> {
    await setDoc(wsDoc('groups', groupId, 'presence', presence.characterId), {
      ...presence,
      lastSeenAt: serverTimestamp(),
    });
  }

  /** Mestre: pedidos e histórico da mesa, do mais novo ao mais antigo. */
  subscribeTransfers(groupId: string, callback: (transfers: IntelTransfer[]) => void): () => void {
    return onSnapshot(
      query(wsCollection('groups', groupId, 'transfers'), orderBy('createdAt', 'desc'), limit(TRANSFER_HISTORY_LIMIT)),
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as IntelTransfer)),
      (err) => {
        console.warn('[TableService] transfers:', err);
        callback([]);
      },
    );
  }

  /** Mestre: só o que espera decisão (contador e aviso fora da página da mesa). */
  subscribePendingTransfers(groupId: string, callback: (transfers: IntelTransfer[]) => void): () => void {
    return onSnapshot(
      query(wsCollection('groups', groupId, 'transfers'), where('status', '==', 'pending')),
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as IntelTransfer)),
      (err) => {
        console.warn('[TableService] pendingTransfers:', err);
        callback([]);
      },
    );
  }

  /** Jogador: pedidos que a conta enviou nesta mesa, do mais novo ao mais antigo. */
  subscribeSentTransfers(groupId: string, uid: string, callback: (transfers: IntelTransfer[]) => void): () => void {
    return onSnapshot(
      query(wsCollection('groups', groupId, 'transfers'), where('fromUid', '==', uid)),
      (snap) =>
        callback(
          snap.docs
            .map((d) => ({ ...d.data(), id: d.id }) as IntelTransfer)
            .sort((a, b) => (b.createdAt?.toMillis() ?? Infinity) - (a.createdAt?.toMillis() ?? Infinity)),
        ),
      (err) => {
        console.warn('[TableService] sentTransfers:', err);
        callback([]);
      },
    );
  }

  /** Jogador: pede para entregar uma cópia. Volta `approved` quando a mesa libera direto. */
  async requestTransfer(input: {
    groupId: string;
    fromCharacterId: string;
    toCharacterId: string;
    intelId: string;
  }): Promise<{ transferId: string; status: IntelTransferStatus }> {
    return callFunction('requestIntelTransfer', { wsId: requireWsId(), ...input });
  }

  async cancelTransfer(groupId: string, transferId: string): Promise<void> {
    await callFunction('cancelIntelTransfer', { wsId: requireWsId(), groupId, transferId });
  }

  /** Mestre: decide um pedido. Aprovar copia o documento para o destinatário. */
  async decideTransfer(
    groupId: string,
    transferId: string,
    approve: boolean,
  ): Promise<{ status: IntelTransferStatus }> {
    return callFunction('decideIntelTransfer', { wsId: requireWsId(), groupId, transferId, approve });
  }

  /** Anotações do mestre: documento à parte, porque os jogadores leem o documento da mesa. */
  subscribeGmNotes(groupId: string, callback: (notes: string) => void): () => void {
    return onSnapshot(
      wsDoc('groups', groupId, 'gm', 'notes'),
      (snap) => callback(String(snap.data()?.text ?? '')),
      (err) => console.warn('[TableService] gmNotes:', err),
    );
  }

  async saveGmNotes(groupId: string, text: string): Promise<void> {
    await setDoc(wsDoc('groups', groupId, 'gm', 'notes'), { text, updatedAt: serverTimestamp() });
  }
}

export const tableService = TableService.getInstance();
