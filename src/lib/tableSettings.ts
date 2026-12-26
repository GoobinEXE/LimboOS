import { DEFAULT_CAMPAIGN_FEATURES, type CampaignFeatures } from '../types/workspace';
import { normalizeDevice, type Campaign, type PlayerDeviceType } from '../data/campaigns';
import { toServerTime } from './serverClock';
import type { Group } from '../types/player';
import { DEFAULT_TRANSFER_POLICY, type TablePresence, type TransferPolicy } from '../types/table';

/** Intervalo do sinal de presença do aparelho do jogador. */
export const PRESENCE_HEARTBEAT_MS = 60_000;
/** Sem sinal por mais que isso, o agente conta como fora. */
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

/** Todas as mesas do agente, em qualquer missão: é nelas que o aparelho dá sinal. */
export function seatsOfAgent(groups: readonly Group[], characterId: string | null | undefined): Group[] {
  return characterId ? groups.filter((g) => hasSlot(g, characterId)) : [];
}

/** Aparelho que o jogador vê: o da mesa, quando definido, ou o da missão. */
export function resolveDevice(
  campaign: Pick<Campaign, 'playerType'> | null | undefined,
  table: Pick<Group, 'playerType'> | null | undefined,
): PlayerDeviceType {
  return normalizeDevice(table?.playerType ?? campaign?.playerType);
}

/** Mini-apps liberados: os da missão com as exceções da mesa por cima. */
export function resolveFeatures(
  campaign: Pick<Campaign, 'features'> | null | undefined,
  table: Pick<Group, 'features'> | null | undefined,
): CampaignFeatures {
  return { ...DEFAULT_CAMPAIGN_FEATURES, ...(campaign?.features || {}), ...(table?.features || {}) };
}

/** SMS: o Nokaute sempre tem, o Runman nunca, o padrão só com Mensagens ligadas. */
export function hasSms(
  device: PlayerDeviceType,
  features: Partial<Pick<CampaignFeatures, 'sms'>> | null | undefined,
): boolean {
  if (device === 'nokia') return true;
  return device === 'standard' && Boolean(features?.sms);
}

export function transferPolicyOf(group: Pick<Group, 'transferPolicy'> | null | undefined): TransferPolicy {
  return group?.transferPolicy ?? DEFAULT_TRANSFER_POLICY;
}

export function isPresenceOnline(presence: TablePresence | null | undefined, now = Date.now()): boolean {
  if (!presence?.online) return false;
  // Escrita local ainda sem carimbo do servidor: o sinal acabou de sair deste aparelho.
  const seenAt = presence.lastSeenAt?.toMillis();
  return seenAt === undefined || toServerTime(now) - seenAt < PRESENCE_WINDOW_MS;
}

/**
 * `session`: app aberto na missão ativa da mesa. `table`: app aberto, mas em outra missão ou
 * em nenhuma. `away`: sem sinal. Vale igual para o mestre e para os jogadores.
 */
export type PresenceState = 'session' | 'table' | 'away';

export function presenceStateOf(
  presence: TablePresence | null | undefined,
  table: Pick<Group, 'campaignId'> | null | undefined,
  now = Date.now(),
): PresenceState {
  if (!presence || !isPresenceOnline(presence, now)) return 'away';
  return table?.campaignId && presence.campaignId === table.campaignId ? 'session' : 'table';
}

const PRESENCE_ORDER: Record<PresenceState, number> = { session: 0, table: 1, away: 2 };
export const byPresence = (a: PresenceState, b: PresenceState) => PRESENCE_ORDER[a] - PRESENCE_ORDER[b];
