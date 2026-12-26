import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Toast } from '../../components/ToastNotification';
import type { PlayerDeviceType } from '../../data/campaigns';
import { haptic } from '../../lib/native/haptics';
import { tableService } from '../../services/TableService';
import type { Group, PlayerData } from '../../types/player';
import type { IntelTransferStatus } from '../../types/table';
import type { SentTransfer } from '../types';
import { whenScopeReady } from '../lib/whenScopeReady';

/** Folga para o relógio do aparelho ao separar decisão desta sessão de decisão antiga. */
const CLOCK_SLACK_MS = 15_000;

/**
 * Pedidos de entrega do agente nas mesas da missão ativa, do mais novo ao mais
 * antigo. Avisa quando o mestre decide um pedido com o app aberto.
 */
export function useSentTransfers(
  playerData: PlayerData | null,
  tables: readonly Group[],
  addToast: (toast: Omit<Toast, 'id'>) => void,
  device: PlayerDeviceType,
): SentTransfer[] {
  const { t } = useTranslation('player');
  const uid = playerData?.uid;
  const characterId = playerData?.activeCharacterId;
  const wsId = playerData?.character?.workspaceId;
  const tableKey = tables.map((table) => table.id).join(',');
  const [byTable, setByTable] = useState<Record<string, SentTransfer[]>>({});

  const announceRef = useRef<(transfer: SentTransfer) => void>(() => undefined);
  announceRef.current = (transfer) => {
    const approved = transfer.status === 'approved';
    haptic(approved ? 'medium' : 'light');
    addToast({
      type: 'tape',
      title: t(approved ? 'transfer.toast.approved' : 'transfer.toast.denied'),
      subtitle: t('transfer.toast.decidedSub', { name: transfer.toCodinome, title: transfer.intelTitle }),
      ...(device === 'standard' ? { variant: 'neutral' as const } : { icon: approved ? '[OK]' : '[X]' }),
    });
  };

  useEffect(() => {
    if (!uid || !characterId || !wsId || !tableKey) return;
    const openedAt = Date.now();

    const stops = tableKey.split(',').map((groupId) => {
      // null até a primeira resposta: o que já estava decidido ao abrir não vira aviso.
      let known: Map<string, IntelTransferStatus> | null = null;
      return whenScopeReady(wsId, () =>
        tableService.subscribeSentTransfers(groupId, uid, (transfers) => {
          const own = transfers
            .filter((transfer) => transfer.fromCharacterId === characterId)
            .map((transfer) => ({ ...transfer, groupId }));
          for (const transfer of own) {
            const decided = transfer.status === 'approved' || transfer.status === 'denied';
            if (!decided || known?.get(transfer.id) !== 'pending') continue;
            // O cache pode abrir com "esperando" um pedido decidido com o app fechado.
            const decidedAt = transfer.decidedAt?.toMillis() ?? Date.now();
            if (decidedAt >= openedAt - CLOCK_SLACK_MS) announceRef.current(transfer);
          }
          known = new Map(own.map((transfer) => [transfer.id, transfer.status]));
          setByTable((prev) => ({ ...prev, [groupId]: own }));
        }),
      );
    });

    return () => {
      stops.forEach((stop) => stop());
      setByTable({});
    };
  }, [uid, characterId, wsId, tableKey]);

  return useMemo(
    () =>
      Object.values(byTable)
        .flat()
        .sort((a, b) => (b.createdAt?.toMillis() ?? Infinity) - (a.createdAt?.toMillis() ?? Infinity)),
    [byTable],
  );
}
