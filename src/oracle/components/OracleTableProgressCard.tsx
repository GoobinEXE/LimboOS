import React from 'react';
import type { PublicOracleSlotSummary } from '../../types/oracle';

interface OracleTableProgressCardProps {
  rows?: PublicOracleSlotSummary[];
  compact?: boolean;
}

const STATUS_STYLE: Record<PublicOracleSlotSummary['status'], { label: string; cls: string }> = {
  pending: { label: 'DISPONÍVEL', cls: 'bg-surface-panel text-ash-400' },
  submitted: { label: 'TRAVADO', cls: 'bg-amber-500/15 text-amber-300' },
  revealed: { label: 'REVELADO', cls: 'bg-phosphor-500/15 text-phosphor-300' },
  // A Function tira vagas desqualificadas do painel público; fica só para o tipo.
  disqualified: { label: 'ENCERRADO', cls: 'bg-red-500/15 text-red-300' },
};

export default function OracleTableProgressCard({ rows, compact = false }: OracleTableProgressCardProps) {
  if (!rows || rows.length === 0) return null;

  return (
    <section className="bg-surface-raised rounded-panel shadow-panel p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-display font-bold uppercase tracking-[0.14em] text-ash-300">
          Progresso da Mesa
        </h2>
        <span className="text-[11px] font-mono text-ash-500 tabular-nums">
          {rows.filter((r) => r.status !== 'pending').length}/{rows.length} respondidos
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className={`w-full text-left border-collapse ${compact ? 'text-xs' : 'text-xs sm:text-sm'}`}>
          <thead>
            <tr className="border-b border-border-subtle text-[10px] font-mono uppercase tracking-wider text-ash-500">
              <th className="py-2 pr-3 font-semibold">Vaga</th>
              <th className="py-2 pr-3 font-semibold">Status</th>
              <th className="py-2 pr-3 font-semibold">Participante</th>
              <th className="py-2 font-semibold">Resultado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const st = STATUS_STYLE[row.status] || STATUS_STYLE.pending;
              return (
                <tr
                  key={`${row.slotLabel}-${idx}`}
                  className={`border-b border-border-subtle/60 last:border-b-0 ${
                    row.isCurrent ? 'bg-accent-10/40' : ''
                  }`}
                >
                  <td className="py-2.5 pr-3 font-mono text-bone whitespace-nowrap">
                    {row.slotLabel}
                    {row.isCurrent && (
                      <span className="ml-1.5 text-[10px] text-accent font-semibold">(você)</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    <span className={`inline-block px-2 py-0.5 rounded-inset text-[10px] font-mono font-bold ${st.cls}`}>
                      {st.label}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-ash-300">
                    {row.displayName || '—'}
                    {row.secondaryName ? (
                      <span className="text-ash-500"> · {row.secondaryName}</span>
                    ) : null}
                  </td>
                  <td className="py-2.5 text-bone font-medium">
                    {row.resultSheetName || <span className="text-ash-500">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
