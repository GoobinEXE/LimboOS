import { useCallback, useEffect, useMemo, useState } from 'react';
import { safetyService } from '../../services/SafetyService';
import { tableTalkService, type TalkAuthor } from '../../services/TableTalkService';
import type { TableChatMessage } from '../../types/table';
import { AGENT_KEYS, readAgentValue, writeAgentValue, type AgentRef } from '../lib/agentPersistence';
import { whenScopeReady } from '../lib/whenScopeReady';
import type { TableMate, TableRoster } from './useTableRoster';

export interface TableConversation {
  /** Id da mesa, ou `mesa/agente` na conversa direta. */
  id: string;
  groupId: string;
  name: string;
  /** Ausente na conversa da mesa toda. */
  mate?: TableMate;
  /** Da mais antiga à mais nova. */
  messages: TableChatMessage[];
  unread: number;
}

interface UseTableChatOptions {
  wsId: string | undefined;
  author: TalkAuthor | null;
  roster: TableRoster[];
}

export const directId = (groupId: string, characterId: string) => `${groupId}/${characterId}`;

/** Conversa entre jogadores: uma por mesa e uma direta com cada colega. */
export function useTableChat({ wsId, author, roster }: UseTableChatOptions) {
  const uid = author?.uid;
  const characterId = author?.characterId;
  const agent = useMemo<AgentRef | null>(() => (uid && characterId ? { uid, characterId } : null), [uid, characterId]);
  const [byTable, setByTable] = useState<Record<string, TableChatMessage[]>>({});
  const [blocked, setBlocked] = useState<ReadonlySet<string>>(() => new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Horário da última mensagem lida em cada conversa, guardado no aparelho. */
  const [readAt, setReadAt] = useState<Record<string, number>>({});

  useEffect(() => {
    setActiveId(null);
    setReadAt(readAgentValue<Record<string, number>>(agent, AGENT_KEYS.chatRead, {}));
  }, [agent]);

  const tableKey = roster.map((table) => table.id).join(',');
  useEffect(() => {
    if (!wsId || !uid || !tableKey) return;
    const stops = tableKey.split(',').map((groupId) =>
      whenScopeReady(wsId, () =>
        tableTalkService.subscribeChat(groupId, uid, (messages) => setByTable((prev) => ({ ...prev, [groupId]: messages }))),
      ),
    );
    return () => {
      stops.forEach((stop) => stop());
      setByTable({});
    };
  }, [wsId, uid, tableKey]);

  useEffect(() => {
    if (!uid) return;
    return safetyService.subscribeBlocks((blocks) =>
      setBlocked(new Set(blocks.filter((block) => block.kind === 'contact').map((block) => block.targetId))),
    );
  }, [uid]);

  const conversations = useMemo<TableConversation[]>(() => {
    const build = (base: Omit<TableConversation, 'messages' | 'unread'>, messages: TableChatMessage[]): TableConversation => ({
      ...base,
      messages,
      unread: messages.filter(
        (m) => m.characterId !== characterId && (m.createdAt?.toMillis() ?? 0) > (readAt[base.id] ?? 0),
      ).length,
    });
    return roster.flatMap(({ id: groupId, name, mates }) => {
      const visible = (byTable[groupId] ?? []).filter((m) => !blocked.has(m.characterId));
      const direct = mates
        .filter((mate) => !blocked.has(mate.characterId))
        .map((mate) =>
          build(
            { id: directId(groupId, mate.characterId), groupId, name: mate.codinome, mate },
            visible.filter(
              (m) =>
                (m.characterId === characterId && m.toCharacterId === mate.characterId)
                || (m.characterId === mate.characterId && m.toCharacterId === characterId),
            ),
          ),
        );
      return [build({ id: groupId, groupId, name }, visible.filter((m) => !m.toCharacterId)), ...direct];
    });
  }, [roster, byTable, blocked, readAt, characterId]);

  const active = conversations.find((conversation) => conversation.id === activeId) ?? null;

  // Conversa aberta conta como lida, inclusive o que chega com ela na tela.
  const lastSeen = active?.messages.reduce((max, m) => Math.max(max, m.createdAt?.toMillis() ?? 0), 0) ?? 0;
  const openId = active?.id;
  useEffect(() => {
    if (!openId || !lastSeen) return;
    setReadAt((prev) => {
      if ((prev[openId] ?? 0) >= lastSeen) return prev;
      const next = { ...prev, [openId]: lastSeen };
      writeAgentValue(agent, AGENT_KEYS.chatRead, next);
      return next;
    });
  }, [openId, lastSeen, agent]);

  /** `false` quando o servidor recusa; sem rede, a gravação espera a conexão. */
  const send = useCallback(
    async (conversation: TableConversation, text: string): Promise<boolean> => {
      if (!author) return false;
      try {
        await tableTalkService.sendChat(conversation.groupId, author, text, conversation.mate);
        return true;
      } catch (err) {
        console.warn('[useTableChat] envio:', err);
        return false;
      }
    },
    [author],
  );

  return {
    conversations,
    active,
    open: setActiveId,
    close: useCallback(() => setActiveId(null), []),
    unreadCount: conversations.reduce((sum, conversation) => sum + conversation.unread, 0),
    send,
  };
}
