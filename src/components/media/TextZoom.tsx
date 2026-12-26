import React, { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { AArrowDown, AArrowUp } from 'lucide-react';
import { usePinch } from './usePinch';

const KEY = 'limboos.reader.textZoom';
const MIN = 1;
const MAX = 3;
const STEP = 0.25;

const clamp = (value: number) => Math.min(MAX, Math.max(MIN, value));

function stored(): number {
  try {
    return clamp(Number(localStorage.getItem(KEY)) || MIN);
  } catch {
    return MIN;
  }
}

export interface TextZoomState {
  scale: number;
  change: (scale: number) => void;
}

/**
 * Tamanho do texto do leitor, por pinça ou botões, lembrado no aparelho. O valor sai
 * em `--text-zoom` no quadro que rola; quem quer crescer multiplica a fonte por ele.
 */
export function useTextZoom(scrollRef: RefObject<HTMLElement | null>): TextZoomState {
  const [scale, setScale] = useState(stored);
  const live = useRef(scale);
  const from = useRef(scale);

  /** O texto na altura `anchor` do quadro continua no lugar depois de reorganizar as linhas. */
  const apply = (next: number, anchor: number) => {
    const frame = scrollRef.current;
    live.current = next;
    if (!frame) return;
    const at = (frame.scrollTop + anchor) / frame.scrollHeight;
    frame.style.setProperty('--text-zoom', String(next));
    if (frame.scrollTop > 0) frame.scrollTop = at * frame.scrollHeight - anchor;
  };
  const save = (next: number) => {
    setScale(next);
    try {
      localStorage.setItem(KEY, String(next));
    } catch {
      // Sem armazenamento o tamanho vale só nesta leitura.
    }
  };

  useLayoutEffect(() => apply(live.current, 0), []);
  usePinch(scrollRef, {
    onStart: () => {
      from.current = live.current;
    },
    onMove: (ratio, point) => apply(clamp(from.current * ratio), point.y * (scrollRef.current?.clientHeight ?? 0)),
    onEnd: () => save(Math.round(live.current * 20) / 20),
  });

  return {
    scale,
    change: (next) => {
      const value = clamp(next);
      apply(value, 0);
      save(value);
    },
  };
}

interface TextZoomButtonsProps {
  zoom: TextZoomState;
  className?: string;
  buttonClassName: string;
}

export function TextZoomButtons({ zoom, className, buttonClassName }: TextZoomButtonsProps) {
  const { t } = useTranslation('common');
  return (
    <div role="group" aria-label={t('textZoom.label')} className={className}>
      <button type="button" disabled={zoom.scale <= MIN} onClick={() => zoom.change(zoom.scale - STEP)} aria-label={t('textZoom.smaller')} className={buttonClassName}>
        <AArrowDown size={20} aria-hidden />
      </button>
      <button type="button" disabled={zoom.scale >= MAX} onClick={() => zoom.change(zoom.scale + STEP)} aria-label={t('textZoom.larger')} className={buttonClassName}>
        <AArrowUp size={20} aria-hidden />
      </button>
    </div>
  );
}
