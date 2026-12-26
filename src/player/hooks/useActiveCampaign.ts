import { useState, useEffect, useMemo } from 'react';
import { campaignService } from '../../services/CampaignService';
import { setSessionDevice, type Campaign, type PlayerDeviceType } from '../../data/campaigns';
import { resolveDevice } from '../../lib/tableSettings';
import { scopeCoversCampaign } from '../../lib/tenantScope';
import type { Group, PlayerData } from '../../types/player';

/**
 * Contrato universal de capacidades de dispositivo.
 * O motor de playback consulta capacidades, nunca o tipo do dispositivo:
 * um dispositivo futuro só precisa declarar o que suporta aqui.
 */
export interface DeviceCapabilities {
  supportsVideo: boolean;
}

const DEVICE_CAPABILITIES: Record<PlayerDeviceType, DeviceCapabilities> = {
  walkman: { supportsVideo: false },
  nokia: { supportsVideo: true },
  // Vídeo abre no leitor, como imagem e documento.
  standard: { supportsVideo: false },
};

/** Teto da espera por missão e mesas: sem rede, o aparelho da missão (ou o Runman) abre assim mesmo. */
const DEVICE_WAIT_MS = 4000;

export function getDeviceCapabilities(device: PlayerDeviceType): DeviceCapabilities {
  return DEVICE_CAPABILITIES[device];
}

/** `true` quando a chave já tem o que esperava, ou quando a espera passou do teto. */
function useSettledOrExpired(key: string | null, settled: boolean): boolean {
  const [expiredKey, setExpiredKey] = useState<string | null>(null);
  useEffect(() => {
    if (!key || settled) return;
    const timer = setTimeout(() => setExpiredKey(key), DEVICE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [key, settled]);
  return !key || settled || expiredKey === key;
}

/**
 * Missão ativa do agente e o aparelho da sessão. O aparelho vem da mesa, quando ela
 * define um, ou da missão; `deviceReady` só libera a tela depois que as duas chegaram,
 * para não abrir um aparelho e trocar em seguida.
 */
export function useActiveCampaign(
  playerData: PlayerData | null,
  activeTable: Group | null,
  groupsReady: boolean,
) {
  const [loadedCampaign, setLoadedCampaign] = useState<Campaign | null>(null);
  const [missingId, setMissingId] = useState<string | null>(null);
  const campaignId = playerData?.character?.campaignId;

  useEffect(() => {
    setMissingId(null);
    if (!campaignId) {
      setLoadedCampaign(null);
      return;
    }
    return campaignService.subscribeToActiveCampaigns((list) => {
      const found = list.find((c) => c.id === campaignId);
      if (found) setLoadedCampaign(found);
      // Lista vazia sem a missão no escopo é só a pasta reassinando, não missão arquivada.
      else if (scopeCoversCampaign(campaignId)) setMissingId(campaignId);
    });
  }, [campaignId]);

  // Ao trocar de missão, a anterior não pode emprestar aparelho nem mini-apps à nova.
  const activeCampaign = loadedCampaign?.id === campaignId ? loadedCampaign : null;
  // Agente ainda sem missão não tem época nem aparelho: fica no layout padrão.
  const device = campaignId ? resolveDevice(activeCampaign, activeTable) : 'standard';
  const campaignSettled = Boolean(activeCampaign) || missingId === campaignId;
  const deviceReady = useSettledOrExpired(
    playerData && campaignId ? `${playerData.activeCharacterId}:${campaignId}` : null,
    campaignSettled && groupsReady,
  );

  // Conquistas por aparelho resolvem a plataforma fora do React, pelo id da missão.
  useEffect(() => {
    setSessionDevice(campaignId && deviceReady ? { campaignId, device } : null);
    return () => setSessionDevice(null);
  }, [campaignId, device, deviceReady]);

  const isNokiaTheme = playerData !== null && device === 'nokia';
  const deviceCapabilities = getDeviceCapabilities(device);

  return { activeCampaign, device, deviceReady, isNokiaTheme, deviceCapabilities };
}

export function useShowNokiaShell(isNokiaTheme: boolean, screen: string) {
  return useMemo(
    () => isNokiaTheme && (screen === 'player' || screen === 'profile'),
    [isNokiaTheme, screen]
  );
}
