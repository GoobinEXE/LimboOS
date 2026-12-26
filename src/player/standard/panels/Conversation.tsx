import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Flag, SendHorizontal } from 'lucide-react';

/** Distância do fim, em px, até onde a conversa ainda acompanha mensagem nova. */
const STICK_DISTANCE = 80;

export interface ConversationLine {
  id: string;
  own: boolean;
  author: string;
  text: string;
  /** Nulo até o servidor confirmar o envio. */
  date: Date | null;
}

interface ConversationProps {
  name: string;
  /** Linha de apoio no topo: número do contato ou situação do colega. */
  detail?: React.ReactNode;
  lines: ConversationLine[];
  /** Toque no nome de quem escreveu; sem isso, o nome não aparece no balão. */
  onAuthor?: (line: ConversationLine) => void;
  empty?: string;
  maxLength: number;
  draft: string;
  failed: boolean;
  onDraft: (value: string) => void;
  onSend: () => void;
  onReport?: () => void;
}

/** Balões e campo de envio, do SMS da história e da conversa entre jogadores. */
export default function Conversation({
  name,
  detail,
  lines,
  onAuthor,
  empty,
  maxLength,
  draft,
  failed,
  onDraft,
  onSend,
  onReport,
}: ConversationProps) {
  const { t, i18n } = useTranslation('standard');
  const { t: tp } = useTranslation('player');
  const boxRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [covered, setCovered] = useState(0);
  const count = lines.length;

  const follow = () => {
    const log = logRef.current;
    if (log && stick.current) log.scrollTop = log.scrollHeight;
  };
  useLayoutEffect(follow, [count, failed, covered]);

  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    log.focus({ preventScroll: true });
    const observer = new ResizeObserver(follow);
    observer.observe(log);
    return () => observer.disconnect();
    // `follow` só lê refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Altura da conversa que o teclado cobre. No iOS nativo só o <body> encolhe; no navegador, só o
  // visualViewport; onde a própria janela encolhe, a conta dá zero.
  useEffect(() => {
    const viewport = window.visualViewport;
    const measure = () => {
      const box = boxRef.current;
      if (!box) return;
      const nativeOpen = document.documentElement.classList.contains('keyboard-open');
      const webOpen = !!viewport && window.innerHeight - viewport.height > 100;
      if (!nativeOpen && !webOpen) return setCovered(0);
      const visible = Math.min(
        viewport ? viewport.offsetTop + viewport.height : window.innerHeight,
        // Só o iOS nativo grava a altura no <body>; no Android ele não tem altura própria.
        nativeOpen && document.body.style.height ? document.body.getBoundingClientRect().bottom : window.innerHeight,
      );
      setCovered(Math.max(0, Math.round(box.getBoundingClientRect().bottom - visible)));
    };
    const events = ['keyboardDidShow', 'keyboardDidHide'];
    viewport?.addEventListener('resize', measure);
    viewport?.addEventListener('scroll', measure);
    events.forEach((name) => window.addEventListener(name, measure));
    // No Android o visualViewport avisa antes de a caixa encolher: mede de novo quando ela muda.
    const observer = new ResizeObserver(measure);
    if (boxRef.current) observer.observe(boxRef.current, { box: 'border-box' });
    measure();
    return () => {
      observer.disconnect();
      viewport?.removeEventListener('resize', measure);
      viewport?.removeEventListener('scroll', measure);
      events.forEach((name) => window.removeEventListener(name, measure));
    };
  }, []);

  const time = (date: Date) => date.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const day = (date: Date) => date.toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' });
  let lastDay = '';

  return (
    <div ref={boxRef} className="msgs" style={{ paddingBottom: covered }} data-keyboard-scroll="off">
      {detail || onReport ? (
        <div className="cell who">
          <span className="min-w-0">{detail}</span>
          {onReport ? (
            <button type="button" className="link" onClick={onReport}>
              <Flag size={16} aria-hidden />
              {tp('safety.reportAction')}
            </button>
          ) : null}
        </div>
      ) : null}
      <div
        ref={logRef}
        className="log"
        role="log"
        tabIndex={-1}
        aria-label={t('messages.log', { name })}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_DISTANCE;
        }}
      >
        {empty && lines.length === 0 ? <p className="hint">{empty}</p> : null}
        {lines.map((line, index) => {
          const { own, date } = line;
          const label = day(date ?? new Date());
          const newDay = label !== lastDay;
          lastDay = label;
          // Seguidas da mesma pessoa mostram o nome uma vez só.
          const named = onAuthor && !own && (newDay || lines[index - 1]?.author !== line.author);
          return (
            <React.Fragment key={line.id}>
              {newDay ? <p className="date">{label}</p> : null}
              <div className={`bub${own ? ' me' : ''}`}>
                {named ? (
                  <button type="button" className="by" onClick={() => onAuthor(line)} aria-label={t('chat.openWith', { name: line.author })}>
                    {line.author}
                  </button>
                ) : (
                  <span className="sr">{own ? t('messages.you', { text: '' }) : `${line.author}: `}</span>
                )}
                <p>{line.text}</p>
                <small>{date ? time(date) : t('messages.sending')}</small>
              </div>
            </React.Fragment>
          );
        })}
      </div>
      {failed ? <p className="fail" role="alert">{t('messages.sendFailed')}</p> : null}
      <form
        className="compose"
        onSubmit={(e) => {
          e.preventDefault();
          stick.current = true;
          onSend();
        }}
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          maxLength={maxLength}
          placeholder={t('messages.placeholder')}
          aria-label={t('messages.placeholder')}
          enterKeyHint="send"
          autoComplete="off"
        />
        <button
          type="submit"
          className="btn solid"
          // Mantém o teclado aberto ao enviar pelo botão.
          onPointerDown={(e) => e.preventDefault()}
          disabled={!draft.trim()}
          aria-label={t('messages.send')}
        >
          <SendHorizontal size={20} aria-hidden />
        </button>
      </form>
    </div>
  );
}
