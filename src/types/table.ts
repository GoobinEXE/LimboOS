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
