import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageOff, Minus, Plus } from 'lucide-react';
import type { PinchPoint } from './usePinch';

interface ZoomableImageProps {
  src: string;
  alt: string;
  /** Classes do quadro. Com altura definida a imagem cabe nele; sem altura, o quadro acompanha a imagem. */
  className?: string;
  /** Abre já ampliada neste ponto da imagem (a pinça que veio da miniatura). */
  focus?: PinchPoint | null;
  /** Avisa quando a imagem passa do tamanho natural do quadro, e quando volta. */
  onZoomChange?: (zoomed: boolean) => void;
}

interface View {
  scale: number;
  x: number;
  y: number;
}

const REST: View = { scale: 1, x: 0, y: 0 };
const STEP = 1.6;
const TAP_SCALE = 2.5;
/** Teto mínimo; imagem grande pode passar disso até mostrar 2 px de tela por px do arquivo. */
const BASE_MAX = 5;
const DOUBLE_TAP_MS = 300;
const TAP_SLOP = 10;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/**
 * Imagem com zoom por roda, pinça, duplo toque, botões e teclas `+ - 0`, e
 * arrasto preso às bordas. Serve ao console e ao leitor do jogador (WebView do
 * Capacitor), então não depende de nada de `src/admin`.
 *
 * O enquadramento vive num ref e vai direto para o `style`: pinça e arrasto não
 * passam por render do React.
 */
