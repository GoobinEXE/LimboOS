import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { ADMIN_SPRING_INDICATOR } from '../lib/motion';
import { modKeyLabel } from '../lib/platform';
import { ADMIN_DESTINATIONS, ADMIN_NAV_GROUPS, type AdminDestinationId } from '../lib/adminNavigation';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import MIcon from './MIcon';

interface SidebarProps {
  activeDest: AdminDestinationId;
  /** Destino ativo leva à raiz dele; os outros voltam à última rota visitada. */
  hrefFor: (dest: AdminDestinationId) => string;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  /** Itens à espera do mestre em cada destino. */
  badges?: Partial<Record<AdminDestinationId, number>>;
}

export default function Sidebar({ activeDest, hrefFor, isCollapsed, onToggleCollapse, badges }: SidebarProps) {
  const { t } = useTranslation('admin');
  const mod = modKeyLabel();

  const groups = ADMIN_NAV_GROUPS.map((group) => ({
    title: t(group.labelKey),
    items: ADMIN_DESTINATIONS.filter((d) => d.group === group.id).map((d) => ({
      id: d.id,
      label: t(d.labelKey),
      icon: d.icon,
      shortcut: d.shortcut,
    })),
  }));

  return (
    <aside
      className={clsx(
        'bg-surface-container-low border-r border-seam hidden lg:flex flex-col z-40 overflow-hidden shrink-0',
        'transition-[width] duration-300 ease-drawer motion-reduce:transition-none',
        isCollapsed ? 'w-18' : 'w-60'
      )}
    >
      {/* Marca: mesma altura do Header para alinhar a linha de horizonte */}
      <div
        className={clsx(
          'h-14 border-b border-seam flex items-center shrink-0',
          isCollapsed ? 'justify-center' : 'px-6'
        )}
      >
        {isCollapsed ? (
          <span className="font-display font-bold text-sm leading-none tracking-tight text-bone">
            {t('sidebar.brandCollapsed')}
          </span>
        ) : (
          <div className="flex items-baseline gap-2 whitespace-nowrap">
            <span className="w-1.5 h-4 bg-accent self-center" aria-hidden />
            <span className="text-lg font-bold tracking-tight text-bone font-display leading-none">
              {t('sidebar.brand')}
            </span>
          </div>
        )}
      </div>
      {!isCollapsed && <WorkspaceSwitcher className="px-4 py-3 border-b border-seam" />}

      <nav
        aria-label={t('sidebar.navLabel')}
        className={clsx(
          'flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar',
          isCollapsed ? 'px-2 py-4 space-y-3' : 'px-3 py-5 space-y-6'
        )}
      >
        {groups.map((group) => (
          <div key={group.title}>
            {isCollapsed ? (
              <div className="h-px bg-border-subtle mx-3 mb-3" aria-hidden />
            ) : (
              <h3 className="px-3 mb-2 text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.12em] whitespace-nowrap">
                {group.title}
              </h3>
            )}
            <ul className="space-y-px">
              {group.items.map((item) => {
                const isActive = activeDest === item.id;
                const badge = badges?.[item.id] ?? 0;
                return (
                  <li key={item.id}>
                    <Link
                      to={hrefFor(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      title={isCollapsed ? `${item.label} (${mod}${item.shortcut})` : undefined}
                      className={clsx(
                        'w-full h-10 flex items-center text-left relative group rounded-inset transition-colors',
                        isCollapsed ? 'justify-center' : 'px-3 gap-3',
                        isActive
                          ? 'text-primary'
                          : 'text-ash-400 hover:text-bone hover:bg-white/[0.03]'
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="admin-sidebar-indicator"
                          className="absolute inset-0 rounded-inset bg-accent-05"
                          transition={ADMIN_SPRING_INDICATOR}
                        >
                          <span className="absolute left-0 top-2 bottom-2 w-0.5 bg-accent" />
                        </motion.span>
                      )}
                      <MIcon name={item.icon} className={clsx(
                          'relative z-10 transition-colors',
                          isCollapsed ? 'text-xl' : 'text-[18px]',
                          isActive ? 'text-accent' : 'text-ash-500 group-hover:text-ash-300'
                        )} />
                      {badge > 0 && (
                        <span
                          className={clsx(
                            'z-10 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold leading-none tabular-nums text-black',
                            isCollapsed ? 'absolute right-2 top-1' : 'relative order-1'
                          )}
                        >
                          <span aria-hidden>{badge > 99 ? '99+' : badge}</span>
                          <span className="sr-only">{t('table.transfers.waiting', { count: badge })}</span>
                        </span>
                      )}
                      {!isCollapsed && (
                        <>
                          <span className="relative z-10 flex-1 font-display uppercase font-bold tracking-[0.18em] text-[10px] whitespace-nowrap overflow-hidden">
                            {item.label}
                          </span>
                          <kbd
                            className={clsx(
                              'relative z-10 text-[10px] text-ash-500 transition-opacity',
                              isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                            )}
                          >
                            {mod}
                            {item.shortcut}
                          </kbd>
                        </>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-seam shrink-0">
        <button
          type="button"
          onClick={onToggleCollapse}
          className={clsx(
            'w-full h-11 flex items-center gap-3 text-ash-500 hover:text-bone hover:bg-white/[0.03] transition-colors group',
            isCollapsed ? 'justify-center' : 'px-6'
          )}
          title={`${isCollapsed ? t('sidebar.expandTitle') : t('sidebar.collapseTitle')} (${mod}\\)`}
          aria-expanded={!isCollapsed}
        >
          {isCollapsed ? (
            <ChevronRight size={16} />
          ) : (
            <>
              <ChevronLeft size={16} />
              <span className="flex-1 text-left font-display uppercase font-bold tracking-[0.1em] text-[10px] whitespace-nowrap">
                {t('sidebar.collapse')}
              </span>
              <kbd className="text-[10px] text-ash-500">{mod}\</kbd>
            </>
          )}
        </button>
      </div>

    </aside>
  );
}
