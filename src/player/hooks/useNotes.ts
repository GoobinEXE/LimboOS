import { useEffect, useMemo, useState } from 'react';
import { tableTalkService, type NotePad, type TalkAuthor } from '../../services/TableTalkService';
import type { PlayerNote } from '../../types/table';
import { whenScopeReady } from '../lib/whenScopeReady';

export interface NoteShelf {
  pad: NotePad;
  /** `undefined` enquanto carrega; `null` quando a leitura falhou. */
  notes: PlayerNote[] | null | undefined;
}

/** Notas do agente e das mesas dele, ao vivo enquanto o bloco está aberto. */
export function useNotes(author: TalkAuthor, wsId: string | undefined, tableIds: readonly string[]) {
  const { uid, characterId, codinome } = author;
  const [byPad, setByPad] = useState<Record<string, PlayerNote[] | null>>({});
  const tableKey = tableIds.join(',');

  const pads = useMemo(() => {
    const me = { uid, characterId, codinome };
    return {
      own: { kind: 'own', author: me } as NotePad,
      tables: (tableKey ? tableKey.split(',') : []).map((groupId): NotePad & { kind: 'table' } => ({ kind: 'table', groupId, author: me })),
    };
  }, [uid, characterId, codinome, tableKey]);

  useEffect(() => {
    const keep = (key: string) => (notes: PlayerNote[] | null) => setByPad((prev) => ({ ...prev, [key]: notes }));
    const stops = [tableTalkService.subscribeNotes(pads.own, keep('own'))];
    if (wsId) {
      for (const pad of pads.tables) {
        stops.push(whenScopeReady(wsId, () => tableTalkService.subscribeNotes(pad, keep(pad.groupId))));
      }
    }
    return () => stops.forEach((stop) => stop());
  }, [pads, wsId]);

  return {
    own: { pad: pads.own, notes: byPad.own } as NoteShelf,
    tables: pads.tables.map((pad): NoteShelf => ({ pad, notes: byPad[pad.groupId] })),
  };
}
