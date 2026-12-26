import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { EXIT_FAST, FADE_FAST } from '../../lib/motion';
import { useOverlay } from '../../lib/overlayStack';
import { useOptionalPlayerDevice } from '../../player/context/PlayerDeviceContext';
import type { PinchPoint } from '../media/usePinch';
import ZoomableImage from '../media/ZoomableImage';
import RetroSpinner from './RetroSpinner';

/** Documento com várias páginas: cada lado sem função fica desligado. */
export interface ZoomPager {
  label: string;
  onPrev?: () => void;
  onNext?: () => void;
}

interface ImageZoomOverlayProps {
  /** `null` enquanto a imagem ainda está sendo gerada (página de PDF). */
  src: string | null;
  title: string;
  /** O que dizer enquanto não há imagem. */
  status?: string;
  pager?: ZoomPager;
  /** Ponto da miniatura onde a pinça começou: a imagem abre ampliada ali. */
  focus?: PinchPoint | null;
  onClose: () => void;
}

const stop = (event: React.SyntheticEvent) => event.stopPropagation();

/**
 * Imagem em tela cheia com zoom, por cima do leitor ou da galeria. Entra na pilha de
 * overlays, então o voltar do Android e o gesto de borda fecham a imagem antes do leitor.
 */
export default function ImageZoomOverlay({ src, title, status, pager, focus, onClose }: ImageZoomOverlayProps) {
  const { t } = useTranslation('player');
  const plain = useOptionalPlayerDevice() === 'standard';
  const [zoomed, setZoomed] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const pagerRef = useRef(pager);
  pagerRef.current = pager;
  useOverlay(true, onClose, { id: 'image-zoom' });

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    // Na captura: o Esc dos atalhos do player fecharia o leitor junto.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (!pagerRef.current || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      event.stopPropagation();
      event.preventDefault();
      (event.key === 'ArrowLeft' ? pagerRef.current.onPrev : pagerRef.current.onNext)?.();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: FADE_FAST }}
      exit={{ opacity: 0, transition: EXIT_FAST }}
      // Eventos do React sobem pelo portal: sem isto o arrasto trocaria de tela e o clique fecharia a galeria.
      onClick={stop}
      onMouseDown={stop}
      // Ampliada, a borda esquerda é do arrasto da imagem; inteira, é do gesto de voltar.
      data-edge-swipe={zoomed ? 'off' : undefined}
      className="fixed inset-0 z-[10005] flex flex-col bg-black text-bone select-none pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)]"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 pl-4">
        <p className={`min-w-0 truncate ${plain ? 'text-base font-semibold' : 'font-mono text-xs font-bold uppercase tracking-wider'}`}>{title}</p>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={t('evidence.zoomClose')}
          className="flex size-12 shrink-0 items-center justify-center text-ash-300 transition-colors hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-4 focus-visible:outline-accent"
        >
          <X size={20} aria-hidden />
        </button>
      </div>
      {src ? (
        <ZoomableImage src={src} alt={title} focus={focus} className="min-h-0 flex-1" onZoomChange={setZoomed} />
      ) : (
        <div role="status" className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-6 text-center font-mono text-xs">
          <RetroSpinner />
          {status}
        </div>
      )}
      {pager && (
        <div className="flex shrink-0 items-center justify-center gap-2">
          <PagerButton label={t('evidence.zoomPrev')} onClick={pager.onPrev} Icon={ChevronLeft} />
          <p aria-live="polite" className="min-w-16 text-center font-mono text-xs tabular-nums">{pager.label}</p>
          <PagerButton label={t('evidence.zoomNext')} onClick={pager.onNext} Icon={ChevronRight} />
        </div>
      )}
    </motion.div>,
    document.body,
  );
}

function PagerButton({ label, onClick, Icon }: { label: string; onClick?: () => void; Icon: typeof X }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={label}
      className="flex size-12 items-center justify-center text-ash-300 transition-colors hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-4 focus-visible:outline-accent disabled:opacity-30"
    >
      <Icon size={22} aria-hidden />
    </button>
  );
}
