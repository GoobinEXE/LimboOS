import React from 'react';
import MIcon from '../MIcon';
import { accessLevelLabel } from '../../lib/intelDisplay';
import type { AssetPreview } from './types';
import AssetThumb from './AssetThumb';
import AssetAudioButton from './AssetAudioButton';

/**
 * Linha de escolha com miniatura: a miniatura amplia, o resto da linha marca.
 * `single` troca a caixa de marcar por um círculo (escolha única).
 */
export default function AssetRow({
  preview,
  selected,
  disabled = false,
  single = false,
  hideMarker = false,
  badge,
  onSelect,
  onOpen,
}: {
  preview: AssetPreview;
  selected: boolean;
  disabled?: boolean;
  single?: boolean;
  /** Sem a caixa de marcar, para telas em que o clique já escolhe e fecha. */
  hideMarker?: boolean;
  badge?: React.ReactNode;
  onSelect: () => void;
  onOpen: () => void;
}) {
  const caption = [preview.typeLabel, preview.level ? accessLevelLabel(preview.level) : null, preview.detail].filter(Boolean).join(' · ');
  return (
    <div
      className={`flex items-stretch rounded-control transition-colors ${
        selected ? 'bg-accent-20' : disabled ? 'bg-surface-raised' : 'bg-surface-panel hover:bg-surface-container-high'
      }`}
    >
      <div className="flex items-center gap-1.5 p-1.5">
        <AssetThumb preview={preview} size="md" onOpen={onOpen} className={disabled ? 'opacity-60' : ''} />
        <AssetAudioButton preview={preview} />
      </div>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={hideMarker ? undefined : selected}
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-r-control py-2 pl-1.5 pr-3 text-left disabled:cursor-not-allowed"
      >
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[13px] font-semibold leading-snug ${selected ? 'text-primary' : disabled ? 'text-ash-400' : 'text-bone'}`}>
            {preview.title}
          </span>
          <span className="block truncate text-[12px] leading-snug text-ash-500">{caption}</span>
        </span>
        {badge && <span className="max-w-[45%] shrink-0">{badge}</span>}
        {!disabled && !hideMarker && (
          <span
            aria-hidden
            className={`flex h-6 w-6 shrink-0 items-center justify-center text-base ${single ? 'rounded-full' : 'rounded-control'} ${
              selected ? 'bg-accent text-black' : 'bg-surface-sunken text-transparent shadow-pressed'
            }`}
          >
            <MIcon name="check" />
          </span>
        )}
      </button>
    </div>
  );
}
