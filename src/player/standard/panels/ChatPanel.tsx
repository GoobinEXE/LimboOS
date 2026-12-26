import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Users } from 'lucide-react';
import SafetyDialog from '../../../components/safety/SafetyDialog';
import type { SafetyTarget } from '../../../services/SafetyService';
import { CHAT_MAX_LENGTH } from '../../../services/TableTalkService';
import { directId, type TableConversation } from '../../hooks/useTableChat';
import BottomSheet from '../BottomSheet';
import { PresenceText } from '../presence';
import type { TableChat } from '../types';
import { initialsOf } from '../ui';
import Conversation from './Conversation';

interface ChatPanelProps {
  chat: TableChat;
  wsId: string | undefined;
  characterId: string;
  onClose: () => void;
}

/** Conversa entre os jogadores da mesa. É fora da ficção: o SMS da história fica em Mensagens. */
export default function ChatPanel({ chat, wsId, characterId, onClose }: ChatPanelProps) {
  const { t, i18n } = useTranslation('standard');
  const { conversations, active, open } = chat;
  // Rascunho por conversa: falha de envio devolve o texto à conversa certa.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [safetyTarget, setSafetyTarget] = useState<SafetyTarget | null>(null);
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const lastId = useRef<string | null>(null);

  const activeId = active?.id ?? null;
  // Ao voltar para a lista, o foco cai na conversa de onde a pessoa saiu.
  useEffect(() => {
    if (activeId) lastId.current = activeId;
    else if (lastId.current) rows.current.get(lastId.current)?.focus({ preventScroll: true });
  }, [activeId]);

  const close = () => {
    chat.close();
    onClose();
  };
  const setDraft = (id: string, value: string) => setDrafts((prev) => ({ ...prev, [id]: value }));

  const send = async (conversation: TableConversation) => {
    const body = (drafts[conversation.id] ?? '').trim();
    if (!body) return;
    setFailed(null);
    // Limpa na hora: sem rede, a escrita do Firestore só resolve quando a conexão volta.
    setDraft(conversation.id, '');
    if (await chat.send(conversation, body)) return;
    setDrafts((prev) => ({ ...prev, [conversation.id]: prev[conversation.id] || body }));
    setFailed(conversation.id);
  };

  const report = (groupId: string, targetId: string, label: string) => {
    if (wsId) setSafetyTarget({ kind: 'contact', channel: 'chat', wsId, groupId, targetId, label, characterId });
  };

  const listTime = (date: Date | undefined) => {
    if (!date) return '';
    return date.toDateString() === new Date().toDateString()
      ? date.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
      : date.toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' });
  };

  const mate = active?.mate;
  return (
    <>
      <BottomSheet id="std-chat" title={active ? active.name : t('chat.title')} onClose={close} onBack={active ? chat.close : undefined}>
        {active ? (
          <Conversation
            key={active.id}
            name={active.name}
            detail={mate ? <PresenceText mate={mate} /> : t('chat.everyone')}
            lines={active.messages.map((m) => ({
              id: m.id,
              own: m.characterId === characterId,
              author: m.codinome,
              text: m.text,
              date: m.createdAt?.toDate() ?? null,
            }))}
            onAuthor={mate ? undefined : ({ id }) => {
              const line = active.messages.find((m) => m.id === id);
              if (!line) return;
              const direct = directId(active.groupId, line.characterId);
              // Quem saiu da mesa não tem conversa direta, mas ainda pode ser denunciado.
              if (conversations.some((c) => c.id === direct)) open(direct);
              else report(active.groupId, line.characterId, line.codinome);
            }}
            empty={t(mate ? 'chat.emptyDirect' : 'chat.emptyTable', { name: active.name })}
            maxLength={CHAT_MAX_LENGTH}
            draft={drafts[active.id] ?? ''}
            failed={failed === active.id}
            onDraft={(value) => setDraft(active.id, value)}
            onSend={() => void send(active)}
            onReport={mate && wsId ? () => report(active.groupId, mate.characterId, mate.codinome) : undefined}
          />
        ) : (
          <div className="slab">
            {conversations.map((conversation) => {
              const last = conversation.messages.at(-1);
              const own = last?.characterId === characterId;
              return (
                <button
                  key={conversation.id}
                  ref={(el) => {
                    if (el) rows.current.set(conversation.id, el);
                    else rows.current.delete(conversation.id);
                  }}
                  type="button"
                  className={`cell thread${conversation.unread ? ' unread' : ''}`}
                  onClick={() => open(conversation.id)}
                >
                  <span className="av" aria-hidden>
                    {conversation.mate ? initialsOf(conversation.name) : <Users size={22} strokeWidth={1.75} />}
                  </span>
                  <span className="min-w-0">
                    <span className="head">
                      <b>{conversation.name}</b>
                      <small>{listTime(last?.createdAt?.toDate())}</small>
                    </span>
                    {conversation.mate ? <PresenceText mate={conversation.mate} /> : null}
                    {last || !conversation.mate ? (
                      <span className="last">
                        <span>
                          {!last
                            ? t('chat.everyone')
                            : own
                              ? t('messages.you', { text: last.text })
                              : conversation.mate ? last.text : `${last.codinome}: ${last.text}`}
                        </span>
                        {conversation.unread ? (
                          <span className="badge">
                            <span aria-hidden>{conversation.unread}</span>
                            <span className="sr">{t('archiveArea.unread', { count: conversation.unread })}</span>
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </BottomSheet>
      <SafetyDialog target={safetyTarget} onClose={() => setSafetyTarget(null)} />
    </>
  );
}
