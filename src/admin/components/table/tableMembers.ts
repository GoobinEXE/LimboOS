import { useMemo } from 'react';
import { presenceStateOf, type PresenceState } from '../../../lib/tableSettings';
import type { CharacterData, Group, MasterAccount } from '../../../types/player';
import type { PresenceByCharacter } from '../../hooks/useTablePresence';
import { adminT } from '../../lib/adminText';
import { masterAccountLabel } from '../../lib/entityLabels';

export type CharacterEntry = { uid: string; char: CharacterData };

/** Agente de uma vaga da mesa, já cruzado com a conta e a presença. */
export interface TableMember {
  /** `uid_characterId`, o mesmo formato de `agentStatusByKey` e do inventário. */
  key: string;
  uid: string;
  characterId: string;
  character: CharacterData;
  codinome: string;
  playerName: string;
  /** Na sessão, online fora dela ou sem sinal: a mesma regra que os jogadores veem. */
  state: PresenceState;
  online: boolean;
  /** Último sinal do aparelho nesta mesa; null enquanto o agente nunca deu sinal. */
  lastSeenMs: number | null;
  /** Último login da conta, para quem ainda não tem sinal de presença. */
  lastLoginMs: number | null;
}

export const memberKey = (uid: string, characterId: string) => `${uid}_${characterId}`;

/**
 * Agentes das vagas da mesa, na ordem em que entraram. Vaga de agente apagado,
 * arquivado ou fora do alcance do co-mestre fica de fora e conta em `unresolved`.
 */
export function useTableMembers(
  group: Group | null,
  characters: readonly CharacterEntry[],
  accounts: readonly MasterAccount[],
  presence: PresenceByCharacter,
  now: number,
): { members: TableMember[]; unresolved: number } {
  return useMemo(() => {
    const charByKey = new Map(characters.map(({ uid, char }) => [memberKey(uid, char.id), char]));
    const accountByUid = new Map(accounts.map((a) => [a.uid, a]));
    const slots = group?.characterSlots || [];
    const members: TableMember[] = [];
    slots.forEach((slot) => {
      const key = memberKey(slot.uid, slot.characterId);
      const character = charByKey.get(key);
      if (!character || character.archived) return;
      const signal = presence.get(slot.characterId);
      const state = presenceStateOf(signal, group, now);
      const account = accountByUid.get(slot.uid);
      members.push({
        key,
        uid: slot.uid,
        characterId: slot.characterId,
        character,
        codinome: character.codinome?.trim() || adminT('entity.agentNoCodename'),
        playerName: masterAccountLabel(account, adminT('entity.accountNoName')),
        state,
        online: state !== 'away',
        lastSeenMs: signal ? signal.lastSeenAt?.toMillis() ?? now : null,
        lastLoginMs: account?.lastLogin?.toMillis?.() ?? null,
      });
    });
    return { members, unresolved: slots.length - members.length };
  }, [group, characters, accounts, presence, now]);
}

/** Duas letras para as marcas compactas ("Olho de Vidro" → OV). */
export function agentInitials(codinome: string): string {
  const words = codinome.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

/** "2 na sessão, 1 online fora dela, 1 fora", sem os grupos vazios. */
export function presenceSummary(entries: readonly { state: PresenceState }[]): string {
  return (['session', 'table', 'away'] as const)
    .map((state) => ({ state, n: entries.filter((entry) => entry.state === state).length }))
    .filter(({ n }) => n > 0)
    .map(({ state, n }) => adminT(`table.presenceCount.${state}`, { n }))
    .join(', ');
}
