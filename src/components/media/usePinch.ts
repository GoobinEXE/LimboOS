import { useEffect, useRef, type RefObject } from 'react';

/** Ponto do elemento em frações (0 a 1) da largura e da altura. */
export interface PinchPoint {
  x: number;
  y: number;
}

interface PinchHandlers {
  onStart?: () => void;
  /** `ratio` é a distância atual dos dedos sobre a do começo. */
  onMove?: (ratio: number, point: PinchPoint) => void;
  onEnd?: () => void;
}

const spread = (touches: TouchList) =>
  Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

/**
 * Pinça num elemento. O WebView do app nativo não tem zoom próprio, então cada
 * superfície decide o que a pinça faz. Quem está por dentro fica com o gesto.
 */
export function usePinch(ref: RefObject<HTMLElement | null>, handlers: PinchHandlers, enabled = true): void {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    let from = 0;

    const start = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      event.stopPropagation();
      from = spread(event.touches);
      latest.current.onStart?.();
    };
    const move = (event: TouchEvent) => {
      if (event.touches.length < 2 || !from) return;
      event.stopPropagation();
      // Segura a rolagem e o zoom do navegador; se a rolagem já começou, o evento não cancela.
      if (event.cancelable) event.preventDefault();
      const rect = element.getBoundingClientRect();
      const x = (event.touches[0].clientX + event.touches[1].clientX) / 2 - rect.left;
      const y = (event.touches[0].clientY + event.touches[1].clientY) / 2 - rect.top;
      latest.current.onMove?.(spread(event.touches) / from, { x: x / rect.width, y: y / rect.height });
    };
    const end = (event: TouchEvent) => {
      if (!from || event.touches.length > 1) return;
      from = 0;
      latest.current.onEnd?.();
    };

    element.addEventListener('touchstart', start, { passive: true });
    element.addEventListener('touchmove', move, { passive: false });
    element.addEventListener('touchend', end);
    element.addEventListener('touchcancel', end);
    return () => {
      element.removeEventListener('touchstart', start);
      element.removeEventListener('touchmove', move);
      element.removeEventListener('touchend', end);
      element.removeEventListener('touchcancel', end);
    };
  }, [ref, enabled]);
}

/** Abrir os dedos sobre a miniatura chama `onOpen` uma vez, com o ponto entre eles. */
export function usePinchOpen(ref: RefObject<HTMLElement | null>, onOpen: (point: PinchPoint) => void): void {
  const opened = useRef(false);
  usePinch(ref, {
    onStart: () => {
      opened.current = false;
    },
    onMove: (ratio, point) => {
      if (opened.current || ratio < 1.12) return;
      opened.current = true;
      onOpen(point);
    },
  });
}