export default function ZoomableImage({ src, alt, className = '', focus, onZoomChange }: ZoomableImageProps) {
  const { t } = useTranslation('common');
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const view = useRef<View>(REST);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const tap = useRef({ time: 0, x: 0, y: 0, moved: false });
  const percentRef = useRef<HTMLSpanElement>(null);
  const focusRef = useRef(focus);
  const [level, setLevel] = useState<'min' | 'mid' | 'max'>('min');
  const [failed, setFailed] = useState(false);
  const zoomed = level !== 'min';

  const onZoomChangeRef = useRef(onZoomChange);
  useLayoutEffect(() => {
    onZoomChangeRef.current = onZoomChange;
  });

  const maxScale = useCallback(() => {
    const img = imgRef.current;
    if (!img?.naturalWidth || !img.clientWidth) return BASE_MAX;
    return clamp((img.naturalWidth / img.clientWidth) * 2, BASE_MAX, 16);
  }, []);

  /** Aplica o enquadramento, com a imagem sempre cobrindo ou centrada no quadro. */
  const apply = useCallback(
    (next: View, animate: boolean) => {
      const stage = stageRef.current;
      const img = imgRef.current;
      if (!stage || !img) return;
      const max = maxScale();
      const scale = clamp(next.scale, 1, max);
      const limitX = Math.max(0, (img.clientWidth * scale - stage.clientWidth) / 2);
      const limitY = Math.max(0, (img.clientHeight * scale - stage.clientHeight) / 2);
      const x = clamp(next.x, -limitX, limitX);
      const y = clamp(next.y, -limitY, limitY);
      view.current = { scale, x, y };
      const smooth = animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      img.style.transition = smooth ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      img.style.transform = scale === 1 ? 'none' : `translate(${x}px, ${y}px) scale(${scale})`;
      if (percentRef.current) percentRef.current.textContent = `${Math.round(scale * 100)}%`;
      setLevel(scale <= 1.001 ? 'min' : scale >= max - 0.001 ? 'max' : 'mid');
    },
    [maxScale],
  );

  /** Muda a escala mantendo fixo o ponto da imagem sob (clientX, clientY). Sem ponto, usa o centro. */
  const zoomTo = useCallback(
    (scale: number, point: { x: number; y: number } | null, animate: boolean) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const px = point ? point.x - (rect.left + rect.width / 2) : 0;
      const py = point ? point.y - (rect.top + rect.height / 2) : 0;
      const cur = view.current;
      const next = clamp(scale, 1, maxScale());
      const ratio = next / cur.scale;
      apply({ scale: next, x: px - (px - cur.x) * ratio, y: py - (py - cur.y) * ratio }, animate);
    },
    [apply, maxScale],
  );

  useEffect(() => {
    onZoomChangeRef.current?.(zoomed);
  }, [zoomed]);

  // Outra imagem no mesmo quadro começa inteira
  useLayoutEffect(() => {
    setFailed(false);
    pointers.current.clear();
    apply(REST, false);
  }, [src, apply]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => apply(view.current, false));
    ro.observe(stage);
    return () => ro.disconnect();
  }, [apply]);

  // Roda e toque precisam de listener não passivo para segurar a rolagem da página
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      const cur = view.current.scale;
      // Já inteira e afastando: deixa a página rolar
      if (cur <= 1 && e.deltaY > 0 && !e.ctrlKey) return;
      e.preventDefault();
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      // A pinça do trackpad chega como roda com ctrlKey e passos bem menores
      zoomTo(cur * Math.exp(-px * (e.ctrlKey ? 0.01 : 0.002)), { x: e.clientX, y: e.clientY }, false);
    };
    const onTouch = (e: TouchEvent) => {
      if (e.cancelable && (e.touches.length > 1 || view.current.scale > 1)) e.preventDefault();
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('touchmove', onTouch, { passive: false });
    return () => {
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('touchmove', onTouch);
    };
  }, [zoomTo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (e.key === '+' || e.key === '=') zoomTo(view.current.scale * STEP, null, true);
      else if (e.key === '-' || e.key === '_') zoomTo(view.current.scale / STEP, null, true);
      else if (e.key === '0') apply(REST, true);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [apply, zoomTo]);

  const onLoad = () => {
    const point = focusRef.current;
    const rect = imgRef.current?.getBoundingClientRect();
    focusRef.current = null;
    if (point && rect) zoomTo(TAP_SCALE, { x: rect.left + rect.width * point.x, y: rect.top + rect.height * point.y }, true);
    else apply(view.current, false);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pointers.current.size === 1) {
      const near = Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) < TAP_SLOP * 3;
      const second = !tap.current.moved && near && e.timeStamp - tap.current.time < DOUBLE_TAP_MS;
      tap.current = { time: second ? -DOUBLE_TAP_MS : e.timeStamp, x: e.clientX, y: e.clientY, moved: false };
      if (second) {
        if (view.current.scale > 1) apply(REST, true);
        else zoomTo(TAP_SCALE, { x: e.clientX, y: e.clientY }, true);
      }
    } else {
      tap.current.moved = true;
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const point = { x: e.clientX, y: e.clientY };
    if (Math.hypot(point.x - tap.current.x, point.y - tap.current.y) > TAP_SLOP) tap.current.moved = true;

    if (pointers.current.size === 1) {
      pointers.current.set(e.pointerId, point);
      const cur = view.current;
      if (cur.scale > 1 && tap.current.moved) apply({ ...cur, x: cur.x + point.x - prev.x, y: cur.y + point.y - prev.y }, false);
      return;
    }
    if (pointers.current.size !== 2) return;
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (!other) return;
    pointers.current.set(e.pointerId, point);
    const before = Math.hypot(prev.x - other.x, prev.y - other.y);
    const after = Math.hypot(point.x - other.x, point.y - other.y);
    const mid = { x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 };
    // O meio dos dedos arrasta a imagem junto com a pinça
    view.current = {
      ...view.current,
      x: view.current.x + (point.x - prev.x) / 2,
      y: view.current.y + (point.y - prev.y) / 2,
    };
    zoomTo(view.current.scale * (before > 0 ? after / before : 1), mid, false);
  };

  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (e.type === 'pointercancel') tap.current.moved = true;
  };

  const button =
    'pointer-events-auto flex h-11 w-11 first:rounded-l-control last:rounded-r-control items-center justify-center bg-black/85 text-bone transition-colors hover:bg-black hover:text-primary disabled:text-ash-600 disabled:hover:bg-black/85';

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        className={`flex h-full w-full touch-none select-none items-center justify-center [-webkit-touch-callout:none] ${
          // O dedo é sempre da imagem: com rolagem liberada o Android cancela a pinça no meio
          zoomed ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
        }`}
      >
        {failed ? (
          <div role="img" aria-label={alt} className="flex min-h-40 flex-col items-center justify-center gap-3 p-6 text-center text-ash-400">
            <ImageOff aria-hidden strokeWidth={1.6} className="size-10 text-ash-500" />
            <p className="text-[13px]">{t('imageViewer.fail')}</p>
          </div>
        ) : (
          <img
            ref={imgRef}
            src={src}
            alt={alt}
            draggable={false}
            decoding="async"
            onLoad={onLoad}
            onError={() => setFailed(true)}
            className="block max-h-full max-w-full object-contain"
          />
        )}
      </div>
      {!failed && (
        <div className="pointer-events-none absolute bottom-3 right-3 flex gap-px">
          <button type="button" aria-label={t('imageViewer.zoomOut')} title={t('imageViewer.zoomOut')} disabled={!zoomed} onClick={() => zoomTo(view.current.scale / STEP, null, true)} className={button}>
            <Minus aria-hidden strokeWidth={1.9} className="size-5" />
          </button>
          <button type="button" aria-label={t('imageViewer.fit')} title={t('imageViewer.fit')} disabled={!zoomed} onClick={() => apply(REST, true)} className={`${button} w-16! text-[13px] tabular-nums`}>
            <span ref={percentRef}>100%</span>
          </button>
          <button type="button" aria-label={t('imageViewer.zoomIn')} title={t('imageViewer.zoomIn')} disabled={level === 'max'} onClick={() => zoomTo(view.current.scale * STEP, null, true)} className={button}>
            <Plus aria-hidden strokeWidth={1.9} className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
}
