import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { clsx } from 'clsx';
import { motion } from 'motion/react';
import { ADMIN_SPRING_INDICATOR } from '../lib/motion';
import { ADMIN_DESTINATIONS, type AdminDestinationId } from '../lib/adminNavigation';
import MIcon from './MIcon';

interface AdminTabBarProps {
  activeDest: AdminDestinationId;
  /** Destino ativo leva à raiz dele; os outros voltam à última rota visitada. */
  hrefFor: (dest: AdminDestinationId) => string;
  /** Tocar no destino já ativo: rola o conteúdo para o topo. */
  onReselect: () => void;
  /** Itens à espera do mestre em cada destino. */
  badges?: Partial<Record<AdminDestinationId, number>>;
}

/** Os cinco destinos ao alcance do polegar, abaixo de `lg` (onde a barra lateral some). */
export default function AdminTabBar({ activeDest, hrefFor, onReselect, badges }: AdminTabBarProps) {
  const { t } = useTranslation('admin');

  return (
    <nav
      aria-label={t('tabBar.label')}
      className="hide-on-keyboard lg:hidden shrink-0 z-40 bg-surface-container-low border-t border-seam pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    >
      <ul className="flex h-14">
        {ADMIN_DESTINATIONS.map((dest) => {
          const isActive = dest.id === activeDest;
          const badge = badges?.[dest.id] ?? 0;
          return (
            <li key={dest.id} className="flex-1 min-w-0">
              <Link
                to={hrefFor(dest.id)}
                onClick={() => isActive && onReselect()}
                aria-current={isActive ? 'page' : undefined}
                className={clsx(
                  'relative h-full flex flex-col items-center justify-center gap-1 select-none transition-colors',
                  isActive ? 'text-primary' : 'text-ash-500 active:text-bone'
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="admin-tabbar-indicator"
                    className="absolute top-0 inset-x-4 h-0.5 bg-accent"
                    transition={ADMIN_SPRING_INDICATOR}
                  />
                )}
                <span className="relative flex">
                  <MIcon name={dest.icon} className={clsx('text-[21px]', isActive && 'text-accent')} />
                  {badge > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold leading-none tabular-nums text-black">
                      <span aria-hidden>{badge > 99 ? '99+' : badge}</span>
                      <span className="sr-only">{t('table.transfers.waiting', { count: badge })}</span>
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate px-0.5 font-display font-bold text-[11px] leading-none">
                  {t(dest.labelKey)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
