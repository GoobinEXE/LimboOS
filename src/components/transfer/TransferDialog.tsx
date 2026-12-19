import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { PlayerDeviceType } from '../../data/campaigns';
import { isNetworkError, useOnlineStatus } from '../../lib/connectivity';
import { EXIT_FAST, FADE_FAST, dialogPop } from '../../lib/motion';
import { haptic } from '../../lib/native/haptics';
import { useOverlay } from '../../lib/overlayStack';
import { isPresenceOnline, transferPolicyOf } from '../../lib/tableSettings';
import { whenScopeReady } from '../../player/lib/whenScopeReady';
import type { SentTransfer } from '../../player/types';
import type { IntelBase } from '../../services/IntelEngine';
import { tableService } from '../../services/TableService';
import type { Group } from '../../types/player';
import type { TablePresence, TransferErrorReason } from '../../types/table';

interface TransferDialogProps {
  evidence: IntelBase;
  wsId: string;
  characterId: string;
  campaignId: string;
  /** Mesas da missão ativa com a entrega ligada. */
  tables: Group[];
  /** Pedidos do agente para este documento, do mais novo ao mais antigo. */
  sent: SentTransfer[];
  device: PlayerDeviceType;
  onClose: () => void;
}

interface Recipient {
  groupId: string;
  characterId: string;
  codinome: string;
}

/** A presença vence pelo relógio: sem snapshot novo, só reavaliar tira da lista quem sumiu. */
const CLOCK_TICK_MS = 10_000;

const KNOWN_REASONS: ReadonlySet<string> = new Set<TransferErrorReason>([
  'transfers-off',
  'not-at-table',
  'other-mission',
  'recipient-offline',
  'not-owned',
  'already-owned',
  'not-transferable',
  'duplicate',
  'too-many',
  'not-pending',
]);

function errorKey(err: unknown): string {
  const reason = (err as { details?: { reason?: string } } | null)?.details?.reason;
  if (reason && KNOWN_REASONS.has(reason)) return `transfer.error.${reason}`;
  return isNetworkError(err) ? 'transfer.error.offline' : 'transfer.error.generic';
}

interface Skin {
  panel: string;
  header: string;
  title: string;
  close: string;
  note: string;
  label: string;
  well: string;
  row: string;
  rowOn: string;
  rowOff: string;
  rowStatic: string;
  hint: string;
  primary: string;
  cancel: string;
  ok: string;
  error: string;
}

/** O mesmo diálogo na carcaça do Runman e na tela LCD do Nokaute. */
const SKINS: Record<PlayerDeviceType, Skin> = {
  walkman: {
    panel:
      'rounded-panel border-4 border-surface-sunken bg-linear-to-b from-surface-container-highest via-surface-container-high to-surface-container shadow-panel',
    header: 'border-b border-border px-4 py-3',
    title: 'text-sm font-bold uppercase tracking-tight text-accent',
    close:
      'flex size-11 items-center justify-center rounded-control text-sm font-bold text-ash-300 transition-colors hover:text-white focus-visible:outline-1 focus-visible:outline-accent',
    note: 'text-xs leading-relaxed text-ash-300',
    label: 'mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-ash-400',
    well: 'overflow-hidden rounded-card border border-border-strong bg-surface-raised shadow-[inset_0_2px_10px_rgba(0,0,0,0.55)]',
    row: 'flex min-h-11 w-full items-center justify-between gap-3 border-b border-border-subtle px-3 py-2 text-left text-xs font-bold transition-colors duration-150 focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-accent',
    rowOn: 'bg-accent-10 text-accent',
    rowOff: 'text-on-background hover:bg-surface-container active:bg-surface-container-high',
    rowStatic: 'flex min-h-11 items-center justify-between gap-3 border-b border-border-subtle px-3 py-1 text-xs font-bold text-on-background',
    hint: 'shrink-0 text-[11px] font-normal text-ash-400',
    primary: 'lmb-btn lmb-btn-solid min-h-11 w-full whitespace-normal py-2',
    cancel: 'lmb-btn min-h-11 shrink-0',
    ok: 'text-xs leading-relaxed text-phosphor-300',
    error: 'text-xs leading-relaxed text-error',
  },
  nokia: {
    panel: 'nokia-theme-active rounded-xl border-4 border-lcd-ink bg-lcd-paper text-lcd-ink',
    header: 'border-b-2 border-dotted border-lcd-ink px-3 py-2',
    title: 'text-[14px]',
    close: 'min-h-11 min-w-11 text-[12px]',
    note: 'text-[13px] font-bold leading-snug',
    label: 'mb-1 text-[12px] font-black uppercase',
    well: 'border-2 border-lcd-ink',
    row: 'flex min-h-11 w-full items-center justify-between gap-3 text-left text-[13px]',
    rowOn: 'bg-lcd-ink',
    rowOff: '',
    rowStatic: 'flex min-h-11 items-center justify-between gap-3 border-b border-lcd-ink/20 px-2 text-[13px] font-bold uppercase',
    hint: 'shrink-0 text-[12px]',
    primary: 'bg-lcd-ink min-h-11 w-full text-[13px]',
    cancel: 'min-h-11 shrink-0 text-[12px]',
    ok: 'text-[13px] font-bold leading-snug',
    error: 'text-[13px] font-bold leading-snug',
  },
};

