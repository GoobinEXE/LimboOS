import React from 'react';
import { useTranslation } from 'react-i18next';
import { agentInitials, type TableMember } from './tableMembers';

const SIZE = { sm: 'h-8 w-8 text-[10px]', md: 'h-12 w-12 text-sm' } as const;

/** Foto do agente (ou iniciais) com o ponto de presença no canto. */
export default function AgentAvatar({ member, size = 'md' }: { member: TableMember; size?: keyof typeof SIZE }) {
  const { t } = useTranslation('admin');
  return (
    <span className={`relative block shrink-0 ${SIZE[size]}`}>
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-control bg-surface-sunken font-display font-bold text-ash-400">
        {member.character.profilePhotoUrl ? (
          <img src={member.character.profilePhotoUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <span aria-hidden>{agentInitials(member.codinome)}</span>
        )}
      </span>
      {member.online && (
        <span
          role="img"
          aria-label={t(member.state === 'session' ? 'table.inSession' : 'table.elsewhere')}
          className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface ${member.state === 'session' ? 'bg-phosphor-500' : 'border-2 border-phosphor-500 bg-surface'}`}
        />
      )}
    </span>
  );
}
