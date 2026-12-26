import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Toast } from '../../components/ToastNotification';
import type { PlayerDeviceType } from '../../data/campaigns';
import { haptic } from '../../lib/native/haptics';
import type { IntelBase, IntelManager } from '../../services/IntelEngine';
import type { TransferArrival } from '../../services/PlayerSyncService';

/**
 * Aviso de cópia recebida de outro agente. A chegada espera o item resolver na
 * coleção, para o aviso levar o título e o botão que abre o documento.
 */
export function useReceivedTransfers(
  characterId: string | undefined,
  intelManager: IntelManager | null,
  addToast: (toast: Omit<Toast, 'id'>) => void,
  onOpen: (intel: IntelBase) => void,
  device: PlayerDeviceType,
): (arrival: TransferArrival) => void {
  const { t } = useTranslation('player');
  const [arrivals, setArrivals] = useState<TransferArrival[]>([]);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const deviceRef = useRef(device);
  deviceRef.current = device;

  useEffect(() => setArrivals([]), [characterId]);

  useEffect(() => {
    if (!intelManager || arrivals.length === 0) return;
    const resolved = arrivals.filter((arrival) => intelManager.get(arrival.intelId));
    if (resolved.length === 0) return;
    setArrivals((prev) => prev.filter((arrival) => !resolved.includes(arrival)));
    haptic('medium');
    for (const arrival of resolved) {
      const intel = intelManager.get(arrival.intelId);
      if (!intel) continue;
      addToast({
        type: 'tape',
        title: t('transfer.toast.received'),
        // Quem entregou pode ter excluído a conta: sem nome, vai só o título.
        subtitle: arrival.fromCodinome
          ? t('transfer.toast.receivedSub', { name: arrival.fromCodinome, title: intel.title })
          : intel.title,
        ...(deviceRef.current === 'standard' ? { variant: 'neutral' as const } : { icon: '[+]' }),
        action: { label: t('transfer.toast.open'), onClick: () => onOpenRef.current(intel) },
      });
    }
  }, [arrivals, intelManager, addToast, t]);

  return useCallback((arrival) => setArrivals((prev) => [...prev, arrival]), []);
}
