import { useEffect, useMemo, useRef, useState } from 'react';
import { tableService } from '../../services/TableService';
import type { Group } from '../../types/player';
import type { IntelTransfer } from '../../types/table';

/** Folga entre o relógio deste aparelho e o do servidor ao comparar com `createdAt`. */
const CLOCK_SLACK_MS = 10_000;

export interface PendingTransfers {
  byGroup: ReadonlyMap<string, IntelTransfer[]>;
  total: number;
}

/**
 * Pedidos de entrega à espera do mestre em todas as mesas da pasta. `onNew` só
 * dispara para pedido que chega com o painel aberto: o primeiro retrato de cada
 * mesa é o que já estava lá, e a data descarta o que o cache local ainda não
 * tinha nesse primeiro retrato.
 */
export function usePendingTransfers(
  groups: readonly Group[],
  onNew?: (transfer: IntelTransfer, groupId: string) => void,
): PendingTransfers {
  const [byGroup, setByGroup] = useState<ReadonlyMap<string, IntelTransfer[]>>(() => new Map());
  const onNewRef = useRef(onNew);
  onNewRef.current = onNew;
  const subsRef = useRef(new Map<string, () => void>());
  const key = groups.map((g) => g.id).sort().join('|');

  useEffect(() => {
    const subs = subsRef.current;
    const wanted = new Set(key ? key.split('|') : []);

    subs.forEach((unsub, groupId) => {
      if (wanted.has(groupId)) return;
      unsub();
      subs.delete(groupId);
      setByGroup((prev) => {
        const next = new Map(prev);
        next.delete(groupId);
        return next;
      });
    });

    wanted.forEach((groupId) => {
      if (subs.has(groupId)) return;
      const openedAt = Date.now();
      let seen: Set<string> | null = null;
      const unsub = tableService.subscribePendingTransfers(groupId, (transfers) => {
        if (seen) {
          const known = seen;
          transfers
            .filter((tr) => !known.has(tr.id) && (tr.createdAt?.toMillis() ?? Infinity) >= openedAt - CLOCK_SLACK_MS)
            .forEach((tr) => onNewRef.current?.(tr, groupId));
        }
        seen = new Set([...(seen ?? []), ...transfers.map((tr) => tr.id)]);
        const ordered = [...transfers].sort(
          (a, b) => (a.createdAt?.toMillis() ?? Infinity) - (b.createdAt?.toMillis() ?? Infinity),
        );
        setByGroup((prev) => new Map(prev).set(groupId, ordered));
      });
      subs.set(groupId, unsub);
    });
  }, [key]);

  // As assinaturas atravessam mudanças de `key`; só caem todas ao desmontar.
  useEffect(() => {
    const subs = subsRef.current;
    return () => {
      subs.forEach((unsub) => unsub());
      subs.clear();
    };
  }, []);

  return useMemo(
    () => ({ byGroup, total: [...byGroup.values()].reduce((sum, list) => sum + list.length, 0) }),
    [byGroup],
  );
}
