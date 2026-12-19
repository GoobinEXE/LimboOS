import React from 'react';
import { useTranslation } from 'react-i18next';
import { Maximize2 } from 'lucide-react';
import MIcon from '../MIcon';
import { accessLevelLabel } from '../../lib/intelDisplay';
import type { AssetPreview } from './types';
import AssetVisual from './AssetVisual';
import { useAssetAudio } from './assetAudio';
import { AudioToggle } from './AssetAudioButton';

interface AssetCoverProps {
  preview: AssetPreview;
  selected?: boolean;
  /** Não dá para selecionar; ampliar continua funcionando. */
  disabled?: boolean;
  /** Selo no pé da imagem (ex.: "2 de 5 já têm"). */
  badge?: React.ReactNode;
  /** Ações próprias da tela, fora da área de seleção. */
  footer?: React.ReactNode;
  /** Sem a caixa de marcar, para telas em que o clique já escolhe e fecha. */
  hideMarker?: boolean;
  onSelect?: () => void;
  onOpen: () => void;
  className?: string;
}

/**
 * Cartão de capa: a prévia do arquivo em 4:3 e o título embaixo. Selecionar,
 * ampliar e ouvir são botões irmãos; o de seleção cobre o cartão por baixo dos outros.
 * Sem `onSelect`, o cartão inteiro amplia.
 */
export default function AssetCover({
  preview,
  selected = false,
  disabled = false,
  badge,
  footer,
  hideMarker = false,
  onSelect,
  onOpen,
  className = '',
}: AssetCoverProps) {
  const { t } = useTranslation('admin');
  const audio = useAssetAudio(preview.kind === 'audio' ? preview.url : undefined);
  const selectable = Boolean(onSelect);
  const caption = [preview.typeLabel, preview.level ? accessLevelLabel(preview.level) : null, preview.detail]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className={`group/cover relative flex min-w-0 flex-col overflow-hidden rounded-card shadow-hairline transition-colors ${
        selected ? 'bg-accent-20' : 'bg-surface-panel hover:bg-surface-container-high'
      } ${className}`}
    >
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className={`relative aspect-[4/3] w-full overflow-hidden bg-surface-sunken ${disabled ? 'opacity-45' : ''}`}>
          <AssetVisual preview={preview} variant="cover" playing={audio.playing} />
        </div>
        <div className="min-w-0 px-2.5 py-2">
          <p title={preview.title} className={`line-clamp-2 text-[12px] font-semibold leading-snug wrap-anywhere ${selected ? 'text-primary' : 'text-bone'}`}>
            {preview.title}
          </p>
          <p title={caption} className="truncate text-[11px] leading-snug text-ash-500">
            {caption}
          </p>
        </div>

        <button
          type="button"
          disabled={selectable && disabled}
          aria-pressed={selectable && !hideMarker ? selected : undefined}
          aria-label={selectable ? preview.title : t('assets.enlargeName', { name: preview.title })}
          onClick={onSelect ?? onOpen}
          className="absolute inset-0 rounded-t-card focus-visible:-outline-offset-2! disabled:cursor-not-allowed"
        />

        {selectable && !disabled && !hideMarker && (
          <span
            aria-hidden
            className={`pointer-events-none absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-control text-base shadow-lg ${
              selected ? 'bg-accent text-black' : 'bg-surface-bright/90 text-transparent'
            }`}
          >
            <MIcon name="check" />
          </span>
        )}

        {selectable && (
          <button
            type="button"
            onClick={onOpen}
            aria-label={t('assets.enlargeName', { name: preview.title })}
            title={t('assets.enlarge')}
            className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-control bg-black/65 text-bone transition-colors hover:bg-black/85 hover:text-primary pointer-coarse:h-10 pointer-coarse:w-10"
          >
            <Maximize2 aria-hidden strokeWidth={1.9} className="size-4" />
          </button>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-[4/3] items-end gap-1.5 p-1.5">
          {badge && <div className="min-w-0">{badge}</div>}
          {preview.kind === 'audio' && preview.url && (
            <AudioToggle
              title={preview.title}
              audio={audio}
              className="pointer-events-auto ml-auto h-10 w-10 text-lg pointer-coarse:h-11 pointer-coarse:w-11"
            />
          )}
        </div>
      </div>
      {footer && <div className="relative px-2.5 pb-2">{footer}</div>}
    </div>
  );
}
