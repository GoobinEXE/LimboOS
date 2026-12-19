import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AssetPreview } from '../assets/types';
import AssetThumb from '../assets/AssetThumb';
import DeliverShell from '../DeliverShell';
import MIcon from '../MIcon';
import AgentAvatar from './AgentAvatar';
import type { TableMember } from './tableMembers';

export type BulkMode = 'give' | 'take';

export interface BulkPair {
  member: TableMember;
  intelId: string;
}

/**
 * Resumo antes de entregar ou recolher vários documentos: quem participa e
 * quantos cada um ganha ou perde. Quem já tem (ou não tem) não entra na conta.
 */
export default function TableBulkDrawer({
  mode,
  previews,
  members,
  ownersOf,
  initialAgent,
  onClose,
  onConfirm,
}: {
  mode: BulkMode;
  previews: AssetPreview[];
  members: TableMember[];
  ownersOf: (intelId: string) => ReadonlySet<string>;
  /** Filtro de agente da lista, quando há: só ele começa marcado. */
  initialAgent?: string;
  onClose: () => void;
  onConfirm: (pairs: BulkPair[]) => Promise<boolean>;
}) {
  const { t } = useTranslation('admin');
  const [busy, setBusy] = useState(false);

  const pairsOf = useMemo(() => {
    const map = new Map<string, BulkPair[]>();
    members.forEach((member) =>
      map.set(
        member.key,
        previews
          .filter((p) => ownersOf(p.id).has(member.key) === (mode === 'take'))
          .map((p) => ({ member, intelId: p.id })),
      ),
    );
    return map;
  }, [members, previews, ownersOf, mode]);

  // Entregar parte de "todos a quem falta"; recolher parte de ninguém, para não tirar por engano.
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    () => new Set(initialAgent ? [initialAgent] : mode === 'give' ? members.map((m) => m.key) : []),
  );
  const pairs = members.filter((m) => picked.has(m.key)).flatMap((m) => pairsOf.get(m.key) ?? []);

  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const confirm = async () => {
    setBusy(true);
    const ok = await onConfirm(pairs);
    if (ok) onClose();
    else setBusy(false);
  };

  return (
    <DeliverShell
      title={t(mode === 'give' ? 'table.bulk.giveTitle' : 'table.bulk.takeTitle')}
      subtitle={t('table.bulk.docs', { count: previews.length })}
      onClose={busy ? undefined : onClose}
    >
      <div className="custom-scrollbar flex-1 space-y-6 overflow-y-auto p-5 font-sans">
        <ul className="flex flex-wrap gap-2">
          {previews.slice(0, 24).map((p) => (
            <li key={p.id} title={p.title}><AssetThumb preview={p} size="sm" /><span className="sr-only">{p.title}</span></li>
          ))}
          {previews.length > 24 && <li className="self-center text-[12px] text-ash-400">+{previews.length - 24}</li>}
        </ul>
        <ul className="space-y-1.5">
          {members.map((member) => {
            const count = pairsOf.get(member.key)?.length ?? 0;
            const on = picked.has(member.key) && count > 0;
            return (
              <li key={member.key}>
                <button
                  type="button"
                  aria-pressed={on}
                  disabled={count === 0 || busy}
                  onClick={() => toggle(member.key)}
                  className={`flex w-full min-w-0 items-center gap-3 rounded-control p-2.5 text-left transition-colors disabled:opacity-50 ${
                    on ? 'bg-accent-10' : 'bg-surface-container hover:bg-surface-container-high'
                  }`}
                >
                  <AgentAvatar member={member} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-bone">{member.codinome}</span>
                    <span className="block text-[12px] text-ash-400">
                      {count === 0
                        ? t(mode === 'give' ? 'table.bulk.hasAll' : 'table.bulk.hasNone')
                        : t(mode === 'give' ? 'table.bulk.receives' : 'table.bulk.loses', { count })}
                    </span>
                  </span>
                  {count > 0 && (
                    <MIcon name={on ? 'check_box' : 'check_box_outline_blank'} className={`text-xl ${on ? 'text-primary' : 'text-ash-500'}`} />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex justify-end gap-2 border-t border-border-subtle bg-black/30 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button type="button" disabled={busy} onClick={onClose} className="lmb-btn lmb-btn-ghost">{t('common.cancel')}</button>
        <button
          type="button"
          disabled={busy || pairs.length === 0}
          onClick={() => void confirm()}
          className={`lmb-btn ${mode === 'give' ? 'lmb-btn-solid' : 'lmb-btn-danger'}`}
        >
          {busy && <MIcon name="progress_activity" className="animate-spin text-sm" />}
          {t(mode === 'give' ? 'table.bulk.giveAction' : 'table.bulk.takeAction', { count: pairs.length })}
        </button>
      </div>
    </DeliverShell>
  );
}
