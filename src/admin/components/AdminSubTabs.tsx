import React, { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { ADMIN_SPRING_INDICATOR } from '../lib/motion';
import MIcon from './MIcon';

export interface AdminSubTab<T extends string> {
  id: T;
  label: string;
  icon: string;
  /** Aba visível mas inativa (ex.: seções da missão antes de salvar). */
  disabled?: boolean;
  title?: string;
}

interface AdminSubTabsProps<T extends string> {
  tabs: AdminSubTab<T>[];
  active: T;
  onChange: (id: T) => void;
  /** layoutId único por painel para o indicador não saltar entre listas */
  indicatorId: string;
  ariaLabel: string;
}

/**
 * Sub-abas dos painéis admin (Conteúdo, Mesa, Sistema…): tablist com
 * ativação manual. Setas ←/→ e Home/End só movem o foco; Enter/Espaço ou
 * clique ativam. Cada ativação vira uma entrada de histórico, então mover
 * o foco pelas abas não pode navegar.
 */
export default function AdminSubTabs<T extends string>({
  tabs,
  active,
  onChange,
  indicatorId,
  ariaLabel,
}: AdminSubTabsProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);

  // No celular a lista rola numa linha só: a aba ativa nunca fica escondida
  useEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>(`[data-tab-id="${active}"]`);
    if (!list || !tab || list.scrollWidth <= list.clientWidth) return;
    list.scrollTo({ left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' });
  }, [active]);

  const focusTab = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length];
    listRef.current?.querySelector<HTMLButtonElement>(`[data-tab-id="${next.id}"]`)?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const focusedId = (document.activeElement as HTMLElement | null)?.dataset.tabId;
    const index = tabs.findIndex((tab) => tab.id === (focusedId ?? active));
    if (e.key === 'ArrowRight') { e.preventDefault(); focusTab(index + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); focusTab(index - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusTab(0); }
    else if (e.key === 'End') { e.preventDefault(); focusTab(tabs.length - 1); }
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className="relative flex items-end gap-1 -mx-4 px-4 overflow-x-auto overscroll-x-contain no-scrollbar border-b border-seam sm:mx-0 sm:px-0 lg:flex-wrap lg:overflow-visible"
    >
      {tabs.map((tab) => {
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-tab-id={tab.id}
            aria-selected={isActive}
            aria-disabled={tab.disabled || undefined}
            tabIndex={isActive ? 0 : -1}
            title={tab.title}
            onClick={() => !tab.disabled && onChange(tab.id)}
            className={`relative shrink-0 whitespace-nowrap flex items-center gap-2 h-11 lg:h-10 px-3 lg:px-4 text-[11px] lg:text-[10px] font-display font-bold tracking-[0.1em] uppercase rounded-t-inset transition-colors ${
              isActive
                ? 'text-primary'
                : tab.disabled
                  ? 'text-ash-700 cursor-not-allowed'
                  : 'text-ash-500 hover:text-bone hover:bg-white/[0.03]'
            }`}
          >
            <MIcon name={tab.icon} className="text-base" />
            <span>{tab.label}</span>
            {isActive && (
              <motion.span
                layoutId={indicatorId}
                className="absolute left-2 right-2 bottom-0 lg:-bottom-px h-0.5 bg-accent"
                transition={ADMIN_SPRING_INDICATOR}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
