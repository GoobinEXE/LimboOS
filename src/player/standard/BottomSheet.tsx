import React, { useCallback, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { animate, motion, useDragControls, useMotionValue, useReducedMotion, useTransform, type AnimationPlaybackControls } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, X } from 'lucide-react';
import { isTopOverlay, useOverlay } from '../../lib/overlayStack';
import { haptic } from '../../lib/native/haptics';
import { useIsDesktopViewport } from '../hooks/useDesktopPlayerShortcuts';
import { SPRING_SHEET, SPRING_SHEET_FLICK } from '../../lib/motion';

interface BottomSheetProps {
  id: string;
  /** `side` é gaveta lateral: direita no celular, esquerda em tela larga, sempre do lado do botão que a abre. */
  from?: 'bottom' | 'side';
  title: string;
  onClose: () => void;
  /** Volta um nível dentro da folha; voltar do aparelho e Esc usam o mesmo caminho. */
  onBack?: () => void;
  children: React.ReactNode;
}

/** Folha que sobe do rodapé (painel à direita em tela larga) ou gaveta lateral. Só a barra do título arrasta. */
export default function BottomSheet({ id, from = 'bottom', title, onClose, onBack, children }: BottomSheetProps) {
  const { t } = useTranslation('standard');
  const titleId = useId();
  const reduce = useReducedMotion();
  const controls = useDragControls();
  const sheetRef = useRef<HTMLDivElement>(null);
  const wide = useIsDesktopViewport(720);
  const axis = from === 'side' ? 'x' : 'y';
  /** Sentido em que a folha sai da tela no eixo dela. */
  const out = from === 'side' && wide ? -1 : 1;
  const sizeRef = useRef(1);
  const offset = useMotionValue(typeof window === 'undefined' ? 1000 : out * window.innerHeight);
  const dim = useTransform(offset, (value) => 0.72 * Math.max(0, 1 - Math.abs(value) / sizeRef.current));
  const running = useRef<AnimationPlaybackControls | null>(null);
  const closing = useRef(false);

  const settle = useCallback(
    (target: number, flick = false, done?: () => void) => {
      running.current?.stop();
      running.current = animate(offset, target, {
        ...(reduce ? { duration: 0 } : flick ? SPRING_SHEET_FLICK : SPRING_SHEET),
        onComplete: done,
      });
    },
    [reduce, offset],
  );
  const measure = () =>
    ((axis === 'x' ? sheetRef.current?.offsetWidth : sheetRef.current?.offsetHeight) ?? window.innerHeight) + 24;

  const requestClose = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    settle(out * measure(), false, onClose);
    // `measure` só lê a folha e o eixo, fixo enquanto ela está aberta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, settle, out]);

  const requestBack = onBack ?? requestClose;
  useOverlay(true, requestBack, { id });

  useLayoutEffect(() => {
    sizeRef.current = measure();
    offset.set(out * sizeRef.current);
    settle(0);
    return () => running.current?.stop();
    // Só na montagem: mudança de conteúdo não refaz a entrada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    sheetRef.current?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, []);

  const backRef = useRef(requestBack);
  backRef.current = requestBack;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlay(id)) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        backRef.current();
        return;
      }
      if (e.key !== 'Tab' || !sheetRef.current) return;
      const focusable = [...sheetRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea, a[href]')];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === sheetRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [id]);

  return (
    <>
      <motion.div className="scrim" style={{ opacity: dim }} onClick={requestClose} aria-hidden />
      <motion.div
        ref={sheetRef}
        className={from === 'side' ? 'sheet drawer' : 'sheet'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-edge-swipe="off"
        style={{ [axis]: offset }}
        drag={axis}
        dragControls={controls}
        dragListener={false}
        dragConstraints={axis === 'y' ? { top: 0 } : out > 0 ? { left: 0 } : { right: 0 }}
        dragElastic={axis === 'y' ? { top: 0.06 } : out > 0 ? { left: 0.06 } : { right: 0.06 }}
        dragMomentum={false}
        onDragStart={() => {
          running.current?.stop();
          closing.current = false;
        }}
        onDragEnd={(_, { velocity }) => {
          const speed = out * velocity[axis];
          const projected = out * offset.get() + speed * 0.499;
          haptic('light');
          if (speed >= 0 && projected > sizeRef.current * 0.4) {
            closing.current = true;
            settle(out * measure(), speed > 500, onClose);
          } else settle(0, Math.abs(speed) > 500);
        }}
      >
        <div className="grab" onPointerDown={(e) => !(e.target as HTMLElement).closest('button') && controls.start(e)}>
          {onBack ? (
            <button type="button" className="act" onClick={onBack} aria-label={t('back')}><ChevronLeft size={22} aria-hidden /></button>
          ) : null}
          <h2 id={titleId} className="min-w-0 flex-1 truncate">{title}</h2>
          <button type="button" className="act" onClick={requestClose} aria-label={t('close')}><X size={22} aria-hidden /></button>
        </div>
        {children}
      </motion.div>
    </>
  );
}
