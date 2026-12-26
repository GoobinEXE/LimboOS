import { formatDistanceToNow } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { useDateLocale } from '../../i18n/dateLocale';
import type { TableMate } from '../hooks/useTableRoster';

/** Situação do colega. A forma da marca muda junto com o texto: cor sozinha não informa. */
export function PresenceText({ mate: { state, lastSeen } }: { mate: TableMate }) {
  const { t } = useTranslation('standard');
  const locale = useDateLocale();
  const when = state === 'away' && lastSeen ? formatDistanceToNow(lastSeen, { addSuffix: true, locale }) : '';
  return (
    <span className={`pres ${state}`}>
      <i aria-hidden />
      {when ? t('presence.seen', { when }) : t(`presence.${state}`)}
    </span>
  );
}

/** "2 na sessão · 1 online fora dela · 1 fora do app", sem os grupos vazios. */
export function usePresenceSummary(mates: readonly TableMate[]): string {
  const { t } = useTranslation('standard');
  return (['session', 'table', 'away'] as const)
    .map((state) => ({ state, count: mates.filter((mate) => mate.state === state).length }))
    .filter(({ count }) => count > 0)
    .map(({ state, count }) => t(`presence.count.${state}`, { count }))
    .join(' · ');
}
