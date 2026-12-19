import { DEFAULT_CAMPAIGN_FEATURES, type CampaignFeatures } from '../types/workspace';
import type { Campaign, PlayerDeviceType } from '../data/campaigns';
import type { Group } from '../types/player';
import { DEFAULT_TRANSFER_POLICY, type TablePresence, type TransferPolicy } from '../types/table';

/** Intervalo do sinal de presença do aparelho do jogador. */
export const PRESENCE_HEARTBEAT_MS = 60_000;
/** Sem sinal por mais que isso, o agente conta como fora. Espelho em backend/functions/transfers.js. */
export const PRESENCE_WINDOW_MS = 150_000;

function hasSlot(group: Group, characterId: string): boolean {
  return (group.characterSlots || []).some((slot) => slot.characterId === characterId);
}

/** Mesas do agente que jogam a missão dada (a ativa da mesa vem primeiro). */
export function tablesForAgent(
  groups: readonly Group[],
  characterId: string | null | undefined,
  campaignId: string | null | undefined,
): Group[] {
  if (!characterId || !campaignId) return [];
  return groups
    .filter(
      (g) =>
        hasSlot(g, characterId)
        && (g.campaignId === campaignId || (g.unlockedCampaigns || []).includes(campaignId)),
    )
    .sort((a, b) => Number(b.campaignId === campaignId) - Number(a.campaignId === campaignId));
}

/** Aparelho que o jogador vê: o da mesa, quando definido, ou o da missão. */
export function resolveDevice(
  campaign: Pick<Campaign, 'playerType'> | null | undefined,
  table: Pick<Group, 'playerType'> | null | undefined,
): PlayerDeviceType {
  return table?.playerType ?? campaign?.playerType ?? 'walkman';
}

/** Mini-apps liberados: os da missão com as exceções da mesa por cima. */
export function resolveFeatures(
  campaign: Pick<Campaign, 'features'> | null | undefined,
  table: Pick<Group, 'features'> | null | undefined,
): CampaignFeatures {
  return { ...DEFAULT_CAMPAIGN_FEATURES, ...(campaign?.features || {}), ...(table?.features || {}) };
}

export function transferPolicyOf(group: Pick<Group, 'transferPolicy'> | null | undefined): TransferPolicy {
  return group?.transferPolicy ?? DEFAULT_TRANSFER_POLICY;
}

export function isPresenceOnline(presence: TablePresence | null | undefined, now = Date.now()): boolean {
  if (!presence?.online) return false;
  // Escrita local ainda sem carimbo do servidor: o sinal acabou de sair deste aparelho.
  const seenAt = presence.lastSeenAt?.toMillis() ?? now;
  return now - seenAt < PRESENCE_WINDOW_MS;
}
