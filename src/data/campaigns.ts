import type { CampaignFeatures } from '../types/workspace';

/** `standard` é o layout genérico, para qualquer sistema; os outros dois são temas de época. */
export type PlayerDeviceType = 'walkman' | 'nokia' | 'standard';

export const PLAYER_DEVICES: readonly PlayerDeviceType[] = ['standard', 'walkman', 'nokia'];

/** Aparelho das missões novas. As antigas sem `playerType` continuam no Runman. */
export const DEFAULT_NEW_MISSION_DEVICE: PlayerDeviceType = 'standard';

/**
 * Valor gravado → aparelho conhecido por esta versão do app. Ausente é Runman (missões
 * antigas); valor que esta versão não conhece abre no layout padrão em vez de quebrar.
 */
export function normalizeDevice(value: unknown): PlayerDeviceType {
  if (value == null || value === '') return 'walkman';
  return PLAYER_DEVICES.includes(value as PlayerDeviceType) ? (value as PlayerDeviceType) : 'standard';
}

export interface Campaign {
  id: string;
  name: string;
  description: string;
  location: string;
  year: string;
  rpgSystem: string;
  status: 'Ativa' | 'Arquivada' | 'Bloqueada';
  imageUrl: string;
  playerType?: PlayerDeviceType;
  /** Mini-apps narrativos ligados nesta campanha (ausente = todos desligados). */
  features?: Partial<CampaignFeatures>;
}

/**
 * Campanhas carregadas da pasta ativa (preenchido pelo CampaignService). Serve
 * para resoluções síncronas por id, como o aparelho da missão.
 */
const registry = new Map<string, Campaign>();

export function registerCampaigns(list: Campaign[]): void {
  list.forEach((c) => registry.set(c.id, c));
}

export function listRegisteredCampaigns(): Campaign[] {
  return Array.from(registry.values());
}

export function clearCampaignRegistry(): void {
  registry.clear();
}

export function getCampaignById(id: string | undefined): Campaign | undefined {
  if (!id) return undefined;
  return registry.get(id);
}

/** Aparelho da mesa na sessão do jogador: vale mais que o da missão (src/lib/tableSettings.ts). */
let sessionDevice: { campaignId: string; device: PlayerDeviceType } | null = null;

export function setSessionDevice(next: { campaignId: string; device: PlayerDeviceType } | null): void {
  sessionDevice = next;
}

export function resolveCampaignPlatform(campaignId: string | undefined): PlayerDeviceType {
  if (sessionDevice && sessionDevice.campaignId === campaignId) return sessionDevice.device;
  return normalizeDevice(getCampaignById(campaignId)?.playerType);
}
