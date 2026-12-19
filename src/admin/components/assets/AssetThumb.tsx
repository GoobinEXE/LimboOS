import React from 'react';
import { useTranslation } from 'react-i18next';
import { Maximize2 } from 'lucide-react';
import type { AssetPreview } from './types';
import AssetVisual from './AssetVisual';

const SIZE = { sm: 'h-10 w-10', md: 'h-14 w-14' } as const;

/** Miniatura quadrada para linhas de lista. Com `onOpen` vira o botão que abre o arquivo ampliado. */
export default function AssetThumb({
  preview,
  size = 'sm',
  onOpen,
  className = '',
}: {
  preview: AssetPreview;
  size?: 'sm' | 'md';
  onOpen?: () => void;
  className?: string;
}) {
  const { t } = useTranslation('admin');
  const box = `relative block shrink-0 overflow-hidden rounded-control bg-surface-sunken ${SIZE[size]} ${className}`;
  if (!onOpen) {
    return (
      <span aria-hidden className={box}>
        <AssetVisual preview={preview} variant="thumb" />
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t('assets.enlargeName', { name: preview.title })}
      title={t('assets.enlarge')}
      className={`group/thumb ${box}`}
    >
      <AssetVisual preview={preview} variant="thumb" />
      <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-bone opacity-0 transition-opacity group-hover/thumb:opacity-100 group-focus-visible/thumb:opacity-100 pointer-coarse:hidden">
        <Maximize2 aria-hidden strokeWidth={1.9} className="size-4" />
      </span>
    </button>
  );
}
