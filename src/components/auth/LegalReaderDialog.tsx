import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { useOverlay } from '../../lib/overlayStack';
import { ExternalLink, X } from 'lucide-react';
import { OracleMarkdownBody } from '../../modules/oracle/renderMarkdown';
import { getLegalDocument, LEGAL_PATHS, type LegalDocKind } from '../../legal/legal';
import { EASE_OUT } from '../../lib/motion';

interface LegalReaderDialogProps {
  doc: LegalDocKind | null;
  onClose: () => void;
  /** Quando presente, o rodapé mostra "Li e concordo", liberado ao chegar ao fim do texto. */
  onAgree?: (doc: LegalDocKind) => void;
}

/**
 * Leitor dos Termos de Uso e da Política de Privacidade. O botão de concordar só
 * acende depois de rolar até o fim, para o aceite do cadastro corresponder a uma leitura.
 */
export default function LegalReaderDialog({ doc, onClose, onAgree }: LegalReaderDialogProps) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {doc && <ReaderPanel key={doc} doc={doc} onClose={onClose} onAgree={onAgree} />}
    </AnimatePresence>,
    document.body,
  );
}

function ReaderPanel({ doc, onClose, onAgree }: { doc: LegalDocKind; onClose: () => void; onAgree?: (doc: LegalDocKind) => void }) {
  const { t } = useTranslation('common');
  const { markdown, version } = useMemo(() => getLegalDocument(doc), [doc]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [progress, setProgress] = useState(0);
  const reachedEnd = progress >= 0.98;
  useOverlay(true, onClose, { id: 'legal-reader' });

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      previous?.focus?.();
    };
  }, [onClose]);

  const measure = () => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    setProgress(max <= 4 ? 1 : el.scrollTop / max);
  };

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const title = t(`legal.${doc}.title`);

  return (
    <motion.div
      className="fixed inset-0 z-[10050] flex items-end sm:items-center justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <button type="button" aria-label={t('legal.close')} tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-black/75 cursor-default" />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-reader-title"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.26, ease: EASE_OUT }}
        className="relative w-full sm:max-w-2xl h-[92dvh] sm:h-[86dvh] flex flex-col bg-surface rounded-t-card sm:rounded-card shadow-panel overflow-hidden pb-[env(safe-area-inset-bottom)]"
      >
        <header className="relative flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-border-subtle shrink-0">
          <div className="min-w-0">
            <h2 id="legal-reader-title" className="text-display text-lg text-bone truncate">{title}</h2>
            <p className="text-mono-ui text-[11px] text-ash-500 tabular-nums">{t('legal.versionLabel', { version })}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={LEGAL_PATHS[doc]}
              target="_blank"
              rel="noreferrer"
              aria-label={t('legal.openPage')}
              title={t('legal.openPage')}
              className="tap-target w-9 h-9 rounded-control bg-surface-panel flex items-center justify-center text-ash-400 hover:text-white transition-colors"
            >
              <ExternalLink size={15} />
            </a>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label={t('legal.close')}
              className="tap-target w-9 h-9 rounded-control bg-surface-panel flex items-center justify-center text-ash-400 hover:text-white transition-colors"
            >
              <X size={16} />
            </button>
          </div>
          <div className="absolute left-0 bottom-0 h-0.5 bg-accent transition-[width] duration-150" style={{ width: `${Math.round(progress * 100)}%` }} aria-hidden />
        </header>

        <div ref={scrollRef} onScroll={measure} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 sm:px-8 py-6">
          <article className="legal-prose max-w-prose mx-auto space-y-4 text-sm leading-relaxed text-ash-200">
            <OracleMarkdownBody content={markdown} />
          </article>
        </div>

        {onAgree && (
          <footer className="shrink-0 border-t border-border-subtle px-5 py-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 bg-surface-raised">
            <p className="text-xs text-ash-500" aria-live="polite">
              {reachedEnd ? t('legal.reader.ready') : t('legal.reader.scrollHint')}
            </p>
            <div className="flex gap-3">
              <button type="button" onClick={onClose} className="lmb-btn lmb-btn-ghost px-4 py-3 text-xs">
                {t('legal.reader.back')}
              </button>
              <button
                type="button"
                disabled={!reachedEnd}
                onClick={() => onAgree(doc)}
                className="lmb-btn lmb-btn-solid px-5 py-3 text-xs font-display font-bold uppercase tracking-[0.1em]"
              >
                {t('legal.reader.agree')}
              </button>
            </div>
          </footer>
        )}
      </motion.div>
    </motion.div>
  );
}
