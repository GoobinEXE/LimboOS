import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';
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
import type { TableMateInfo, TablePresence, TransferErrorReason } from '../../types/table';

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

/** Resultado de uma rodada de envio; quem falhou continua marcado para tentar de novo. */
interface Outcome {
  approved: Recipient[];
  pending: Recipient[];
  /** Pedidos que ainda dependem do mestre. */
  waiting: string[];
  failed: { name: string; key: string }[];
}

/** Motivos que valem para a mesa toda: insistir com o próximo daria no mesmo. */
const STOP_KEYS: ReadonlySet<string> = new Set(['transfers-off', 'too-many', 'not-owned', 'not-transferable', 'offline']);

interface Recipient {
  groupId: string;
  characterId: string;
  codinome: string;
  online: boolean;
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
  /** "Marcar todos", ao lado do rótulo da lista. */
  all: string;
  primary: string;
  cancel: string;
  ok: string;
  error: string;
  body: string;
  /** Envoltório do aviso e das listas; só o Padrão os separa em células. */
  cell: string;
  footer: string;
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
    all: 'min-h-11 px-2 text-xs font-bold text-ash-300 hover:text-white focus-visible:outline-1 focus-visible:outline-accent',
    primary: 'lmb-btn lmb-btn-solid min-h-11 w-full whitespace-normal py-2',
    cancel: 'lmb-btn min-h-11 shrink-0',
    ok: 'text-xs leading-relaxed text-phosphor-300',
    error: 'text-xs leading-relaxed text-error',
    body: 'min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3',
    cell: '',
    footer: 'shrink-0 space-y-3 p-3 pt-0',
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
    all: 'min-h-11 text-[12px]',
    primary: 'bg-lcd-ink min-h-11 w-full text-[13px]',
    cancel: 'min-h-11 shrink-0 text-[12px]',
    ok: 'text-[13px] font-bold leading-snug',
    error: 'text-[13px] font-bold leading-snug',
    body: 'min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3',
    cell: '',
    footer: 'shrink-0 space-y-3 p-3 pt-0',
  },
  standard: {
    panel: 'gap-0.5 rounded-[10px] bg-surface-container-lowest font-sans text-bone shadow-panel',
    header: 'rounded-[2px] bg-surface-container py-2 pl-3.5 pr-1',
    title: 'text-base font-semibold',
    close:
      'flex size-11 items-center justify-center rounded-[4px] text-[#b3aba0] hover:text-bone focus-visible:outline-2 focus-visible:outline-accent',
    note: 'text-[13px] leading-snug text-[#b3aba0]',
    label: 'mb-2 text-xs text-[#b3aba0]',
    well: 'flex flex-col gap-0.5',
    row: 'flex min-h-12 w-full items-center justify-between gap-3 rounded-[2px] px-3 py-2 text-left text-[15px] font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
    rowOn: 'bg-[#3a2508] text-accent',
    rowOff: 'bg-surface-container-high active:bg-surface-container-highest',
    rowStatic: 'flex min-h-12 items-center justify-between gap-3 rounded-[2px] bg-surface-container-high px-3 py-1 text-[15px] font-semibold',
    hint: 'shrink-0 text-[13px] font-normal text-[#b3aba0]',
    all: 'min-h-11 rounded-[4px] px-2 text-sm font-semibold text-[#b3aba0] hover:text-bone focus-visible:outline-2 focus-visible:outline-accent',
    primary:
      'min-h-12 w-full rounded-[4px] bg-accent px-4 py-2 text-[15px] font-semibold text-surface focus-visible:outline-2 focus-visible:outline-bone disabled:bg-surface-container-high disabled:text-[#b3aba0]',
    cancel: 'min-h-11 shrink-0 rounded-[4px] bg-surface-container-highest px-3 text-sm font-semibold',
    ok: 'text-[13px] leading-snug',
    error: 'text-[13px] leading-snug text-error',
    body: 'flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain',
    cell: 'rounded-[2px] bg-surface-container px-3.5 py-3',
    footer: 'shrink-0 space-y-2 rounded-[2px] bg-surface-container p-3',
  },
};

/** Caixa de marcar na linguagem de cada aparelho. */
function CheckMark({ device, on }: { device: PlayerDeviceType; on: boolean }) {
  if (device === 'nokia') return <span aria-hidden className="shrink-0 whitespace-pre">{on ? '[x]' : '[ ]'}</span>;
  return (
    <span
      aria-hidden
      className={`flex size-5 shrink-0 items-center justify-center rounded-[3px] ${on ? 'bg-accent text-surface' : 'bg-surface-container-lowest shadow-[inset_0_0_0_1.5px_#7d756b]'}`}
    >
      {on && <Check size={15} strokeWidth={3} />}
    </span>
  );
}

