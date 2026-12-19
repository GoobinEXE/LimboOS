import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { onAuthStateChanged } from 'firebase/auth';
import { ExternalLink, Trash2, X } from 'lucide-react';
import { auth } from '../../lib/firebase';
import { openExternalUrl } from '../../lib/native/externalLinks';
import { openInternalPath } from '../../lib/native/deepLinks';
import { useOverlay } from '../../lib/overlayStack';
import { noticeService, type Notice } from '../../services/NoticeService';
import { OPEN_NOTICES_EVENT } from '../../services/PushService';

/** Quantos avisos não lidos a conta tem; o menu da conta mostra o número. */
export const NOTICES_UNREAD_EVENT = 'limboos:notices-unread';
let lastUnread = 0;
/** Último total conhecido, para quem monta depois do evento. */
export function unreadNoticeCount(): number {
  return lastUnread;
}

/** Abre a caixa de avisos de qualquer lugar (menu da conta, toque no push). */
export function openNoticeInbox(): void {
  window.dispatchEvent(new CustomEvent(OPEN_NOTICES_EVENT));
}

/** Rotas onde o cartão de aviso atrapalharia: leitura de documentos e links de e-mail. */
const QUIET_PATHS = ['/termos', '/privacidade', '/suporte', '/conta/acao'];

function openLink(link: string): void {
  if (link.startsWith('/')) openInternalPath(link);
  else void openExternalUrl(link).catch((err) => console.warn('[Notices] link:', err));
}

/**
 * Avisos da conta: o mais antigo não lido aparece num cartão no rodapé, em qualquer
 * tela, e some quando a pessoa marca como visto. A caixa completa abre por evento.
 * Os avisos vêm da plataforma (atualização, serviço, novidades) e do mestre da mesa.
 */
export default function NoticeCenter() {
  const { t, i18n } = useTranslation('common');
  const [uid, setUid] = useState<string | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [quiet, setQuiet] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (user) => setUid(user?.uid ?? null)), []);

  useEffect(() => {
    if (!uid) {
      setNotices([]);
      return;
    }
    return noticeService.subscribe(uid, setNotices);
  }, [uid]);

  useEffect(() => {
    const open = () => setInboxOpen(true);
    const syncPath = () => setQuiet(QUIET_PATHS.some((p) => window.location.pathname.startsWith(p)));
    syncPath();
    window.addEventListener(OPEN_NOTICES_EVENT, open);
    window.addEventListener('popstate', syncPath);
    return () => {
      window.removeEventListener(OPEN_NOTICES_EVENT, open);
      window.removeEventListener('popstate', syncPath);
    };
  }, []);

  const unread = useMemo(() => notices.filter((n) => !n.read), [notices]);
  useEffect(() => {
    lastUnread = unread.length;
    window.dispatchEvent(new CustomEvent(NOTICES_UNREAD_EVENT, { detail: unread.length }));
  }, [unread.length]);

  useOverlay(inboxOpen, () => setInboxOpen(false), { id: 'notice-inbox' });

  if (!uid) return null;
  const next = unread.length > 0 ? unread[unread.length - 1] : null;
  const locale = i18n.language?.startsWith('pt') ? 'pt-BR' : 'en-US';
  const markRead = (n: Notice) => void noticeService.markRead(uid, n.id).catch((err) => console.warn('[Notices] lido:', err));
  const remove = (n: Notice) => void noticeService.remove(uid, n.id).catch((err) => console.warn('[Notices] apagar:', err));
  const sender = (n: Notice) => (n.source === 'gm'
    ? t('notices.fromGm', { name: n.senderLabel || t('notices.table') })
    : t(`notices.category.${n.category}`, { defaultValue: t('notices.category.service') }));
  const when = (n: Notice) => (n.createdAt
    ? new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(n.createdAt)
    : '');

  return (
    <AnimatePresence>
      {next && !inboxOpen && !quiet && (
        <motion.div
          key={`notice-${next.id}`}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          className="fixed inset-x-4 top-[calc(0.75rem+env(safe-area-inset-top))] z-[10000] mx-auto max-w-md rounded-inset bg-surface-panel p-3 pl-4 shadow-panel"
        >
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="lmb-led text-accent mt-1.5" />
            <div className="min-w-0 flex-1">
              <p className="text-mono-ui text-[10px] uppercase tracking-wide text-ash-400">{sender(next)}</p>
              <p className="text-[13px] font-semibold text-white">{next.title}</p>
              <p className="text-[12px] leading-snug text-bone">{next.body}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {next.link && (
                  <button type="button" onClick={() => { markRead(next); openLink(next.link as string); }} className="lmb-btn lmb-btn-primary min-h-11">
                    {t('notices.open')}
                  </button>
                )}
                <button type="button" onClick={() => markRead(next)} className="lmb-btn lmb-btn-ghost min-h-11">
                  {t('notices.ok')}
                </button>
                {unread.length > 1 && (
                  <button type="button" onClick={() => setInboxOpen(true)} className="lmb-btn lmb-btn-ghost min-h-11 text-ash-400">
                    {t('notices.more', { count: unread.length - 1 })}
                  </button>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
      {inboxOpen && (
        <motion.div
          key="notice-inbox"
          role="dialog"
          aria-modal="true"
          aria-labelledby="notice-inbox-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[10002] flex items-end sm:items-center justify-center bg-black/80 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))]"
          onClick={(e) => { if (e.target === e.currentTarget) setInboxOpen(false); }}
        >
          <div className="flex max-h-full w-full max-w-md flex-col rounded-card bg-surface-panel shadow-panel">
            <div className="flex items-center gap-3 p-4 pb-2">
              <h2 id="notice-inbox-title" className="flex-1 text-display text-lg uppercase text-white">{t('notices.title')}</h2>
              <button type="button" onClick={() => setInboxOpen(false)} aria-label={t('closeAria')} className="lmb-btn lmb-btn-ghost lmb-btn-icon min-h-11 w-11 text-ash-400">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
              {notices.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-ash-400">{t('notices.empty')}</p>
              ) : (
                <ul className="space-y-2">
                  {notices.map((n) => (
                    <li key={n.id} className={`rounded-inset p-3 ${n.read ? 'bg-surface-sunken' : 'bg-surface-raised'}`}>
                      <div className="flex items-start gap-2">
                        {!n.read && <span aria-label={t('notices.unread')} className="lmb-led text-accent mt-1.5" />}
                        <div className="min-w-0 flex-1">
                          <p className="text-mono-ui text-[10px] uppercase tracking-wide text-ash-400">
                            {sender(n)} · {when(n)}
                          </p>
                          <p className="text-[13px] font-semibold text-white">{n.title}</p>
                          <p className="text-[12px] leading-snug text-bone">{n.body}</p>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap justify-end gap-1">
                        {n.link && (
                          <button type="button" onClick={() => { markRead(n); openLink(n.link as string); }} className="lmb-btn lmb-btn-ghost min-h-11 gap-1.5">
                            <ExternalLink size={14} aria-hidden="true" />
                            {t('notices.open')}
                          </button>
                        )}
                        {!n.read && (
                          <button type="button" onClick={() => markRead(n)} className="lmb-btn lmb-btn-ghost min-h-11">
                            {t('notices.ok')}
                          </button>
                        )}
                        <button type="button" onClick={() => remove(n)} aria-label={t('notices.delete')} className="lmb-btn lmb-btn-ghost lmb-btn-icon min-h-11 w-11 text-ash-400">
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-4 text-[11px] leading-relaxed text-ash-500">{t('notices.privacy')}</p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
