import type { Timestamp } from 'firebase/firestore';
import type { IntelType } from './intel';

/**
 * Mesa = esquadrão (`workspaces/{ws}/groups/{g}`). Aqui ficam os tipos das
 * subcoleções da mesa: presença dos agentes e entregas entre jogadores.
 */

/**
 * Entrega de documento entre jogadores da mesa: `approval` (padrão) espera o
 * mestre decidir cada pedido; `free` libera na hora; `off` desliga.
 */
export type TransferPolicy = 'approval' | 'free' | 'off';

export const DEFAULT_TRANSFER_POLICY: TransferPolicy = 'approval';

/** `groups/{g}/presence/{characterId}`: escrito pelo aparelho do próprio jogador. */
export interface TablePresence {
  characterId: string;
  uid: string;
  codinome: string;
  campaignId: string | null;
  online: boolean;
  lastSeenAt: Timestamp | null;
}

/** Colega de mesa devolvido por `listTableMates`, esteja ou não com o app aberto. */
export interface TableMateInfo {
  characterId: string;
  codinome: string;
  /** Joga a mesma missão; sem isso o servidor recusa a entrega. */
  sameMission: boolean;
}

/** `groups/{g}/chat/{id}`: conversa entre jogadores, fora da ficção. O mestre não lê. */
export interface TableChatMessage {
  id: string;
  groupId: string;
  /** `['table']` para a mesa toda ou `[uid do autor, uid do destinatário]`. */
  audience: string[];
  uid: string;
  characterId: string;
  codinome: string;
  toCharacterId: string | null;
  text: string;
  /** Nulo até o servidor confirmar o envio. */
  createdAt: Timestamp | null;
}

/** Nota do bloco pessoal (`characters/{c}/notes`) ou da mesa (`groups/{g}/notes`). */
export interface PlayerNote {
  id: string;
  /** Mesa da nota; null no bloco pessoal. */
  groupId: string | null;
  text: string;
  /** Sobe de um em um; o servidor recusa quem editou uma versão velha. */
  rev: number;
  /** Último a editar; só nas notas da mesa. */
  characterId?: string;
  codinome?: string;
  updatedAt: Timestamp | null;
}

export type IntelTransferStatus = 'pending' | 'approved' | 'denied' | 'cancelled';

/** `groups/{g}/transfers/{id}`: só as Functions escrevem. */
export interface IntelTransfer {
  id: string;
  status: IntelTransferStatus;
  intelId: string;
  intelTitle: string;
  intelType: IntelType | null;
  campaignId: string | null;
  fromUid: string;
  fromCharacterId: string;
  fromCodinome: string;
  toUid: string;
  toCharacterId: string;
  toCodinome: string;
  createdAt: Timestamp | null;
  decidedAt: Timestamp | null;
  /** uid do mestre que decidiu; null na entrega livre e no cancelamento. */
  decidedBy: string | null;
}

/**
 * Motivos de recusa do servidor (`HttpsError.details.reason`) em
 * `requestIntelTransfer` e `decideIntelTransfer`.
 */
export type TransferErrorReason =
  | 'transfers-off'
  | 'not-at-table'
  | 'other-mission'
  | 'recipient-offline'
  | 'not-owned'
  | 'already-owned'
  | 'not-transferable'
  | 'duplicate'
  | 'too-many'
  | 'not-pending';