const stop = (event: React.SyntheticEvent) => event.stopPropagation();

/** Entrega uma cópia do documento aberto a outro agente da mesa. Quem está fora do app a encontra ao voltar. */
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
  const { t, i18n } = useTranslation('player');
  const skin = SKINS[device];
  const online = useOnlineStatus();
  const [presence, setPresence] = useState<Record<string, Map<string, TablePresence>>>({});
  /** Colegas por mesa; ausente enquanto carrega, `null` quando a consulta falha. */
  const [mates, setMates] = useState<Record<string, TableMateInfo[] | null>>({});
  const [now, setNow] = useState(() => Date.now());
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  /** Destinatário da vez, para o botão contar o andamento. */
  const [progress, setProgress] = useState<{ at: number; of: number } | null>(null);
  const busy = progress !== null;
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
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
    let live = true;
    const stops = tableKey.split(',').map((groupId) =>
      whenScopeReady(wsId, () => {
        tableService
          .listMates(groupId, characterId)
          .catch((err) => {
            console.warn('[TransferDialog] mates:', err);
            return null;
          })
          .then((list) => live && setMates((prev) => ({ ...prev, [groupId]: list })));
        return () => {};
      }),
    );
    return () => {
      live = false;
      stops.forEach((end) => end());
    };
  }, [wsId, tableKey, characterId]);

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

  /** Todos da mesa na mesma missão, online primeiro; os de outra missão só são citados. */
  const { recipients, elsewhere } = useMemo(() => {
    const byId = new Map<string, Recipient>();
    const others = new Map<string, string>();
    for (const table of tables) {
      const listed = mates[table.id];
      // A presença guarda quem já saiu da mesa; as vagas dizem quem joga nela hoje.
      for (const slot of table.characterSlots || []) {
        const id = slot.characterId;
        if (id === characterId || byId.has(id)) continue;
        const signal = presence[table.id]?.get(id);
        const mate = listed?.find((m) => m.characterId === id);
        // Lista do servidor fora do ar: vale quem já deu sinal nesta mesa.
        if (listed ? !mate : !signal) continue;
        const codinome = mate?.codinome || signal?.codinome || t('unknown', { ns: 'common' });
        const here = isPresenceOnline(signal, now);
        // Online, a missão do sinal é mais nova que a da lista.
        if (here && signal ? signal.campaignId !== campaignId : mate ? !mate.sameMission : signal?.campaignId !== campaignId) {
          others.set(id, codinome);
          continue;
        }
        byId.set(id, { groupId: table.id, characterId: id, codinome, online: here });
      }
    }
    return {
      recipients: [...byId.values()].sort((a, b) => Number(b.online) - Number(a.online) || a.codinome.localeCompare(b.codinome)),
      elsewhere: [...others].filter(([id]) => !byId.has(id)).map(([, name]) => name).sort((a, b) => a.localeCompare(b)),
    };
  }, [tables, mates, presence, now, characterId, campaignId, t]);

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
  const searching = tables.some((table) => !presence[table.id] || mates[table.id] === undefined);
  // Quem já espera o mestre não pode ser marcado de novo.
  const available = recipients.filter((r) => !waitingFor.has(r.characterId));
  const selected = available.filter((r) => picked.has(r.characterId));
  const chosen = selected.length > 0 ? selected : recipients;
  const needsApproval = tables.some(
    (table) =>
      transferPolicyOf(table) === 'approval' && (chosen.length === 0 || chosen.some((r) => r.groupId === table.id)),
  );
  // "Marcar todos" deixa de fora quem já recebeu; essa pessoa ainda pode ser marcada à mão.
  const everyone = available.filter((r) => !deliveredTo.has(r.characterId));
  const allPicked = everyone.length > 0 && everyone.every((r) => picked.has(r.characterId));

  const toggle = (id: string) => {
    setOutcome(null);
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const deliver = async () => {
    if (selected.length === 0 || busy) return;
    const queue = selected;
    const result: Outcome = { approved: [], pending: [], waiting: [], failed: [] };
    setOutcome(null);
    // Um por vez: os pedidos do mesmo agente disputam a mesma transação no servidor.
    for (const [index, recipient] of queue.entries()) {
      setProgress({ at: index + 1, of: queue.length });
      try {
        const { transferId, status } = await tableService.requestTransfer({
          groupId: recipient.groupId,
          fromCharacterId: characterId,
          toCharacterId: recipient.characterId,
          intelId: evidence.id,
        });
        if (status === 'approved') result.approved.push(recipient);
        else {
          result.pending.push(recipient);
          result.waiting.push(transferId);
        }
      } catch (err) {
        console.warn('[TransferDialog] request:', err);
        const key = errorKey(err);
        result.failed.push({ name: recipient.codinome, key });
        if (STOP_KEYS.has(key.replace('transfer.error.', ''))) break;
      }
    }
    const sentIds = new Set([...result.approved, ...result.pending].map((r) => r.characterId));
    if (sentIds.size > 0) haptic('medium');
    setPicked((prev) => new Set([...prev].filter((id) => !sentIds.has(id))));
    setOutcome(result);
    setProgress(null);
  };

  /** "Vela, Pardal e Tique", no idioma do app. */
  const names = (list: Recipient[]) =>
    new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(list.map((r) => r.codinome));
  // "O mestre decide" deixa de valer quando ele decide com o diálogo aberto.
  const undecided = outcome?.waiting.some((id) => !sent.some((s) => s.id === id && s.status !== 'pending'));
  const notes: string[] = [];
  if (outcome) {
    const away = (list: Recipient[]) => list.filter((r) => !r.online);
    if (outcome.approved.length > 0) {
      notes.push(t('transfer.result.approved', { name: names(outcome.approved) }));
      const later = away(outcome.approved);
      if (later.length > 0) notes.push(t('transfer.result.waits', { count: later.length, name: names(later) }));
    }
    if (outcome.pending.length > 0 && undecided) {
      notes.push(t('transfer.result.pending', { name: names(outcome.pending) }));
      const later = away(outcome.pending);
      if (later.length > 0) notes.push(t('transfer.result.waitsPending', { count: later.length, name: names(later) }));
    }
  }

  const cancel = async (transfer: SentTransfer) => {
    if (cancelling) return;
    setOutcome(null);
    setCancelling(transfer.id);
    try {
      await tableService.cancelTransfer(transfer.groupId, transfer.id);
    } catch (err) {
      console.warn('[TransferDialog] cancel:', err);
      setOutcome({ approved: [], pending: [], waiting: [], failed: [{ name: transfer.toCodinome, key: errorKey(err) }] });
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
            {device === 'standard' ? <X size={22} aria-hidden /> : t('actions.x', { ns: 'common' })}
          </button>
        </header>

        <div className={skin.body}>
          <p className={`${skin.note} ${skin.cell}`}>
            {t('transfer.copyNote')}
            {needsApproval && ` ${t('transfer.approvalNote')}`}
          </p>

          <section aria-labelledby="transfer-mates" className={skin.cell}>
            <div className="flex items-center justify-between gap-3">
              <h3 id="transfer-mates" className={skin.label}>{t('transfer.mates')}</h3>
              {everyone.length > 1 && (
                <button
                  type="button"
                  disabled={busy}
                  className={`-mt-2 shrink-0 ${skin.all}`}
                  onClick={() => {
                    setOutcome(null);
                    setPicked(new Set(allPicked ? [] : everyone.map((r) => r.characterId)));
                  }}
                >
                  {t(allPicked ? 'transfer.clear' : 'transfer.pickAll')}
                </button>
              )}
            </div>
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
                        role="checkbox"
                        aria-checked={picked.has(recipient.characterId)}
                        disabled={busy}
                        onClick={() => toggle(recipient.characterId)}
                        className={`${skin.row} ${picked.has(recipient.characterId) ? skin.rowOn : skin.rowOff}`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <CheckMark device={device} on={picked.has(recipient.characterId)} />
                          <span className="min-w-0 truncate">{recipient.codinome}</span>
                        </span>
                        <span className={skin.hint}>
                          {t(deliveredTo.has(recipient.characterId) ? 'transfer.status.approved' : recipient.online ? 'transfer.isOnline' : 'transfer.isAway')}
                        </span>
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
            {elsewhere.length > 0 && <p className={`mt-2 ${skin.note}`}>{t('transfer.elsewhere', { names: elsewhere.join(', ') })}</p>}
          </section>

          {requests.length > 0 && (
            <section aria-labelledby="transfer-requests" className={skin.cell}>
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

        {/* No Padrão o rodapé é uma célula: vazio, ela não aparece, mas a região de aviso continua */}
        <footer className={device === 'standard' && recipients.length === 0 && !outcome ? 'sr-only' : skin.footer}>
          <div aria-live="polite">
            {notes.length > 0 && <p className={skin.ok}>{notes.join(' ')}</p>}
            {outcome?.failed.map(({ name, key }) => (
              <p key={`${name}${key}`} className={skin.error}>{t(key, { name })}</p>
            ))}
          </div>
          {available.length > 0 && (
            <button type="button" onClick={() => void deliver()} disabled={selected.length === 0 || busy || !online} className={skin.primary}>
              {progress
                ? progress.of > 1 ? t('transfer.sendingOf', progress) : t('transfer.sending')
                : selected.length > 1
                  ? t('transfer.submitMany', { count: selected.length })
                  : selected.length === 1
                    ? t('transfer.submit', { name: selected[0].codinome })
                    : t('transfer.choose')}
            </button>
          )}
        </footer>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
