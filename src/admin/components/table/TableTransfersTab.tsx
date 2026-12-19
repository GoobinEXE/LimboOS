import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDistance } from 'date-fns';
import { useDateLocale } from '../../../i18n/dateLocale';
import { transferPolicyOf } from '../../../lib/tableSettings';
import { tableService } from '../../../services/TableService';
import type { IntelTransfer, TransferErrorReason, TransferPolicy } from '../../../types/table';
import AssetThumb from '../assets/AssetThumb';
import { useAssetLightbox } from '../assets/AssetLightbox';
import MIcon from '../MIcon';
import { useToast } from '../ToastProvider';
import SegmentedControl, { type SegmentOption } from './SegmentedControl';
import { usePatchTable, type TableView } from './tableView';

const POLICIES: { value: TransferPolicy; icon: string }[] = [
  { value: 'approval', icon: 'gavel' },
  { value: 'free', icon: 'lock_open' },
  { value: 'off', icon: 'block' },
];

/** Recusas que a aprovação pode receber do servidor; as demais caem na mensagem geral. */
const DECIDE_ERRORS: Partial<Record<TransferErrorReason, string>> = {
  'not-at-table': 'table.transfers.error.notAtTable',
  'not-owned': 'table.transfers.error.notOwned',
  'already-owned': 'table.transfers.error.alreadyOwned',
  'not-transferable': 'table.transfers.error.notTransferable',
  'not-pending': 'table.transfers.error.notPending',
};

function reasonOf(err: unknown): TransferErrorReason | null {
  const details = (err as { details?: { reason?: TransferErrorReason } } | null)?.details;
  return details?.reason ?? null;
}

const RESULT_TONE: Record<string, string> = {
  approved: 'text-phosphor-400',
  direct: 'text-phosphor-400',
  denied: 'text-red-400',
  cancelled: 'text-ash-400',
};

