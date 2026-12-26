import React, { useId } from 'react';
import MIcon from '../MIcon';

export interface SegmentOption<V extends string> {
  value: V;
  label: string;
  icon?: string;
}

/** Escolha única em faixa. Rádios nativos por baixo: setas, foco e leitor de tela de graça. */
export default function SegmentedControl<V extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false,
  className = '',
  iconsFromSm = false,
}: {
  value: V;
  options: readonly SegmentOption<V>[];
  onChange: (value: V) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  /** Some com os ícones em telas estreitas, para os rótulos caberem. */
  iconsFromSm?: boolean;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`flex min-w-0 gap-0.5 rounded-control bg-surface-sunken p-0.5 shadow-pressed ${disabled ? 'opacity-50' : ''} ${className}`}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <label
            key={o.value}
            className={`relative flex h-8 min-w-0 flex-auto cursor-pointer select-none items-center justify-center gap-1.5 rounded-inset px-2.5 font-display text-[11px] font-bold leading-none transition-colors has-[:focus-visible]:outline-1 has-[:focus-visible]:outline-accent pointer-coarse:h-10 ${
              active ? 'bg-accent-20 text-primary' : 'text-ash-400 hover:bg-white/5 hover:text-bone'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={active}
              disabled={disabled}
              onChange={() => onChange(o.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {o.icon && <MIcon name={o.icon} className={`text-[14px] ${iconsFromSm ? 'max-sm:hidden' : ''}`} />}
            <span className="truncate">{o.label}</span>
          </label>
        );
      })}
    </div>
  );
}
