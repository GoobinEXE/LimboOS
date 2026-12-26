import { useEffect, useMemo, useState } from 'react';
import { byPresence, presenceStateOf, type PresenceState } from '../../lib/tableSettings';
import { tableService } from '../../services/TableService';
import type { Group } from '../../types/player';
import type { TableMateInfo, TablePresence } from '../../types/table';
import { whenScopeReady } from '../lib/whenScopeReady';

/** A presença vence pelo relógio: sem snapshot novo, só reavaliar tira do "online" quem sumiu. */
const CLOCK_TICK_MS = 10_000;

export interface TableMate {
  characterId: string;
  /** Conta do colega, para a mensagem direta. */
  uid: string;
  codinome: string;
  state: PresenceState;
  /** ms do último sinal; null para quem nunca abriu o app nesta mesa. */
  lastSeen: number | null;
}

export interface TableRoster {
  id: string;
  name: string;
  /** A primeira resposta da presença já chegou. */
  ready: boolean;
  /** Na sessão, depois online fora dela, depois fora; dentro de cada grupo, por codinome. */
  mates: TableMate[];
  /** Colegas sem nome conhecido: nunca deram sinal e a lista do servidor não respondeu. */
  unnamed: number;
}

interface RosterAgent {
  wsId: string | undefined;
  characterId: string | undefined;
}

/** Colegas das mesas da missão ativa, sem o próprio agente. */
export function useTableRoster(tables: readonly Group[], { wsId, characterId }: RosterAgent): TableRoster[] {
  const [presence, setPresence] = useState<Record<string, Map<string, TablePresence>>>({});
  const [named, setNamed] = useState<Record<string, TableMateInfo[]>>({});
  const [now, setNow] = useState(() => Date.now());
  const tableKey = tables.map((table) => table.id).join(',');

  useEffect(() => {
    if (!wsId || !tableKey) return;
    const stops = tableKey.split(',').map((groupId) =>
      whenScopeReady(wsId, () =>
        tableService.subscribePresence(groupId, (byCharacter) => {
          setNow(Date.now());
          setPresence((prev) => ({ ...prev, [groupId]: byCharacter }));
        }),
      ),
    );
    return () => {
      stops.forEach((stop) => stop());
      setPresence({});
    };
  }, [wsId, tableKey]);

  // Quem nunca deu sinal só tem nome no servidor; a consulta sai apenas quando falta algum.
  const nameless = tables
    .filter((table) => {
      const signals = presence[table.id];
      return signals && (table.characterSlots || []).some((s) => s.characterId !== characterId && !signals.get(s.characterId)?.codinome);
    })
    .map((table) => `${table.id}:${table.characterSlots.length}`)
    .join(',');
  useEffect(() => {
    if (!wsId || !characterId || !nameless) return;
    let live = true;
    const stops = nameless.split(',').map((entry) => {
      const groupId = entry.slice(0, entry.lastIndexOf(':'));
      return whenScopeReady(wsId, () => {
        tableService
          .listMates(groupId, characterId)
          .then((mates) => live && setNamed((prev) => ({ ...prev, [groupId]: mates })))
          .catch((err) => console.warn('[useTableRoster] nomes:', err));
        return () => {};
      });
    });
    return () => {
      live = false;
      stops.forEach((stop) => stop());
    };
  }, [wsId, characterId, nameless]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return useMemo(
    () =>
      tables.map((table) => {
        const signals = presence[table.id];
        const slots = new Map((table.characterSlots || []).map((slot) => [slot.characterId, slot.uid]));
        if (characterId) slots.delete(characterId);
        const mates: TableMate[] = [];
        let unnamed = 0;
        for (const [id, uid] of slots) {
          const signal = signals?.get(id);
          const codinome = signal?.codinome || named[table.id]?.find((mate) => mate.characterId === id)?.codinome;
          if (!codinome) {
            unnamed += 1;
            continue;
          }
          mates.push({
            characterId: id,
            uid,
            codinome,
            state: presenceStateOf(signal, table, now),
            lastSeen: signal?.lastSeenAt?.toMillis() ?? null,
          });
        }
        mates.sort((a, b) => byPresence(a.state, b.state) || a.codinome.localeCompare(b.codinome));
        return { id: table.id, name: table.name, ready: Boolean(signals), mates, unnamed };
      }),
    [tables, presence, named, now, characterId],
  );
}