const stop = (event: React.SyntheticEvent) => event.stopPropagation();

/** Entrega uma cópia do documento aberto a outro agente da mesa que está online. */
export default function TransferDialog({
  evidence,
  wsId,
  characterId,
  campaignId,
  tables,
  sent,
  device,
  onClose,
}: TransferDialogProps) {
  const { t } = useTranslation('player');
  const skin = SKINS[device];
  const online = useOnlineStatus();
  const [presence, setPresence] = useState<Record<string, Map<string, TablePresence>>>({});
  const [now, setNow] = useState(() => Date.now());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string; waiting?: string } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useOverlay(true, onClose, { id: 'transfer' });

  const tableKey = tables.map((table) => table.id).join(',');
  useEffect(() => {
    const stops = tableKey.split(',').map((groupId) =>
      whenScopeReady(wsId, () =>
        tableService.subscribePresence(groupId, (byCharacter) => {
          setPresence((prev) => ({ ...prev, [groupId]: byCharacter }));
        }),
      ),
    );
    return () => stops.forEach((end) => end());
  }, [wsId, tableKey]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      // Na captura: os atalhos do player não podem agir por baixo do diálogo.
      event.stopPropagation();
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = [...panelRef.current.querySelectorAll<HTMLElement>('button:not(:disabled)')];
      const edge = event.shiftKey ? focusable[0] : focusable[focusable.length - 1];
      const inside = panelRef.current.contains(document.activeElement);
      if (inside && document.activeElement !== edge) return;
      event.preventDefault();
      (event.shiftKey ? focusable[focusable.length - 1] : focusable[0])?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  const recipients = useMemo(() => {
    const byId = new Map<string, Recipient>();
    for (const table of tables) {
      // A presença guarda quem já saiu da mesa; as vagas dizem quem joga nela hoje.
      for (const slot of table.characterSlots || []) {
        const signal = presence[table.id]?.get(slot.characterId);
        if (!signal || slot.characterId === characterId || byId.has(slot.characterId)) continue;
        if (signal.campaignId !== campaignId || !isPresenceOnline(signal, now)) continue;
        byId.set(slot.characterId, {
          groupId: table.id,
          characterId: slot.characterId,
          codinome: signal.codinome || t('unknown', { ns: 'common' }),
        });
      }
    }
    return [...byId.values()].sort((a, b) => a.codinome.localeCompare(b.codinome));
  }, [tables, presence, now, characterId, campaignId, t]);

  /** Último pedido por destinatário; cancelado não aparece. */
  const requests = useMemo(() => {
    const latest = new Map<string, SentTransfer>();
    for (const transfer of sent) {
      if (!latest.has(transfer.toCharacterId)) latest.set(transfer.toCharacterId, transfer);
    }
    return [...latest.values()].filter((transfer) => transfer.status !== 'cancelled');
  }, [sent]);

  const waitingFor = new Set(requests.filter((r) => r.status === 'pending').map((r) => r.toCharacterId));
  const deliveredTo = new Set(requests.filter((r) => r.status === 'approved').map((r) => r.toCharacterId));
  // "O mestre decide" deixa de valer quando ele decide com o diálogo aberto.
  const decided = Boolean(message?.waiting) && sent.some((s) => s.id === message?.waiting && s.status !== 'pending');
  const searching = tables.some((table) => !presence[table.id]);
  const selected = recipients.find((r) => r.characterId === selectedId && !waitingFor.has(r.characterId)) ?? null;
  const policyTable = tables.find((table) => table.id === selected?.groupId) ?? tables[0];
  const needsApproval = transferPolicyOf(policyTable) === 'approval';

  const deliver = async () => {
    if (!selected || busy) return;
    setMessage(null);
    setBusy(true);
    try {
      const { transferId, status } = await tableService.requestTransfer({
        groupId: selected.groupId,
        fromCharacterId: characterId,
        toCharacterId: selected.characterId,
        intelId: evidence.id,
      });
      haptic('medium');
      setSelectedId(null);
      setMessage({
        tone: 'ok',
        text: t(status === 'approved' ? 'transfer.result.approved' : 'transfer.result.pending', { name: selected.codinome }),
        ...(status === 'pending' ? { waiting: transferId } : {}),
      });
    } catch (err) {
      console.warn('[TransferDialog] request:', err);
      setMessage({ tone: 'error', text: t(errorKey(err), { name: selected.codinome }) });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (transfer: SentTransfer) => {
    if (cancelling) return;
    setMessage(null);
    setCancelling(transfer.id);
    try {
      await tableService.cancelTransfer(transfer.groupId, transfer.id);
    } catch (err) {
      console.warn('[TransferDialog] cancel:', err);
      setMessage({ tone: 'error', text: t(errorKey(err), { name: transfer.toCodinome }) });
    } finally {
      setCancelling(null);
    }
  };

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: FADE_FAST }}
      exit={{ opacity: 0, transition: EXIT_FAST }}
      // Eventos do React sobem pelo portal até o gesto de trocar de tela do player.
      onMouseDown={stop}
      className="fixed inset-0 z-[10010] flex items-center justify-center pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]"
    >
      <button type="button" tabIndex={-1} aria-hidden onClick={onClose} className="absolute inset-0 cursor-default bg-black/70" />
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-title"
        variants={dialogPop}
        initial="hidden"
        animate="visible"
        exit="exit"
        className={`relative flex max-h-full w-full max-w-sm flex-col overflow-hidden ${skin.panel}`}
      >
        <header className={`flex shrink-0 items-center justify-between gap-3 ${skin.header}`}>
          <div className="min-w-0">
            <h2 id="transfer-title" className={skin.title}>{t('transfer.title')}</h2>
            <p className={`truncate ${skin.note}`}>{evidence.title}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t('transfer.close')} className={`shrink-0 ${skin.close}`}>
            {t('actions.x', { ns: 'common' })}
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
          <p className={skin.note}>
            {t('transfer.copyNote')}
            {needsApproval && ` ${t('transfer.approvalNote')}`}
          </p>

          <section aria-labelledby="transfer-online">
            <h3 id="transfer-online" className={skin.label}>{t('transfer.online')}</h3>
            {recipients.length > 0 ? (
              <ul className={skin.well}>
                {recipients.map((recipient) => (
                  <li key={recipient.characterId}>
                    {waitingFor.has(recipient.characterId) ? (
                      <div className={skin.rowStatic}>
                        <span className="min-w-0 truncate">{recipient.codinome}</span>
                        <span className={skin.hint}>{t('transfer.status.pending')}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-pressed={selected?.characterId === recipient.characterId}
                        onClick={() => {
                          setMessage(null);
                          setSelectedId(recipient.characterId);
                        }}
                        className={`${skin.row} ${selected?.characterId === recipient.characterId ? skin.rowOn : skin.rowOff}`}
                      >
                        <span className="min-w-0 truncate">{recipient.codinome}</span>
                        {selected?.characterId === recipient.characterId ? (
                          <span aria-hidden>&lt;&lt;</span>
                        ) : (
                          deliveredTo.has(recipient.characterId) && <span className={skin.hint}>{t('transfer.status.approved')}</span>
                        )}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className={skin.note}>
                {t(!online ? 'transfer.error.offline' : searching ? 'transfer.searching' : 'transfer.empty')}
              </p>
            )}
          </section>

          {requests.length > 0 && (
            <section aria-labelledby="transfer-requests">
              <h3 id="transfer-requests" className={skin.label}>{t('transfer.requests')}</h3>
              <ul className={skin.well}>
                {requests.map((transfer) => (
                  <li key={transfer.id} className={skin.rowStatic}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{transfer.toCodinome}</span>
                      <span className={skin.hint}>{t(`transfer.status.${transfer.status}`)}</span>
                    </span>
                    {transfer.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void cancel(transfer)}
                        disabled={cancelling !== null}
                        aria-label={t('transfer.cancelAria', { name: transfer.toCodinome })}
                        className={skin.cancel}
                      >
                        {t('cancel', { ns: 'common' })}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <footer className="shrink-0 space-y-3 p-3 pt-0">
          <div aria-live="polite">
            {message && !decided && <p className={message.tone === 'ok' ? skin.ok : skin.error}>{message.text}</p>}
          </div>
          {recipients.length > 0 && (
            <button type="button" onClick={() => void deliver()} disabled={!selected || busy || !online} className={skin.primary}>
              {busy
                ? t('transfer.sending')
                : selected
                  ? t('transfer.submit', { name: selected.codinome })
                  : t('transfer.choose')}
            </button>
          )}
        </footer>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
