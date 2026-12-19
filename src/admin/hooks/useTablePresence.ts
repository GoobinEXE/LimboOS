import { useEffect, useState } from 'react';
import { tableService } from '../../services/TableService';
import type { TablePresence } from '../../types/table';

export type PresenceByCharacter = ReadonlyMap<string, TablePresence>;

const NO_PRESENCE: PresenceByCharacter = new Map();

/**
 * Presença das mesas dadas, por id da mesa. Desligada (`enabled` falso, painel
 * oculto) não mantém assinatura e conserva o último retrato.
 */
export function useTablesPresence(
  groupIds: readonly string[],
  enabled = true,
): ReadonlyMap<string, PresenceByCharacter> {
  const [byGroup, setByGroup] = useState<ReadonlyMap<string, PresenceByCharacter>>(() => new Map());
  const key = [...new Set(groupIds)].sort().join('|');

  useEffect(() => {
    if (!enabled || !key) return;
    const ids = key.split('|');
    setByGroup((prev) => new Map([...prev].filter(([id]) => ids.includes(id))));
    const unsubs = ids.map((id) =>
      tableService.subscribePresence(id, (presence) => {
        setByGroup((prev) => new Map(prev).set(id, presence));
      }),
    );
    return () => unsubs.forEach((unsub) => unsub());
  }, [key, enabled]);

  return byGroup;
}

export function useTablePresence(groupId: string | null | undefined, enabled = true): PresenceByCharacter {
  return useTablesPresence(groupId ? [groupId] : [], enabled).get(groupId ?? '') ?? NO_PRESENCE;
}
