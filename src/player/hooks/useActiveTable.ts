import { useEffect, useMemo, useState } from 'react';
import { tablesForAgent } from '../../lib/tableSettings';
import { groupService } from '../../services/GroupService';
import type { Group, PlayerData } from '../../types/player';
import { whenScopeReady } from '../lib/whenScopeReady';

export interface ActiveTableState {
  /** Todas as mesas do agente na pasta; o aparelho LCD usa para o SMS. */
  agentGroups: Group[];
  /** As mesas do agente já chegaram (ou ele não tem pasta). */
  groupsReady: boolean;
  /** Mesas do agente que jogam a missão ativa. */
  tables: Group[];
  /** Mesa que define o aparelho e os mini-apps desta sessão. */
  activeTable: Group | null;
}

const NO_GROUPS: Group[] = [];

/** Assina as mesas do agente uma vez por sessão e acha a que joga a missão ativa. */
export function useActiveTable(playerData: PlayerData | null): ActiveTableState {
  const uid = playerData?.uid;
  const characterId = playerData?.activeCharacterId;
  const wsId = playerData?.character?.workspaceId;
  const campaignId = playerData?.character?.campaignId;
  const key = uid && characterId && wsId ? `${uid}/${characterId}/${wsId}` : null;
  const [loaded, setLoaded] = useState<{ key: string; groups: Group[] } | null>(null);

  useEffect(() => {
    if (!key || !uid || !characterId || !wsId) {
      setLoaded(null);
      return;
    }
    return whenScopeReady(wsId, () =>
      groupService.subscribeToGroupsForCharacter(characterId, (groups) => setLoaded({ key, groups }), uid),
    );
  }, [key, uid, characterId, wsId]);

  const agentGroups = key && loaded?.key === key ? loaded.groups : NO_GROUPS;
  const tables = useMemo(
    () => tablesForAgent(agentGroups, characterId, campaignId),
    [agentGroups, characterId, campaignId],
  );

  return {
    agentGroups,
    groupsReady: !key || loaded?.key === key,
    tables,
    activeTable: tables[0] ?? null,
  };
}
