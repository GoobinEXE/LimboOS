import React from 'react';
import { useTranslation } from 'react-i18next';
import MIcon from '../MIcon';
import { agentInitials, type TableMember } from './tableMembers';

/**
 * Quem da mesa tem o documento: marca cheia recolhe, marca vazia entrega.
 * `compact` mostra só as iniciais (rodapé da capa).
 */
export default function OwnerMarks({
  title,
  members,
  owners,
  unreadable,
  busy,
  compact = false,
  onGive,
  onTake,
}: {
  title: string;
  members: TableMember[];
  owners: ReadonlySet<string>;
  /** Agentes cujo inventário não abriu: não dá para dizer se têm. */
  unreadable: ReadonlySet<string>;
  busy: (memberKey: string) => boolean;
  compact?: boolean;
  onGive: (member: TableMember) => void;
  onTake: (member: TableMember) => void;
}) {
  const { t } = useTranslation('admin');
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={t('table.docs.owners', { title })}>
      {members.map((member) => {
        const has = owners.has(member.key);
        const unknown = unreadable.has(member.key);
        const label = unknown
          ? t('table.docs.markUnknown', { name: member.codinome })
          : t(has ? 'table.docs.markTake' : 'table.docs.markGive', { name: member.codinome, title });
        return (
          <li key={member.key} className="min-w-0">
            <button
              type="button"
              aria-label={label}
              title={label}
              disabled={unknown || busy(member.key)}
              onClick={() => (has ? onTake(member) : onGive(member))}
              className={`flex h-8 items-center justify-center gap-1 rounded-control font-display text-[11px] font-bold leading-none transition-colors active:translate-y-px disabled:opacity-40 pointer-coarse:h-10 ${
                compact ? 'w-8 pointer-coarse:w-10' : 'max-w-32 px-2'
              } ${has ? 'bg-accent-20 text-primary shadow-hairline' : 'bg-surface-sunken text-ash-500 shadow-pressed hover:text-bone'}`}
            >
              {!compact && <MIcon name={unknown ? 'help' : has ? 'check' : 'add'} className="text-[13px]" />}
              <span className="truncate">{compact ? agentInitials(member.codinome) : member.codinome}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
