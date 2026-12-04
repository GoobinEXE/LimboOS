import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { EASE_OUT } from '../../lib/motion';
import { useOverlay } from '../../lib/overlayStack';
import { REPORT_REASONS, safetyService, type ReportReason, type SafetyTarget } from '../../services/SafetyService';
import RetroSpinner from '../player/RetroSpinner';
import { AuthAlert, SubmitButton } from '../auth/authUi';

const NOTE_MAX = 1000;

interface SafetyDialogProps {
  /** Alvo da denúncia; null mantém o diálogo fechado. */
  target: SafetyTarget | null;
  onClose: () => void;
}

/**
 * Denunciar, bloquear e sair (App Store 1.2). Fica fora da ficção: usa o visual do app,
 * não o do aparelho de época, para a pessoa saber que fala com o LimboOS.
 */
export default function SafetyDialog({ target, onClose }: SafetyDialogProps) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>{target && <SafetyPanel target={target} onClose={onClose} />}</AnimatePresence>,
    document.body,
  );
}

type Busy = 'report' | 'block' | 'leave' | null;

function errorReason(err: unknown): string | undefined {
  return (err as { details?: { reason?: string } })?.details?.reason;
}

function SafetyPanel({ target, onClose }: { target: SafetyTarget; onClose: () => void }) {
  const { t } = useTranslation('player');
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [reported, setReported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<'leave' | 'block' | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const close = () => !busy && onClose();
  useOverlay(true, close, { id: 'safety' });

  useEffect(() => {
    previousFocus.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => previousFocus.current?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Os atalhos do player não podem agir enquanto a pessoa escreve o relato.
      event.stopPropagation();
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onClose]);

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason) {
      setError(t('safety.report.reasonRequired'));
      document.getElementById('safety-reason')?.focus();
      return;
    }
    setError(null);
    setBusy('report');
    try {
      await safetyService.report(target, reason, note.trim());
      setReported(true);
    } catch (err) {
      console.error('[SafetyDialog] report failed:', err);
      setError(t(errorReason(err) === 'too-many-attempts' ? 'safety.report.tooMany' : 'safety.error'));
    } finally {
      setBusy(null);
    }
  };

  const blockContact = async () => {
    if (target.kind !== 'contact') return;
    setError(null);
    setBusy('block');
    try {
      await safetyService.blockContact(target);
      onClose();
    } catch (err) {
      console.error('[SafetyDialog] block failed:', err);
      setError(t('safety.error'));
      setBusy(null);
    }
  };

  const leave = async (block: boolean) => {
    setError(null);
    setBusy(block ? 'block' : 'leave');
    try {
      await safetyService.leaveTable(target.wsId, block);
      // A sessão pode estar com um agente desta mesa: recomeça do zero.
      window.location.assign('/');
    } catch (err) {
      console.error('[SafetyDialog] leave failed:', err);
      setError(t('safety.error'));
      setBusy(null);
    }
  };

  const secondary = 'w-full min-h-11 rounded-control bg-surface-panel px-4 py-3 text-sm text-ash-200 hover:text-white transition-colors flex items-center justify-center gap-3 disabled:opacity-50';
  const danger = 'w-full min-h-11 rounded-control bg-error-container px-4 py-3 text-sm text-on-error-container transition-colors flex items-center justify-center gap-3 disabled:opacity-50';

  return (
    <motion.div
      className="fixed inset-0 z-[10010] flex items-end sm:items-center justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <button type="button" aria-label={t('safety.close')} tabIndex={-1} onClick={close} className="absolute inset-0 bg-black/70 cursor-default" />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="safety-title"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.26, ease: EASE_OUT }}
        className="relative w-full sm:max-w-md max-h-[92dvh] sm:max-h-[86dvh] flex flex-col bg-surface rounded-t-card sm:rounded-card shadow-panel overflow-hidden pb-[env(safe-area-inset-bottom)]"
      >
        <header className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-border-subtle shrink-0">
          <div className="min-w-0">
            <h2 id="safety-title" className="text-protocol text-ash-400">{t(`safety.title.${target.kind}`)}</h2>
            <p className="mt-1 text-sm text-ash-200 break-words">{target.label}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            disabled={Boolean(busy)}
            aria-label={t('safety.close')}
            className="tap-target w-9 h-9 rounded-control bg-surface-panel flex items-center justify-center text-ash-400 hover:text-white transition-colors shrink-0 disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 py-5 space-y-5">
          {reported ? (
            <AuthAlert tone="success" message={t('safety.report.done')} />
          ) : (
            <form onSubmit={(e) => void submitReport(e)} noValidate className="space-y-4">
              <p className="text-xs leading-relaxed text-ash-300">{t('safety.report.body')}</p>
              <label className="block space-y-2">
                <span className="block text-xs text-ash-400">{t('safety.report.reason')}</span>
                <select
                  id="safety-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value as ReportReason | '')}
                  className="w-full min-h-11 bg-surface-sunken rounded-control px-4 py-3 text-base text-bone outline-none focus-visible:ring-1 focus-visible:ring-accent"
                >
                  <option value="">{t('safety.report.choose')}</option>
                  {REPORT_REASONS.map((key) => (
                    <option key={key} value={key}>{t(`safety.reasons.${key}`)}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-2">
                <span className="block text-xs text-ash-400">{t('safety.report.note')}</span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={NOTE_MAX}
                  rows={3}
                  className="w-full bg-surface-sunken rounded-control px-4 py-3 text-base text-bone outline-none resize-none focus-visible:ring-1 focus-visible:ring-accent"
                />
              </label>
              <SubmitButton busy={busy === 'report'} busyLabel={t('safety.report.busy')} disabled={Boolean(busy)}>
                {t('safety.report.submit')}
              </SubmitButton>
            </form>
          )}

          <AuthAlert message={error} />

          {target.kind === 'contact' && (
            <section className="space-y-3 border-t border-border-subtle pt-5">
              <p className="text-xs leading-relaxed text-ash-300">{t('safety.blockContact.body')}</p>
              <button type="button" onClick={() => void blockContact()} disabled={Boolean(busy)} className={secondary}>
                {busy === 'block' && <RetroSpinner size="sm" />}
                {t('safety.blockContact.submit')}
              </button>
            </section>
          )}

          {target.kind === 'table' && (
            <section className="space-y-3 border-t border-border-subtle pt-5">
              {confirming ? (
                <>
                  <p role="alert" className="text-sm leading-relaxed text-ash-200">{t(`safety.${confirming}.confirm`)}</p>
                  <button type="button" onClick={() => void leave(confirming === 'block')} disabled={Boolean(busy)} className={danger}>
                    {busy && busy !== 'report' && <RetroSpinner size="sm" />}
                    {t(`safety.${confirming}.submit`)}
                  </button>
                  <button type="button" onClick={() => setConfirming(null)} disabled={Boolean(busy)} className={secondary}>
                    {t('safety.cancel')}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => setConfirming('leave')} disabled={Boolean(busy)} className={secondary}>
                    {t('safety.leave.submit')}
                  </button>
                  <button type="button" onClick={() => setConfirming('block')} disabled={Boolean(busy)} className={`${secondary} !text-error`}>
                    {t('safety.block.submit')}
                  </button>
                </>
              )}
            </section>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
