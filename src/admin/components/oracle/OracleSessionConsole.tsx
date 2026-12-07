import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'react-qr-code';
import { AnimatePresence, motion } from 'motion/react';
import {
  downloadMarkdownFile,
  exportSessionToMarkdown,
  exportSlotToMarkdown,
  formatScore4,
  resolveSlotDisplayName,
} from '../../../modules/oracle';
import { oracleService, oracleSlotUrl } from '../../../services/OracleService';
import type { OracleSession, OracleSlot } from '../../../types/oracle';
import OracleSlotAnswers from './OracleSlotAnswers';
import type { Campaign } from '../../../data/campaigns';
import { dialogPop, overlayFade } from '../../lib/motion';
import { useModal } from '../ConfirmModal';
import MIcon from '../MIcon';
import OverlayPortal from '../OverlayPortal';
import { useToast } from '../ToastProvider';
import RetroSpinner from '../../../components/player/RetroSpinner';
import { copyText as writeClipboard } from '../../../lib/clipboard';

interface OracleSessionConsoleProps {
  session: OracleSession;
  campaigns: Campaign[];
  onDeleted: () => void;
}

const STATUS_STYLE: Record<OracleSlot['status'], string> = {
  pending: 'bg-surface-container-lowest text-ash-400',
  submitted: 'bg-amber-500/15 text-amber-300',
  revealed: 'bg-phosphor-500/15 text-phosphor-300',
  disqualified: 'bg-red-500/15 text-red-300',
};

