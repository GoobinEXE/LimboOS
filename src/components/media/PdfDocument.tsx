import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence } from 'motion/react';
import { ExternalLink, Maximize2, RotateCw } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { isNative } from '../../lib/native/platform';
import { openPdf, releaseCanvas, renderPdfPage } from '../../lib/pdfjs';
import ImageZoomOverlay from '../player/ImageZoomOverlay';
import RetroSpinner from '../player/RetroSpinner';
import { usePinchOpen, type PinchPoint } from './usePinch';

/** Página na lista: nítida em tela densa sem estourar a memória com várias abertas. */
const LIST_MAX_PIXELS = 5_000_000;
/** Página ampliada: uma por vez, com folga para letra miúda. */
const ZOOM_MAX_PIXELS = 8_000_000;

interface PdfDocumentProps {
  url: string;
  title: string;
}

/** Container que rola em volta do elemento; a margem do IntersectionObserver só vale com ele como raiz. */
function scrollParent(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

/**
 * PDF aberto dentro da tela, uma página abaixo da outra. Só as páginas perto da área
 * visível ficam desenhadas. Tocar numa página ou abrir os dedos sobre ela amplia; se o documento não abre aqui
 * (sem conexão, com senha, WebView antigo), o link leva ao navegador do sistema.
 * As cores vêm do texto em volta.
 */
export default function PdfDocument({ url, title }: PdfDocumentProps) {
  const { t } = useTranslation('common');
  const [attempt, setAttempt] = useState(0);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(Math.SQRT2);
  const [percent, setPercent] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState<{ page: number; focus?: PinchPoint } | null>(null);
  const [width, setWidth] = useState(0);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setDoc(null);
    setPercent(null);
    setFailed(false);
    setZoom(null);
    void (async () => {
      try {
        const opened = await openPdf(url, {
          signal: controller.signal,
          onProgress: (fraction) => {
            if (!controller.signal.aborted) setPercent(Math.round(fraction * 100));
          },
        });
        // A primeira página dá a proporção das que ainda não foram desenhadas
        const { width: w, height: h } = (await opened.getPage(1)).getViewport({ scale: 1 });
        if (controller.signal.aborted) return;
        setRatio(h / w);
        setDoc(opened);
      } catch (error) {
        if (controller.signal.aborted) return;
        console.warn('[PDF] não abriu:', error);
        setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [url, attempt]);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    setWidth(frame.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    let timer = 0;
    // O canvas acompanha a largura por CSS; redesenhar espera o redimensionamento parar.
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setWidth(frame.clientWidth), 200);
    });
    observer.observe(frame);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  const action =
    'flex min-h-11 items-center gap-2 px-3 text-[11px] font-bold uppercase tracking-[0.1em] text-current transition-colors duration-150 hover:bg-current/15 active:bg-current/25 focus-visible:outline-1 focus-visible:outline-current cursor-pointer';

  return (
    <section aria-label={t('pdfViewer.label', { title })} className="py-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p role="status" className="text-[11px] uppercase tracking-[0.1em] opacity-75">
          {failed
            ? t('pdfViewer.fail')
            : doc
              ? t('pdfViewer.pages', { count: doc.numPages })
              : percent === null
                ? t('pdfViewer.loading')
                : t('pdfViewer.progress', { percent })}
        </p>
        <div className="flex items-center">
          {failed && (
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className={action}>
              <RotateCw size={14} aria-hidden />
              {t('pdfViewer.retry')}
            </button>
          )}
          {/* No app nativo `initExternalLinks` abre no navegador do sistema */}
          <a href={url} target="_blank" rel="noopener noreferrer" className={action}>
            <ExternalLink size={14} aria-hidden />
            {t(isNative() ? 'pdfViewer.openBrowser' : 'pdfViewer.openTab')}
          </a>
        </div>
      </div>

      <div ref={frameRef} className="mx-auto mt-1 max-w-[900px] space-y-3">
        {!doc && !failed && (
          <div className="flex items-center justify-center bg-current/10" style={{ aspectRatio: `1 / ${Math.SQRT2}` }}>
            <RetroSpinner />
          </div>
        )}
        {doc &&
          width > 0 &&
          Array.from({ length: doc.numPages }, (_, index) => (
            <PdfPage
              key={index}
              doc={doc}
              number={index + 1}
              width={width}
              defaultRatio={ratio}
              onZoom={(focus) => setZoom({ page: index + 1, focus })}
            />
          ))}
      </div>

      <AnimatePresence>
        {doc && zoom && (
          <PdfPageZoom
            doc={doc}
            title={title}
            number={zoom.page}
            focus={zoom.focus}
            onNumberChange={(page) => setZoom({ page })}
            onClose={() => setZoom(null)}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

interface PdfPageProps {
  doc: PDFDocumentProxy;
  number: number;
  /** Largura da coluna em pixels de CSS. */
  width: number;
  defaultRatio: number;
  onZoom: (focus?: PinchPoint) => void;
}

function PdfPage({ doc, number, width, defaultRatio, onZoom }: PdfPageProps) {
  const { t } = useTranslation('common');
  const hostRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [near, setNear] = useState(false);
  usePinchOpen(hostRef, onZoom);
  const [ratio, setRatio] = useState(defaultRatio);
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      root: scrollParent(host),
      rootMargin: '100% 0px',
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const dropCanvas = () => {
    if (!canvasRef.current) return;
    canvasRef.current.remove();
    releaseCanvas(canvasRef.current);
    canvasRef.current = null;
  };

  useEffect(() => {
    if (!near) {
      dropCanvas();
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    void (async () => {
      try {
        const page = await doc.getPage(number);
        if (signal.aborted) return;
        const natural = page.getViewport({ scale: 1 });
        setRatio(natural.height / natural.width);
        const canvas = await renderPdfPage(page, {
          width: width * Math.min(window.devicePixelRatio || 1, 3),
          maxPixels: LIST_MAX_PIXELS,
          signal,
        });
        dropCanvas();
        canvas.className = 'absolute inset-0 h-full w-full';
        hostRef.current?.append(canvas);
        canvasRef.current = canvas;
        // O canvas não tem texto: o leitor de tela recebe o da página
        const content = await page.getTextContent();
        if (signal.aborted) return;
        setText(content.items.map((item) => ('str' in item ? item.str : '')).join(' ').replace(/\s+/g, ' ').trim());
        page.cleanup();
      } catch (error) {
        if (signal.aborted) return;
        console.warn(`[PDF] página ${number}:`, error);
        setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [doc, number, near, width]);

  useEffect(() => dropCanvas, []);

  return (
    <figure className="relative">
      <button
        ref={hostRef}
        type="button"
        onClick={() => onZoom()}
        aria-label={t('pdfViewer.zoomPage', { page: number })}
        style={{ aspectRatio: `1 / ${ratio}` }}
        className="relative block w-full cursor-zoom-in overflow-hidden bg-current/10 focus-visible:outline-1 focus-visible:outline-current"
      >
        {failed && (
          <span className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs">
            {t('pdfViewer.pageFail')}
          </span>
        )}
        <span aria-hidden className="absolute bottom-2 right-2 z-1 flex items-center gap-1.5 rounded-control bg-black/75 px-2.5 py-1.5 text-xs text-bone">
          <Maximize2 size={14} />
          {t('pdfViewer.zoom')}
        </span>
      </button>
      {text && <p className="sr-only">{text}</p>}
      {doc.numPages > 1 && (
        <figcaption className="pt-1.5 text-center text-[11px] tracking-[0.1em] opacity-75">
          {t('pdfViewer.position', { page: number, total: doc.numPages })}
        </figcaption>
      )}
    </figure>
  );
}

interface PdfPageZoomProps {
  doc: PDFDocumentProxy;
  title: string;
  number: number;
  focus?: PinchPoint;
  onNumberChange: (page: number) => void;
  onClose: () => void;
}

/** Página em tela cheia, redesenhada em resolução maior para a letra continuar nítida no zoom. */
function PdfPageZoom({ doc, title, number, focus, onNumberChange, onClose }: PdfPageZoomProps) {
  const { t } = useTranslation('common');
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let objectUrl = '';
    setSrc(null);
    setFailed(false);
    void (async () => {
      try {
        const page = await doc.getPage(number);
        signal.throwIfAborted();
        const canvas = await renderPdfPage(page, { width: Infinity, maxPixels: ZOOM_MAX_PIXELS, signal });
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
        releaseCanvas(canvas);
        if (signal.aborted) return;
        if (!blob) throw new Error('canvas sem imagem');
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      } catch (error) {
        if (signal.aborted) return;
        console.warn(`[PDF] ampliar página ${number}:`, error);
        setFailed(true);
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [doc, number]);

  return (
    <ImageZoomOverlay
      src={src}
      title={title}
      focus={focus}
      status={failed ? t('pdfViewer.pageFail') : t('pdfViewer.loading')}
      pager={
        doc.numPages > 1
          ? {
              label: t('pdfViewer.position', { page: number, total: doc.numPages }),
              onPrev: number > 1 ? () => onNumberChange(number - 1) : undefined,
              onNext: number < doc.numPages ? () => onNumberChange(number + 1) : undefined,
            }
          : undefined
      }
      onClose={onClose}
    />
  );
}