/** Entregas de documento entre jogadores da mesa: regra, pedidos à espera e histórico. */
export default function TableTransfersTab({ table }: { table: TableView }) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const dateLocale = useDateLocale();
  const patchTable = usePatchTable(table.group);
  const { openAsset, lightbox } = useAssetLightbox();
  const { group, inventory, now } = table;
  const [transfers, setTransfers] = useState<IntelTransfer[] | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    setTransfers(null);
    return tableService.subscribeTransfers(group.id, setTransfers);
  }, [group.id]);

  const policy = transferPolicyOf(group);
  const policyOptions: SegmentOption<TransferPolicy>[] = POLICIES.map((p) => ({ ...p, label: t(`table.transfers.policy.${p.value}`) }));

  // Pedido mais antigo primeiro: é quem espera há mais tempo.
  const pending = useMemo(() => (transfers ?? []).filter((tr) => tr.status === 'pending').reverse(), [transfers]);
  const history = useMemo(() => (transfers ?? []).filter((tr) => tr.status !== 'pending'), [transfers]);

  const previewOf = (tr: IntelTransfer) => inventory.previewOf(tr.intelId, { title: tr.intelTitle, type: tr.intelType });
  const ago = (ms: number | undefined) =>
    formatDistance(Math.min(ms ?? now, now), now, { addSuffix: true, locale: dateLocale });

  const decide = async (tr: IntelTransfer, approve: boolean) => {
    setBusy((prev) => new Set(prev).add(tr.id));
    try {
      await tableService.decideTransfer(group.id, tr.id, approve);
      toast.success(
        approve
          ? t('table.transfers.approved', { title: tr.intelTitle, name: tr.toCodinome })
          : t('table.transfers.denied', { name: tr.fromCodinome }),
      );
    } catch (err) {
      const reason = reasonOf(err);
      const key = reason && DECIDE_ERRORS[reason];
      if (!key) console.error('[Mesa] decidir pedido:', err);
      toast.error(t(key || 'table.transfers.error.generic', { from: tr.fromCodinome, to: tr.toCodinome, title: tr.intelTitle }));
    } finally {
      setBusy((prev) => {
        const next = new Set(prev);
        next.delete(tr.id);
        return next;
      });
    }
  };

  const route = (tr: IntelTransfer) => (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] text-ash-300">
      <span className="max-w-full truncate">{tr.fromCodinome}</span>
      <MIcon name="arrow_forward" className="text-[14px] text-ash-500" />
      <span className="sr-only">{t('table.transfers.to')}</span>
      <span className="max-w-full truncate">{tr.toCodinome}</span>
    </span>
  );

  return (
    <div className="space-y-7">
      {lightbox}

      <section className="space-y-2">
        <h3 className="font-display text-sm font-bold text-bone">{t('table.transfers.policyTitle')}</h3>
        <SegmentedControl
          value={policy}
          options={policyOptions}
          onChange={(next) => void patchTable({ transferPolicy: next }, `trocas entre jogadores: ${next}`)}
          ariaLabel={t('table.transfers.policyTitle')}
          className="max-w-xl"
        />
        <p className="max-w-prose text-[12px] leading-relaxed text-ash-400" aria-live="polite">
          {t(`table.transfers.policyEffect.${policy}`)}
        </p>
      </section>

      <section className="space-y-3">
        <h3 className="flex items-center gap-2 font-display text-sm font-bold text-bone">
          {t('table.transfers.pending')}
          {pending.length > 0 && (
            <span className="rounded-inset bg-accent-20 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-primary">{pending.length}</span>
          )}
        </h3>
        {transfers === null ? (
          <p role="status" className="text-[13px] text-ash-400">{t('loading.data')}</p>
        ) : pending.length === 0 ? (
          <p className="text-[13px] text-ash-400">{t(`table.transfers.noPending.${policy}`)}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {pending.map((tr) => {
              const preview = previewOf(tr);
              const working = busy.has(tr.id);
              return (
                <li key={tr.id} className="flex flex-col gap-3 rounded-card bg-surface-container-low p-3 shadow-hairline">
                  <div className="flex min-w-0 items-start gap-3">
                    <AssetThumb preview={preview} size="md" onOpen={() => openAsset([preview], preview.id)} />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-bone">{preview.title}</p>
                      {route(tr)}
                      <p className="text-[12px] text-ash-500">{t('table.transfers.asked', { when: ago(tr.createdAt?.toMillis()) })}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" disabled={working} onClick={() => void decide(tr, false)} className="lmb-btn min-h-11">
                      {t('table.transfers.deny')}
                    </button>
                    <button type="button" disabled={working} onClick={() => void decide(tr, true)} className="lmb-btn lmb-btn-solid min-h-11">
                      {t('table.transfers.approve')}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {transfers !== null && (
        <section className="space-y-3">
          <h3 className="font-display text-sm font-bold text-bone">{t('table.transfers.history')}</h3>
          {history.length === 0 ? (
            <p className="text-[13px] text-ash-400">{t('table.transfers.noHistory')}</p>
          ) : (
            <ul className="space-y-1">
              {history.map((tr) => {
                const preview = previewOf(tr);
                const result = tr.status === 'approved' && !tr.decidedBy ? 'direct' : tr.status;
                return (
                  <li key={tr.id} className="flex min-w-0 items-center gap-3 rounded-control bg-surface-container-low p-2">
                    <AssetThumb preview={preview} size="sm" onOpen={() => openAsset([preview], preview.id)} />
                    <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                      <p className="truncate text-[13px] font-semibold text-bone sm:flex-1">{preview.title}</p>
                      <div className="min-w-0 sm:flex-1">{route(tr)}</div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={`text-[12px] font-semibold ${RESULT_TONE[result] ?? 'text-ash-400'}`}>{t(`table.transfers.result.${result}`)}</p>
                      <p className="text-[12px] text-ash-500">{ago((tr.decidedAt ?? tr.createdAt)?.toMillis())}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