export default function OracleSessionConsole({
  session,
  campaigns,
  onDeleted,
}: OracleSessionConsoleProps) {
  const { t, i18n } = useTranslation('admin');
  const toast = useToast();
  const { showConfirm, modal } = useModal();

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [qrSlotCode, setQrSlotCode] = useState<string | null>(null);
  const [detailSlotCode, setDetailSlotCode] = useState<string | null>(null);
  const [disqualifyOpen, setDisqualifyOpen] = useState(false);
  const [disqualifyReason, setDisqualifyReason] = useState('');

  useEffect(() => {
    setQrSlotCode(null);
    setDetailSlotCode(null);
  }, [session.id]);

  useEffect(() => {
    setDisqualifyOpen(false);
    setDisqualifyReason('');
  }, [detailSlotCode]);

  const qrSlot = qrSlotCode ? session.slots?.[qrSlotCode] || null : null;
  const detailSlot = detailSlotCode ? session.slots?.[detailSlotCode] || null : null;

  const template = session.templateSnapshot;
  const sheets = template.sheets || [];
  const slots = useMemo(
    () =>
      Object.values(session.slots || {}).sort((a, b) =>
        a.slotCode.localeCompare(b.slotCode, 'en'),
      ),
    [session.slots],
  );
  const sheetById = useMemo(
    () => new Map(sheets.map((s) => [s.id, s])),
    [sheets],
  );

  const activeSlots = slots.filter((s) => s.status !== 'disqualified');
  const disqualifiedCount = slots.length - activeSlots.length;
  const submittedCount = slots.filter((s) => s.status === 'submitted').length;
  const completedCount = slots.filter(
    (s) => s.status === 'submitted' || s.status === 'revealed',
  ).length;
  const canResolve = session.mode === 'batch' && !session.resolved && submittedCount > 0;
  const canAddSlot = !session.resolved && activeSlots.length < sheets.length;
  const campaignName = session.campaignId
    ? campaigns.find((c) => c.id === session.campaignId)?.name || session.campaignId
    : t('oracle.creator.noCampaign');

  const copyText = async (text: string, okMsg: string) => {
    try {
      await writeClipboard(text);
      toast.success(okMsg);
    } catch {
      toast.error(t('oracle.toast.copyFail'));
    }
  };

  const handleResolve = async () => {
    const pendingCount = activeSlots.length - completedCount;
    if (pendingCount > 0) {
      const ok = await showConfirm(
        t('oracle.console.resolvePartialTitle'),
        t('oracle.console.resolvePartialBody', { pending: pendingCount, ready: submittedCount }),
        t('oracle.console.resolve'),
      );
      if (!ok) return;
    }
    setBusyAction('resolve');
    try {
      await oracleService.resolveSession(session.id);
      toast.success(t('oracle.toast.resolved'));
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message || t('oracle.toast.resolveFail'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddSlot = async () => {
    setBusyAction('addSlot');
    try {
      const res = await oracleService.addSlot(session.id);
      toast.success(t('oracle.toast.slotAdded', { code: res.slotCode }));
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message || t('oracle.toast.actionFail'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetSlot = async (slot: OracleSlot) => {
    const ok = await showConfirm(
      t('oracle.console.resetTitle'),
      t('oracle.console.resetBody', { code: slot.slotCode }),
      t('oracle.console.resetAction'),
    );
    if (!ok) return;
    setBusyAction(`reset:${slot.slotCode}`);
    try {
      await oracleService.resetSlot(session.id, slot.slotCode);
      toast.success(t('oracle.toast.slotReset', { code: slot.slotCode }));
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message || t('oracle.toast.actionFail'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisqualify = async (slot: OracleSlot) => {
    setBusyAction(`disqualify:${slot.slotCode}`);
    try {
      await oracleService.disqualifySlot(session.id, slot.slotCode, disqualifyReason.trim());
      toast.success(t('oracle.toast.slotDisqualified', { code: slot.slotCode }));
      setDisqualifyOpen(false);
      setDisqualifyReason('');
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message || t('oracle.toast.actionFail'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleReinstate = async (slot: OracleSlot) => {
    const ok = await showConfirm(
      t('oracle.console.reinstateTitle'),
      t('oracle.console.reinstateBody', { code: slot.slotCode }),
      t('oracle.console.reinstateAction'),
    );
    if (!ok) return;
    setBusyAction(`reinstate:${slot.slotCode}`);
    try {
      await oracleService.reinstateSlot(session.id, slot.slotCode);
      toast.success(t('oracle.toast.slotReinstated', { code: slot.slotCode }));
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message || t('oracle.toast.actionFail'));
    } finally {
      setBusyAction(null);
    }
  };

  const openDisqualify = (slot: OracleSlot) => {
    setDetailSlotCode(slot.slotCode);
    // o efeito de troca de vaga zera o formulário; abre depois dele
    window.setTimeout(() => setDisqualifyOpen(true), 0);
  };

  const handleDeleteSession = async () => {
    const ok = await showConfirm(
      t('oracle.console.deleteTitle'),
      t('oracle.console.deleteBody', { title: session.title }),
      t('oracle.console.deleteAction'),
    );
    if (!ok) return;
    setBusyAction('delete');
    try {
      await oracleService.deleteSession(session.id);
      toast.success(t('oracle.toast.sessionDeleted'));
      onDeleted();
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message || t('oracle.toast.deleteFail'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyAllLinks = () => {
    const lines = slots.map((s) => {
      const tag = s.label ? ` (${s.label})` : '';
      return `${s.slotCode}${tag}: ${oracleSlotUrl(s.slotCode)}`;
    });
    void copyText(lines.join('\n'), t('oracle.toast.allLinksCopied'));
  };

  const handleExportSession = () => {
    downloadMarkdownFile(`${session.title}-oraculo.md`, exportSessionToMarkdown(session));
  };

  const handleExportSlot = (slot: OracleSlot) => {
    const sheet = slot.assignedSheetId ? sheetById.get(slot.assignedSheetId) : undefined;
    if (!sheet) return;
    const md = exportSlotToMarkdown({
      sessionTitle: session.title,
      rpgSystem: template.rpgSystem,
      slotCode: slot.slotCode,
      slotLabel: slot.label,
      intakeData: slot.intakeData,
      intakeFields: template.intakeFields,
      sheet,
      sharedDocument: template.sharedDocument,
      affinityScore: slot.affinityScore ?? 0,
      isUnexpectedAssignment: slot.isUnexpectedAssignment,
      customFlavor: slot.customFlavor,
      submittedAt: slot.submittedAt,
    });
    downloadMarkdownFile(`${slot.slotCode}-${sheet.id}.md`, md);
  };

  const matrixSlots = activeSlots.filter((s) => Boolean(s.scores));

  return (
    <div className="space-y-6">
      {modal}

      {/* Cabeçalho e ações da sessão */}
      <section className="bg-surface-container-low rounded-panel p-5 sm:p-6 space-y-4 shadow-panel">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
              <span className="px-2 py-0.5 rounded-inset bg-accent-10 text-primary uppercase font-display font-bold text-[10px]">
                {t(`oracle.mode.${session.mode}`)}
              </span>
              <span className={session.resolved ? 'text-phosphor-400' : 'text-amber-300'}>
                {session.resolved ? t('oracle.console.stateResolved') : t('oracle.console.stateOpen')}
              </span>
              <span className="text-ash-500">· {campaignName}</span>
            </div>
            <h3 className="font-display font-bold text-xl text-bone uppercase tracking-wide">
              {session.title}
            </h3>
            <p className="text-xs font-mono text-ash-400">
              {template.rpgSystem} · {completedCount}/{activeSlots.length} {t('oracle.console.submittedUnit')} ·{' '}
              {session.availablePool.length} {t('oracle.console.freeSheetsUnit')}
              {disqualifiedCount > 0 && (
                <span className="text-red-300">
                  {' '}· {disqualifiedCount} {t('oracle.console.disqualifiedUnit')}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleCopyAllLinks} className="lmb-btn h-9 px-3">
              <MIcon name="content_copy" className="text-base" />
              <span>{t('oracle.console.copyAllLinks')}</span>
            </button>
            <button type="button" onClick={handleExportSession} className="lmb-btn h-9 px-3">
              <MIcon name="download" className="text-base" />
              <span>{t('oracle.console.exportMd')}</span>
            </button>
            {canAddSlot && (
              <button
                type="button"
                disabled={busyAction === 'addSlot'}
                onClick={() => void handleAddSlot()}
                className="lmb-btn h-9 px-3"
              >
                <MIcon name="person_add" className="text-base" />
                <span>{t('oracle.console.addSlot')}</span>
              </button>
            )}
            {canResolve && (
              <button
                type="button"
                disabled={busyAction === 'resolve'}
                onClick={() => void handleResolve()}
                className="lmb-btn lmb-btn-solid h-9 px-4"
              >
                {busyAction === 'resolve' ? (
                  <RetroSpinner size="sm" />
                ) : (
                  <>
                    <MIcon name="auto_awesome" className="text-base" />
                    <span>{t('oracle.console.resolve')}</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              disabled={busyAction === 'delete'}
              onClick={() => void handleDeleteSession()}
              className="lmb-btn lmb-btn-ghost lmb-btn-icon h-9 w-9 text-red-400 hover:text-red-300"
              title={t('oracle.console.deleteAction')}
              aria-label={t('oracle.console.deleteAction')}
            >
              <MIcon name="delete" className="text-base" />
            </button>
          </div>
        </div>

        {session.resolutionMetrics && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-border-subtle">
            <div className="bg-surface-sunken rounded-card p-3 shadow-pressed">
              <div className="text-[10px] font-display uppercase tracking-wider text-ash-500">
                {t('oracle.console.metricTotal')}
              </div>
              <div className="font-mono text-lg text-bone">
                {formatScore4(session.resolutionMetrics.totalScore)}
              </div>
            </div>
            <div className="bg-surface-sunken rounded-card p-3 shadow-pressed">
              <div className="text-[10px] font-display uppercase tracking-wider text-ash-500">
                {t('oracle.console.metricMin')}
              </div>
              <div className="font-mono text-lg text-bone">
                {formatScore4(session.resolutionMetrics.minScore)}
              </div>
            </div>
            <div className="bg-surface-sunken rounded-card p-3 shadow-pressed">
              <div className="text-[10px] font-display uppercase tracking-wider text-ash-500">
                {t('oracle.console.metricFirst')}
              </div>
              <div className="font-mono text-lg text-bone">
                {session.resolutionMetrics.firstChoicesHit}
              </div>
            </div>
            <div className="bg-surface-sunken rounded-card p-3 shadow-pressed">
              <div className="text-[10px] font-display uppercase tracking-wider text-ash-500">
                {t('oracle.console.metricWords')}
              </div>
              <div className="font-mono text-lg text-bone">
                {session.resolutionMetrics.totalWordHits}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Vagas e códigos individuais */}
      <section className="space-y-3">
        <h4 className="text-[10px] font-display font-bold uppercase tracking-[0.14em] text-ash-400">
          {t('oracle.console.slotsTitle', { count: slots.length })}
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {slots.map((slot) => {
            const identity = resolveSlotDisplayName(
              slot.intakeData,
              template.intakeFields,
              slot.label,
              slot.slotCode,
            );
            const assignedSheet = slot.assignedSheetId
              ? sheetById.get(slot.assignedSheetId)
              : undefined;
            const isDisqualified = slot.status === 'disqualified';
            const canReset =
              slot.status !== 'pending' && !(session.mode === 'batch' && session.resolved);
            const hasHistory = Boolean(slot.previousAttempts?.length);
            const canViewAnswers = Boolean(slot.submittedAt || slot.intakeData || hasHistory);

            return (
              <div
                key={slot.slotCode}
                className={`bg-surface-container-low rounded-panel p-4 flex flex-col justify-between gap-3 shadow-hairline ${
                  isDisqualified ? 'opacity-70' : ''
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-accent tracking-wider">
                      {slot.slotCode}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-inset text-[10px] font-display font-bold uppercase tracking-wider ${STATUS_STYLE[slot.status]}`}
                    >
                      {t(`oracle.status.${slot.status}`)}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="text-sm font-display font-bold text-bone truncate">
                      {identity.primary}
                    </div>
                    {identity.secondary && (
                      <div className="text-[11px] text-ash-400 truncate">{identity.secondary}</div>
                    )}
                  </div>

                  {isDisqualified && slot.disqualification?.reason && (
                    <p className="text-[11px] text-red-300/90 line-clamp-2">
                      {slot.disqualification.reason}
                    </p>
                  )}

                  {assignedSheet && (
                    <div className="bg-surface-sunken rounded-card px-3 py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: assignedSheet.themeColor || '#FF8C00' }}
                        />
                        <span className="text-xs font-display font-bold text-bone truncate">
                          {assignedSheet.name}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-phosphor-400 shrink-0">
                        {formatScore4(slot.affinityScore)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-border-subtle">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(oracleSlotUrl(slot.slotCode), t('oracle.toast.linkCopied'))
                      }
                      className="lmb-btn h-7 px-2 text-[11px]"
                      title={t('oracle.console.copyLink')}
                    >
                      <MIcon name="link" className="text-sm" />
                      <span>{t('oracle.console.copyLink')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrSlotCode(slot.slotCode)}
                      className="lmb-btn lmb-btn-ghost lmb-btn-icon h-7 w-7"
                      title="QR Code"
                      aria-label="QR Code"
                    >
                      <MIcon name="qr_code" className="text-sm" />
                    </button>
                    {canViewAnswers && (
                      <button
                        type="button"
                        onClick={() => setDetailSlotCode(slot.slotCode)}
                        className="lmb-btn lmb-btn-ghost h-7 px-2 text-[11px]"
                        title={t('oracle.console.details')}
                      >
                        <MIcon name="visibility" className="text-sm" />
                        <span>{t('oracle.console.answers')}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {canReset && (
                      <button
                        type="button"
                        disabled={busyAction === `reset:${slot.slotCode}`}
                        onClick={() => void handleResetSlot(slot)}
                        className="lmb-btn lmb-btn-ghost lmb-btn-icon h-7 w-7 text-amber-300"
                        title={t('oracle.console.resetAction')}
                        aria-label={t('oracle.console.resetAction')}
                      >
                        <MIcon name="restart_alt" className="text-sm" />
                      </button>
                    )}
                    {isDisqualified ? (
                      <button
                        type="button"
                        disabled={busyAction === `reinstate:${slot.slotCode}`}
                        onClick={() => void handleReinstate(slot)}
                        className="lmb-btn lmb-btn-ghost h-7 px-2 text-[11px] text-phosphor-300"
                      >
                        <MIcon name="undo" className="text-sm" />
                        <span>{t('oracle.console.reinstateAction')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openDisqualify(slot)}
                        className="lmb-btn lmb-btn-ghost h-7 px-2 text-[11px] text-red-400 hover:text-red-300"
                      >
                        <MIcon name="person_off" className="text-sm" />
                        <span>{t('oracle.console.disqualifyAction')}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Matriz de afinidade (4 casas decimais) */}
      {matrixSlots.length > 0 && (
        <section className="bg-surface-container-low rounded-panel p-5 space-y-3 shadow-panel">
          <h4 className="text-[10px] font-display font-bold uppercase tracking-[0.14em] text-ash-400">
            {t('oracle.console.matrixTitle')}
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-subtle text-[10px] font-display uppercase tracking-wider text-ash-400">
                  <th className="py-2 pr-3">{t('oracle.console.colSlot')}</th>
                  {sheets.map((s) => (
                    <th key={s.id} className="py-2 px-2 text-right font-mono">
                      {s.name}
                    </th>
                  ))}
                  <th className="py-2 pl-3">{t('oracle.console.colAssigned')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/50">
                {matrixSlots.map((slot) => {
                  const identity = resolveSlotDisplayName(
                    slot.intakeData,
                    template.intakeFields,
                    slot.label,
                    slot.slotCode,
                  );
                  return (
                    <tr key={slot.slotCode}>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono text-accent">{slot.slotCode}</div>
                        <div className="text-[11px] text-ash-400">{identity.primary}</div>
                      </td>
                      {sheets.map((s) => {
                        const isWinner = slot.assignedSheetId === s.id;
                        const score = slot.scores?.[s.id] ?? 0;
                        const pos = slot.wordPositions?.[s.id] || [];
                        return (
                          <td
                            key={s.id}
                            className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                              isWinner ? 'text-phosphor-400 font-bold bg-phosphor-500/10' : 'text-ash-300'
                            }`}
                          >
                            <div>{formatScore4(score)}</div>
                            {pos.length > 0 && (
                              <div className="text-[10px] text-ash-500">#{pos.join(',#')}</div>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-2.5 pl-3 font-display font-bold text-bone">
                        {slot.assignedSheetId ? sheetById.get(slot.assignedSheetId)?.name || '—' : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Log auditável */}
      {session.auditLog?.length > 0 && (
        <section className="bg-surface-container-low rounded-panel p-5 space-y-3 shadow-panel">
          <h4 className="text-[10px] font-display font-bold uppercase tracking-[0.14em] text-ash-400">
            {t('oracle.console.auditTitle')}
          </h4>
          <ul className="space-y-2 text-xs font-mono">
            {[...session.auditLog].reverse().map((entry, idx) => (
              <li key={`${entry.at}-${idx}`} className="bg-surface-sunken rounded-card p-3 space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-bone">{entry.message}</span>
                  <span className="text-[10px] text-ash-500">
                    {new Date(entry.at).toLocaleString(i18n.language)}
                  </span>
                </div>
                {entry.details?.contenders && entry.details.contenders.length > 0 && (
                  <div className="pt-1 space-y-0.5 text-[11px] text-ash-400">
                    {entry.details.contenders.map((c, ci) => (
                      <div key={ci}>
                        {c.slotCode} → {sheetById.get(c.sheetId)?.name || c.sheetId}:{' '}
                        {formatScore4(c.score)} · {c.wordHits} {t('oracle.editor.wordsCount')}
                        {c.wordPositions?.length ? ` (#${c.wordPositions.join(', #')})` : ''}
                        {c.won ? ' ★' : ''}
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Modal QR Code */}
      <OverlayPortal open={Boolean(qrSlot)} onClose={() => setQrSlotCode(null)} withExitAnimation>
        <AnimatePresence>
          {qrSlot && (
            <motion.div
              variants={overlayFade}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-surface-scrim"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setQrSlotCode(null);
              }}
            >
              <motion.div
                variants={dialogPop}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="w-full max-w-sm bg-surface-container-low rounded-panel shadow-panel p-6 text-center space-y-4"
              >
                <div className="font-mono text-sm font-bold text-accent tracking-widest">
                  {qrSlot.slotCode}
                </div>
                <div className="bg-white p-4 rounded-card inline-block">
                  <QRCode value={oracleSlotUrl(qrSlot.slotCode)} size={200} />
                </div>
                <p className="text-[11px] font-mono text-ash-400 break-all">
                  {oracleSlotUrl(qrSlot.slotCode)}
                </p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(oracleSlotUrl(qrSlot.slotCode), t('oracle.toast.linkCopied'))
                    }
                    className="lmb-btn lmb-btn-primary h-9 px-4"
                  >
                    {t('oracle.console.copyLink')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrSlotCode(null)}
                    className="lmb-btn h-9 px-4"
                  >
                    {t('common:close')}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </OverlayPortal>

      {/* Modal Detalhes da Vaga */}
      <OverlayPortal open={Boolean(detailSlot)} onClose={() => setDetailSlotCode(null)} withExitAnimation>
        <AnimatePresence>
          {detailSlot && (
            <motion.div
              variants={overlayFade}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-surface-scrim"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setDetailSlotCode(null);
              }}
            >
              <motion.div
                variants={dialogPop}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto bg-surface-container-low rounded-panel shadow-panel p-6 space-y-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs text-accent">{detailSlot.slotCode}</div>
                    <h3 className="font-display font-bold text-lg text-bone uppercase">
                      {
                        resolveSlotDisplayName(
                          detailSlot.intakeData,
                          template.intakeFields,
                          detailSlot.label,
                          detailSlot.slotCode,
                        ).primary
                      }
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {detailSlot.assignedSheetId && (
                      <button
                        type="button"
                        onClick={() => handleExportSlot(detailSlot)}
                        className="lmb-btn h-8 px-3 text-xs"
                      >
                        <MIcon name="download" className="text-sm" />
                        <span>MD</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDetailSlotCode(null)}
                      className="lmb-btn lmb-btn-ghost lmb-btn-icon h-8 w-8"
                      aria-label={t('common:close')}
                    >
                      <MIcon name="close" className="text-base" />
                    </button>
                  </div>
                </div>

                {detailSlot.disqualification && (
                  <div className="bg-red-500/10 rounded-card p-3.5 space-y-1 text-xs">
                    <div className="font-display font-bold uppercase tracking-wider text-[11px] text-red-300">
                      {t('oracle.console.disqualifiedBanner', {
                        date: new Date(detailSlot.disqualification.at).toLocaleString(i18n.language),
                      })}
                    </div>
                    {detailSlot.disqualification.reason && (
                      <p className="text-ash-200 whitespace-pre-wrap">
                        <span className="text-ash-500">{t('oracle.console.disqualifiedReasonLabel')}: </span>
                        {detailSlot.disqualification.reason}
                      </p>
                    )}
                    {detailSlot.disqualification.previousSheetId && (
                      <p className="text-ash-400">
                        {t('oracle.console.disqualifiedPrevSheet', {
                          sheet:
                            sheetById.get(detailSlot.disqualification.previousSheetId)?.name ||
                            detailSlot.disqualification.previousSheetId,
                        })}
                      </p>
                    )}
                    {detailSlot.disqualification.characterArchived && (
                      <p className="text-ash-400">{t('oracle.console.characterArchived')}</p>
                    )}
                  </div>
                )}

                {disqualifyOpen && detailSlot.status !== 'disqualified' && (
                  <div className="bg-red-500/10 rounded-card p-4 space-y-3">
                    <div className="font-display font-bold uppercase tracking-wider text-sm text-red-300">
                      {t('oracle.console.disqualifyTitle', {
                        name: resolveSlotDisplayName(
                          detailSlot.intakeData,
                          template.intakeFields,
                          detailSlot.label,
                          detailSlot.slotCode,
                        ).primary,
                      })}
                    </div>
                    <p className="text-xs text-ash-300">
                      {t('oracle.console.disqualifyBody', { code: detailSlot.slotCode })}
                    </p>
                    <label className="block space-y-1.5">
                      <span className="lmb-eyebrow block">{t('oracle.console.disqualifyReason')}</span>
                      <textarea
                        value={disqualifyReason}
                        onChange={(e) => setDisqualifyReason(e.target.value)}
                        maxLength={500}
                        rows={2}
                        placeholder={t('oracle.console.disqualifyReasonPlaceholder')}
                        className="lmb-field w-full px-3 py-2.5 text-xs text-bone rounded-sm outline-none resize-y"
                      />
                    </label>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setDisqualifyOpen(false)}
                        className="lmb-btn h-9 px-4"
                      >
                        {t('common:cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `disqualify:${detailSlot.slotCode}`}
                        onClick={() => void handleDisqualify(detailSlot)}
                        className="lmb-btn lmb-btn-danger h-9 px-4"
                      >
                        {busyAction === `disqualify:${detailSlot.slotCode}` ? (
                          <RetroSpinner size="sm" />
                        ) : (
                          t('oracle.console.disqualifyConfirm')
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <OracleSlotAnswers attempt={detailSlot} template={template} />

                {detailSlot.previousAttempts && detailSlot.previousAttempts.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-border-subtle">
                    <span className="lmb-eyebrow block">
                      {t('oracle.console.previousAttemptsTitle', {
                        count: detailSlot.previousAttempts.length,
                      })}
                    </span>
                    {[...detailSlot.previousAttempts].reverse().map((attempt, idx) => (
                      <details key={`${attempt.archivedAt}-${idx}`} className="bg-surface-sunken rounded-card">
                        <summary className="cursor-pointer px-3.5 py-2.5 text-xs font-mono text-ash-300 flex flex-wrap items-center gap-2">
                          <span>
                            {t('oracle.console.previousAttemptLabel', {
                              date: attempt.archivedAt
                                ? new Date(attempt.archivedAt).toLocaleString(i18n.language)
                                : '—',
                            })}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-inset text-[10px] font-display font-bold uppercase ${STATUS_STYLE[attempt.status] || ''}`}
                          >
                            {t(`oracle.status.${attempt.status}`)}
                          </span>
                          {attempt.intakeData &&
                            resolveSlotDisplayName(attempt.intakeData, template.intakeFields, null, '').primary}
                        </summary>
                        <div className="px-3.5 pb-3.5 pt-1 space-y-3">
                          {attempt.disqualification?.reason && (
                            <p className="text-xs text-red-300/90">
                              {t('oracle.console.disqualifiedReasonLabel')}: {attempt.disqualification.reason}
                            </p>
                          )}
                          <OracleSlotAnswers attempt={attempt} template={template} />
                        </div>
                      </details>
                    ))}
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </OverlayPortal>
    </div>
  );
}
