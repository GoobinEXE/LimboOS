import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MIcon from '../MIcon';
import type { AssetView } from './types';

const PREFIX = 'limboos.admin.view.';

function readView(key: string, fallback: AssetView): AssetView {
  try {
    const saved = window.localStorage.getItem(PREFIX + key);
    return saved === 'list' || saved === 'cover' ? saved : fallback;
  } catch {
    return fallback;
  }
}

/** Lista ou capa, lembrado por tela neste navegador. */
export function useAssetView(storageKey: string, fallback: AssetView = 'list'): [AssetView, (v: AssetView) => void] {
  const [view, setViewState] = useState<AssetView>(() => readView(storageKey, fallback));
  const setView = useCallback(
    (next: AssetView) => {
      setViewState(next);
      try {
        window.localStorage.setItem(PREFIX + storageKey, next);
      } catch {
        /* armazenamento indisponível: a escolha vale só nesta visita */
      }
    },
    [storageKey],
  );
  return [view, setView];
}

export default function AssetViewToggle({
  value,
  onChange,
  className = '',
}: {
  value: AssetView;
  onChange: (view: AssetView) => void;
  className?: string;
}) {
  const { t } = useTranslation('admin');
  const options: { id: AssetView; icon: string; label: string }[] = [
    { id: 'list', icon: 'list', label: t('assets.view.list') },
    { id: 'cover', icon: 'grid_view', label: t('assets.view.cover') },
  ];
  return (
    <div
      role="group"
      aria-label={t('assets.view.label')}
      className={`inline-flex shrink-0 gap-0.5 rounded-control bg-surface-sunken p-0.5 shadow-pressed ${className}`}
    >
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            aria-label={o.label}
            title={o.label}
            onClick={() => onChange(o.id)}
            className={`flex h-8 w-9 items-center justify-center rounded-inset text-base transition-colors pointer-coarse:h-10 pointer-coarse:w-11 ${
              active ? 'bg-accent-20 text-primary' : 'text-ash-500 hover:bg-white/5 hover:text-bone'
            }`}
          >
            <MIcon name={o.icon} />
          </button>
        );
      })}
    </div>
  );
}
