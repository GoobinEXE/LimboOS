import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Timestamp } from 'firebase/firestore';
import { groupService } from '../../services/GroupService';
import { pushService } from '../../services/PushService';
import { analyticsTracker } from '../../services/AnalyticsTracker';
import { safetyService } from '../../services/SafetyService';
import { whenScopeReady } from '../lib/whenScopeReady';
import { readAgentValue, writeAgentValue, removeAgentValue, type AgentRef } from '../lib/agentPersistence';
import type { CharacterData, Group } from '../../types/player';
import type { GroupMessage } from '../../types/npcSms';

/** Mensagem como chega do snapshot (`createdAt` fica nulo até o servidor confirmar). */
export type SmsMessage = Omit<GroupMessage, 'createdAt'> & { createdAt?: Timestamp | null };

export interface SmsConversation {
  contactId: string;
  contactName: string;
  contactNumber: string;
  groupId: string;
  lastMessage: SmsMessage;
  /** Em ordem cronológica. */
  messages: SmsMessage[];
}

interface UseSmsInboxOptions {
  character: CharacterData | null | undefined;
  characterId?: string;
  uid?: string;
  groups: Group[];
  /** `false` não assina nada e devolve a caixa vazia. */
  enabled?: boolean;
  /** Nome (AGENT_KEYS) da conversa ativa em sessionStorage; sem ele, fica só em memória. */
  storageKey?: string;
}

