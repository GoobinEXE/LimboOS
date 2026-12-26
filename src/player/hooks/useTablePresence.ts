import { useCallback, useEffect, useRef } from 'react';
import { getOnlineStatus } from '../../lib/connectivity';
import { PRESENCE_HEARTBEAT_MS } from '../../lib/tableSettings';
import { getTenantScope, onTenantScopeChange } from '../../lib/tenantScope';
import { tableService } from '../../services/TableService';
import type { Group, PlayerData } from '../../types/player';
import { whenScopeReady } from '../lib/whenScopeReady';
import { isAppVisible, onAppVisibilityChange } from '../lib/appVisibility';

/** Sem rede a gravação de saída só confirma quando o sinal volta; sair não pode esperar por isso. */
const LEAVE_TIMEOUT_MS = 1500;

/**
 * Sinal de presença do agente em todas as mesas dele, com a missão em que está (ou
 * nenhuma): ao entrar, a cada `PRESENCE_HEARTBEAT_MS` com o app na tela, e
 * `online: false` ao sair. A mesma conta aberta em dois aparelhos continua presente
 * quando um deles fecha.
 *
 * Devolve `leave`, que publica a saída na hora. Trocar de agente e sair da conta
 * chamam antes de soltar a pasta e o login: no cleanup do efeito já não há permissão.
 */
export function useTablePresence(playerData: PlayerData | null, tables: readonly Group[]): () => Promise<void> {
  const uid = playerData?.uid;
  const characterId = playerData?.activeCharacterId;
  const codinome = playerData?.character?.codinome;
  const wsId = playerData?.character?.workspaceId;
  const campaignId = playerData?.character?.campaignId ?? null;
  const tableKey = tables.map((table) => table.id).join(',');
  const leaveRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    if (!uid || !characterId || !wsId || !tableKey) return;
    const groupIds = tableKey.split(',');
    let visible = isAppVisible();
    let announced = false;
    let left = false;

    const publish = async (online: boolean): Promise<void> => {
      // Com outra pasta ativa (ou nenhuma), a referência apontaria para a mesa errada.
      if (getTenantScope()?.wsId !== wsId) return;
      announced = online;
      await Promise.all(
        groupIds.map((groupId) =>
          tableService
            .publishPresence(groupId, { characterId, uid, codinome: codinome ?? '', campaignId, online })
            .catch((err) => console.warn('[Presença]', err)),
        ),
      );
    };
    // Sem rede não adianta enfileirar sinais: o próximo sai quando ela voltar.
    const announce = () => {
      if (!left && visible && getOnlineStatus()) void publish(true);
    };

    // Outro aparelho da conta saiu e marcou o agente como fora. O intervalo evita que
    // dois aparelhos se respondam sem parar.
    let lastAgain = 0;
    const announceAgain = () => {
      if (!announced || Date.now() - lastAgain < 5_000) return;
      lastAgain = Date.now();
      announce();
    };

    const stopVisibility = onAppVisibilityChange((next) => {
      if (left || next === visible) return;
      visible = next;
      if (next) announce();
      else if (announced) void publish(false);
    });
    // A pasta pode estar sendo reassinada quando as mesas chegam.
    const stopScope = onTenantScopeChange(() => {
      if (!announced) announce();
    });
    window.addEventListener('online', announce);
    const heartbeat = setInterval(() => {
      // Aviso de volta perdido (o ouvinte nativo chega depois): vale o que está na tela.
      visible = visible || isAppVisible();
      announce();
    }, PRESENCE_HEARTBEAT_MS);
    announce();
    const stopWatching = groupIds.map((groupId) =>
      whenScopeReady(wsId, () => tableService.watchOwnAbsence(groupId, characterId, announceAgain)),
    );

    const leave = async (): Promise<void> => {
      if (left) return;
      left = true;
      if (announced) await publish(false);
    };
    leaveRef.current = leave;

    return () => {
      clearInterval(heartbeat);
      window.removeEventListener('online', announce);
      stopScope();
      stopVisibility();
      stopWatching.forEach((stop) => stop());
      if (leaveRef.current === leave) leaveRef.current = null;
      void leave();
    };
  }, [uid, characterId, codinome, wsId, campaignId, tableKey]);

  return useCallback(async () => {
    const leaving = leaveRef.current?.();
    if (!leaving) return;
    await Promise.race([leaving, new Promise<void>((resolve) => setTimeout(resolve, LEAVE_TIMEOUT_MS))]);
  }, []);
}
