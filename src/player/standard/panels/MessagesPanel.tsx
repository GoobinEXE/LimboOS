import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SafetyDialog from '../../../components/safety/SafetyDialog';
import { generateRandomUSPhoneNumber } from '../../../lib/phoneNumber';
import type { SafetyTarget } from '../../../services/SafetyService';
import { usePlayerSession } from '../../context/PlayerProviders';
import type { SmsConversation, SmsMessage } from '../../hooks/useSmsInbox';
import BottomSheet from '../BottomSheet';
import type { SmsInbox } from '../types';
import { initialsOf } from '../ui';
import Conversation from './Conversation';

/** Limite das regras do Firestore (menos de 4000). */
const MAX_LENGTH = 3999;

/** `createdAt` fica nulo até o servidor confirmar o envio. */
const dateOf = (message: SmsMessage) => message.createdAt?.toDate() ?? null;

export default function MessagesPanel({ sms, onClose }: { sms: SmsInbox; onClose: () => void }) {
  const { t, i18n } = useTranslation('standard');
  const { playerData, groupsReady, agentGroups, updatePhone } = usePlayerSession();
  const { conversations, activeConversation: active, openConversation, closeConversation } = sms;
  const character = playerData?.character;
  const characterId = playerData?.activeCharacterId;

  // Rascunho por contato: falha de envio devolve o texto à conversa certa.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [safetyTarget, setSafetyTarget] = useState<SafetyTarget | null>(null);
  const lastContactRef = useRef<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());

  const activeId = active?.contactId ?? null;
  // Ao voltar para a lista, o foco cai na conversa de onde a pessoa saiu.
  useEffect(() => {
    if (activeId) lastContactRef.current = activeId;
    else if (lastContactRef.current) rowRefs.current.get(lastContactRef.current)?.focus({ preventScroll: true });
  }, [activeId]);

  const close = () => {
    closeConversation();
    onClose();
  };

  const time = (date: Date) => date.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const listTime = (date: Date | null) => {
    if (!date) return t('messages.sending');
    return date.toDateString() === new Date().toDateString()
      ? time(date)
      : date.toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' });
  };

  const setDraft = (contactId: string, value: string) => setDrafts((prev) => ({ ...prev, [contactId]: value }));

  const send = async (conversation: SmsConversation) => {
    const { contactId } = conversation;
    const body = (drafts[contactId] ?? '').trim();
    if (!body) return;
    setFailed(null);
    // Limpa na hora: sem rede, a escrita do Firestore só resolve quando a conexão volta.
    setDraft(contactId, '');
    if (await sms.send(body)) return;
    setDrafts((prev) => ({ ...prev, [contactId]: prev[contactId] || body }));
    setFailed(contactId);
  };

  const report = (conversation: SmsConversation) => {
    if (!character?.workspaceId) return;
    setSafetyTarget({
      kind: 'contact',
      wsId: character.workspaceId,
      groupId: conversation.groupId,
      targetId: conversation.contactId,
      label: conversation.contactName,
      characterId,
    });
  };

  let body: React.ReactNode;
  if (!character?.phoneNumber) {
    body = <RegisterNumber onRegister={() => updatePhone(generateRandomUSPhoneNumber())} />;
  } else if (!groupsReady) {
    body = <div className="slab"><p className="cell empty" role="status">{t('messages.loading')}</p></div>;
  } else if (agentGroups.length === 0) {
    body = <div className="slab"><div className="cell empty"><p>{t('messages.noTable')}</p></div></div>;
  } else if (active) {
    body = (
      <Conversation
        key={active.contactId}
        name={active.contactName}
        detail={active.contactNumber ? <span className="num">{active.contactNumber}</span> : null}
        lines={active.messages.map((message) => ({
          id: message.id,
          own: message.senderId === characterId,
          author: message.senderName ?? active.contactName,
          text: message.text,
          date: dateOf(message),
        }))}
        maxLength={MAX_LENGTH}
        draft={drafts[active.contactId] ?? ''}
        failed={failed === active.contactId}
        onDraft={(value) => setDraft(active.contactId, value)}
        onSend={() => void send(active)}
        onReport={character.workspaceId ? () => report(active) : undefined}
      />
    );
  } else {
    body = (
      <div className="slab">
        <div className="cell f">
          <span>{t('messages.yourNumber')}</span>
          <b className="num">{character.phoneNumber}</b>
        </div>
        {conversations.length === 0 ? (
          <div className="cell empty"><p>{t('messages.empty')}</p></div>
        ) : (
          conversations.map((conversation) => {
            const unread = sms.isUnread(conversation.contactId);
            const own = conversation.lastMessage.senderId === characterId;
            return (
              <button
                key={conversation.contactId}
                ref={(el) => {
                  if (el) rowRefs.current.set(conversation.contactId, el);
                  else rowRefs.current.delete(conversation.contactId);
                }}
                type="button"
                className={`cell thread${unread ? ' unread' : ''}`}
                onClick={() => openConversation(conversation.contactId)}
              >
                <span className="av" aria-hidden>{initialsOf(conversation.contactName)}</span>
                <span className="min-w-0">
                  <span className="head">
                    <b>{conversation.contactName}</b>
                    <small>{listTime(dateOf(conversation.lastMessage))}</small>
                  </span>
                  {conversation.contactNumber ? <small className="num">{conversation.contactNumber}</small> : null}
                  <span className="last">
                    <span>{own ? t('messages.you', { text: conversation.lastMessage.text }) : conversation.lastMessage.text}</span>
                    {unread ? (
                      <>
                        <i aria-hidden />
                        <span className="sr">{t('messages.unread')}</span>
                      </>
                    ) : null}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>
    );
  }

  return (
    <>
      <BottomSheet
        id="std-messages"
        title={active ? active.contactName : t('messages.title')}
        onClose={close}
        onBack={active ? closeConversation : undefined}
      >
        {body}
      </BottomSheet>
      <SafetyDialog target={safetyTarget} onClose={() => setSafetyTarget(null)} />
    </>
  );
}

function RegisterNumber({ onRegister }: { onRegister: () => Promise<void> }) {
  const { t } = useTranslation('standard');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const register = async () => {
    setBusy(true);
    setError(false);
    try {
      await onRegister();
    } catch (err) {
      console.error('[MessagesPanel] phone registration failed:', err);
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="slab">
      <div className="cell empty">
        <p>{t('messages.register')}</p>
        {error ? <p role="alert">{t('messages.registerFailed')}</p> : null}
        <button type="button" className="btn solid" onClick={() => void register()} disabled={busy}>
          {t(busy ? 'messages.generating' : 'messages.generate')}
        </button>
      </div>
    </div>
  );
}