/** Caixa de SMS do agente: conversas unificadas de todas as mesas dele. */
export function useSmsInbox({
  character,
  characterId,
  uid,
  groups,
  enabled = true,
  storageKey,
}: UseSmsInboxOptions) {
  const { t } = useTranslation('player');
  const resolvedCharacterId = characterId || character?.id;
  const workspaceId = character?.workspaceId;

  // J14: conversa ativa por agente (sessão da aba), sem vazar entre agentes
  const agentRef = useMemo<AgentRef | null>(
    () => (uid && resolvedCharacterId ? { uid, characterId: resolvedCharacterId } : null),
    [uid, resolvedCharacterId],
  );
  const readStored = () =>
    storageKey ? readAgentValue<string | null>(agentRef, storageKey, null, 'session') : null;

  const [storedConversationId, setActiveConversationId] = useState<string | null>(readStored);
  const activeConversationId = enabled ? storedConversationId : null;

  // Trocou de agente sem remontar: relê o valor do novo agente
  const lastAgentKeyRef = useRef(agentRef ? `${agentRef.uid}/${agentRef.characterId}` : '');
  useEffect(() => {
    const key = agentRef ? `${agentRef.uid}/${agentRef.characterId}` : '';
    if (key === lastAgentKeyRef.current) return;
    lastAgentKeyRef.current = key;
    setActiveConversationId(readStored());
  }, [agentRef]);

  useEffect(() => {
    if (!enabled || !storageKey) return;
    if (storedConversationId) writeAgentValue(agentRef, storageKey, storedConversationId, 'session');
    else removeAgentValue(agentRef, storageKey, 'session');
  }, [storedConversationId, agentRef, enabled, storageKey]);

  const [groupMessages, setGroupMessages] = useState<SmsMessage[]>([]);
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(() => new Set());

  const markRead = useCallback((contactId: string) => {
    setReadIds((prev) => {
      if (prev.has(contactId)) return prev;
      const next = new Set(prev);
      next.add(contactId);
      return next;
    });
  }, []);

  useEffect(() => {
    if (activeConversationId) {
      markRead(activeConversationId);
      // Primeira abertura de conversa SMS → ACH-SB-SIGNAL (Inbox Fantasma)
      analyticsTracker.grantAchievement('ACH-SB-SIGNAL');
    }
  }, [activeConversationId, markRead]);

  // Contatos bloqueados somem da caixa de entrada só para esta conta.
  const [blockedContacts, setBlockedContacts] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    if (!enabled) return;
    return safetyService.subscribeBlocks((blocks) => {
      setBlockedContacts(new Set(blocks.filter((b) => b.kind === 'contact').map((b) => b.targetId)));
    });
  }, [uid, enabled]);
  useEffect(() => {
    if (activeConversationId && blockedContacts.has(activeConversationId)) setActiveConversationId(null);
  }, [activeConversationId, blockedContacts]);

  // Assina as mensagens de todas as mesas (paridade com mobile)
  useEffect(() => {
    const groupIds = groups.map((g) => g.id);
    if (!enabled || groupIds.length === 0 || !workspaceId) {
      setGroupMessages([]);
      return;
    }
    return whenScopeReady(workspaceId, () =>
      groupService.subscribeToMessagesForGroups(groupIds, (msgs) => {
        setGroupMessages(msgs as SmsMessage[]);
        // Primeira fala recebida (NPC ou outro agente) é o momento de pedir push (P06).
        if (resolvedCharacterId && msgs.some((m) => m.senderId !== resolvedCharacterId)) {
          pushService.markPushMoment();
        }
      }),
    );
  }, [groups, resolvedCharacterId, workspaceId, enabled]);

  const conversations = useMemo<SmsConversation[]>(() => {
    if (!enabled || !character || !resolvedCharacterId) return [];

    const relevantMessages = groupMessages.filter(
      (msg) => !msg.recipientId || msg.recipientId === resolvedCharacterId || msg.senderId === resolvedCharacterId,
    );

    const convMap = new Map<string, SmsConversation>();

    const sortedMessages = [...relevantMessages].sort(
      (a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0),
    );

    sortedMessages.forEach((msg) => {
      // Nas mensagens do próprio agente o contato é o destinatário.
      const contactId = msg.senderId === resolvedCharacterId ? msg.recipientId : msg.senderId;
      if (!contactId || blockedContacts.has(contactId)) return;

      let conv = convMap.get(contactId);
      if (!conv) {
        conv = {
          contactId,
          contactName: t('nokia.unknownContact'),
          contactNumber: '',
          groupId: msg._groupId || '',
          lastMessage: msg,
          messages: [],
        };
        convMap.set(contactId, conv);
      }
      conv.messages.push(msg);

      if (msg.createdAt && (!conv.lastMessage.createdAt || msg.createdAt.toDate() > conv.lastMessage.createdAt.toDate())) {
        conv.lastMessage = msg;
        conv.groupId = msg._groupId || conv.groupId;
      }
    });

    for (const conv of convMap.values()) {
      const receivedMsg = conv.messages.find((m) => m.senderId !== resolvedCharacterId);
      if (receivedMsg) {
        conv.contactName = receivedMsg.senderName || t('nokia.unknownContact');
        conv.contactNumber = receivedMsg.senderNumber || '';
      } else {
        const msgData = relevantMessages.find((m) => m.recipientId === conv.contactId);
        conv.contactName = msgData?.recipientName || t('nokia.unknownContact');
        conv.contactNumber = msgData?.recipientNumber || '';
      }
    }

    return Array.from(convMap.values()).sort(
      (a, b) => (b.lastMessage.createdAt?.toDate().getTime() || 0) - (a.lastMessage.createdAt?.toDate().getTime() || 0),
    );
  }, [enabled, groupMessages, character, resolvedCharacterId, blockedContacts, t]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.contactId === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const isUnread = useCallback((contactId: string) => !readIds.has(contactId), [readIds]);
  const unreadCount = useMemo(
    () => conversations.filter((c) => !readIds.has(c.contactId)).length,
    [conversations, readIds],
  );

  const openConversation = useCallback(
    (contactId: string) => {
      markRead(contactId);
      setActiveConversationId(contactId);
    },
    [markRead],
  );
  const closeConversation = useCallback(() => setActiveConversationId(null), []);

  /** Envia na conversa ativa. `false` quando nada foi gravado. */
  const send = useCallback(
    async (text: string): Promise<boolean> => {
      const body = text.trim();
      if (!body || !character || !resolvedCharacterId || !activeConversation?.groupId) return false;
      try {
        await groupService.sendGroupMessage(
          activeConversation.groupId,
          resolvedCharacterId,
          character.codinome,
          character.phoneNumber || '',
          body,
          activeConversation.contactId,
          activeConversation.contactName,
          activeConversation.contactNumber,
        );
        return true;
      } catch (error) {
        console.error('[useSmsInbox] Error sending message:', error);
        return false;
      }
    },
    [character, resolvedCharacterId, activeConversation],
  );

  return {
    conversations,
    activeConversation,
    activeConversationId,
    openConversation,
    closeConversation,
    isUnread,
    unreadCount,
    markRead,
    send,
    blockedContacts,
  };
}
