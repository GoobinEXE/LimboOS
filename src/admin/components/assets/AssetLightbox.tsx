import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import PdfDocument from '../../../components/media/PdfDocument';
import ZoomableImage from '../../../components/media/ZoomableImage';
import { isNative } from '../../../lib/native/platform';
import { youtubeWatchUrl } from '../../../lib/youtube';
import { accessLevelLabel } from '../../lib/intelDisplay';
import { overlayFade } from '../../lib/motion';
import MIcon from '../MIcon';
import OverlayPortal from '../OverlayPortal';
import type { AssetPreview } from './types';
import { Cassette } from './AssetVisual';
import { stopAssetAudio } from './assetAudio';

interface LightboxOptions {
  /** Ação da tela que abriu (ex.: marcar para envio), no cabeçalho ao lado de fechar. */
  action?: (preview: AssetPreview) => React.ReactNode;
}

/**
 * Visualização em tela cheia de qualquer arquivo. `openAsset` recebe a lista já filtrada
 * da tela: as setas andam por ela. Renderize `lightbox` em qualquer ponto do componente.
 */
export function useAssetLightbox(options?: LightboxOptions): {
  openAsset: (list: AssetPreview[], id: string) => void;
  lightbox: React.ReactNode;
} {
  const [view, setView] = useState<{ list: AssetPreview[]; index: number } | null>(null);
  const openAsset = useCallback((list: AssetPreview[], id: string) => {
    if (list.length === 0) return;
    stopAssetAudio();
    setView({ list, index: Math.max(0, list.findIndex((p) => p.id === id)) });
  }, []);
  const close = useCallback(() => setView(null), []);
  const go = useCallback(
    (delta: number) =>
      setView((v) => {
        if (!v) return v;
        const index = v.index + delta;
        return index < 0 || index >= v.list.length ? v : { ...v, index };
      }),
    [],
  );
  const preview = view?.list[view.index];
  return {
    openAsset,
    lightbox:
      view && preview ? (
        <AssetLightbox
          preview={preview}
          index={view.index}
          total={view.list.length}
          onGo={go}
          onClose={close}
          action={options?.action?.(preview)}
        />
      ) : null,
  };
}

const FOCUSABLE = 'button:not(:disabled), a[href], audio, video, iframe, [tabindex="0"]';
const SWIPE_PX = 56;

function AssetLightbox({
  preview,
  index,
  total,
  onGo,
  onClose,
  action,
}: {
  preview: AssetPreview;
  index: number;
  total: number;
  onGo: (delta: number) => void;
  onClose: () => void;
  action?: React.ReactNode;
}) {
  const { t } = useTranslation('admin');
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const zoomed = useRef(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const hasPrev = index > 0;
  const hasNext = index < total - 1;

  // Depois do OverlayPortal: ele anota quem abriu para devolver o foco ao fechar
  useEffect(() => {
    const frame = requestAnimationFrame(() => dialogRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, []);

  // A seta que leva ao fim da lista some sob o foco: ele volta para o diálogo
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body) dialogRef.current?.focus({ preventScroll: true });
  }, [index]);

  /** A página de PDF ampliada abre em outro portal, e os eventos dela sobem até aqui pela árvore do React. */
  const isOwnEvent = (e: React.SyntheticEvent) => Boolean(dialogRef.current?.contains(e.target as Node));

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isOwnEvent(e)) return;
    if (e.key === 'Tab') {
      const items = [...(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const active = document.activeElement;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (active === first || active === dialogRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    // Com o foco no player, as setas são do próprio player
    if (e.target instanceof HTMLMediaElement) return;
    if (e.key === 'ArrowLeft') onGo(-1);
    else if (e.key === 'ArrowRight') onGo(1);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    const free = isOwnEvent(e) && e.touches.length === 1 && !zoomed.current && !(e.target instanceof HTMLMediaElement);
    swipe.current = free ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = swipe.current;
    swipe.current = null;
    const end = e.changedTouches[0];
    if (!start || !end || zoomed.current) return;
    const dx = end.clientX - start.x;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(end.clientY - start.y) * 2) onGo(dx < 0 ? 1 : -1);
  };

  const external = preview.youtubeId ? youtubeWatchUrl(preview.youtubeId) : preview.url;
  // Conquista usa a descrição como detalhe da linha; aqui ela já aparece no rodapé
  const detail = preview.detail === preview.description ? null : preview.detail;
  const meta = [preview.typeLabel, preview.level ? accessLevelLabel(preview.level) : null, detail].filter(Boolean).join(' · ');

  return (
    <OverlayPortal open onClose={onClose}>
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        variants={overlayFade}
        initial="hidden"
        animate="visible"
        onKeyDown={onKeyDown}
        // O portal borbulha pela árvore do React: sem isto, o clique fecharia a gaveta de baixo
        onClick={(e) => e.stopPropagation()}
        className="safe-area-pad fixed inset-0 z-[400] flex flex-col bg-surface-sunken font-sans text-bone outline-none"
      >
        <header className="flex shrink-0 items-center gap-2 bg-surface-raised py-2 pl-4 pr-2 shadow-hairline">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="truncate text-[14px] font-semibold leading-snug">
              {preview.title}
            </h2>
            <p className="truncate text-[12px] leading-snug text-ash-400">{meta}</p>
          </div>
          {total > 1 && (
            <span aria-live="polite" className="hidden shrink-0 px-2 font-mono text-[12px] tabular-nums text-ash-400 sm:inline">
              {t('assets.position', { index: index + 1, total })}
            </span>
          )}
          {action}
          {external && (
            // No app nativo, `externalLinks` leva o _blank para o navegador do sistema
            <a
              href={external}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('assets.openTab')}
              title={t('assets.openTab')}
              className="lmb-btn lmb-btn-ghost lmb-btn-icon shrink-0"
            >
              <ExternalLink aria-hidden strokeWidth={1.9} className="size-4" />
            </a>
          )}
          <button type="button" onClick={onClose} aria-label={t('assets.close')} title={t('assets.close')} className="lmb-btn lmb-btn-icon shrink-0 text-base">
            <MIcon name="close" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {total > 1 && <Arrow side="left" disabled={!hasPrev} label={t('assets.prev')} onClick={() => onGo(-1)} className="hidden w-14 sm:flex" />}
          <div className="relative min-w-0 flex-1">
            <Stage
              key={`${index}-${preview.id}`}
              preview={preview}
              onZoomChange={(z) => {
                zoomed.current = z;
              }}
            />
          </div>
          {total > 1 && <Arrow side="right" disabled={!hasNext} label={t('assets.next')} onClick={() => onGo(1)} className="hidden w-14 sm:flex" />}
        </div>

        {(preview.description || total > 1) && (
          <footer className={`flex shrink-0 items-center gap-2 bg-surface-raised px-2 py-1.5 sm:px-4 sm:py-2.5 ${preview.description ? '' : 'sm:hidden'}`}>
            {total > 1 && <Arrow side="left" disabled={!hasPrev} label={t('assets.prev')} onClick={() => onGo(-1)} className="flex h-11 w-11 sm:hidden" />}
            <div className="custom-scrollbar max-h-20 min-w-0 flex-1 overflow-y-auto">
              {preview.description ? (
                <p className="mx-auto max-w-[72ch] whitespace-pre-wrap text-[13px] leading-relaxed text-ash-300 wrap-anywhere">{preview.description}</p>
              ) : (
                <p className="text-center font-mono text-[12px] tabular-nums text-ash-400">{t('assets.position', { index: index + 1, total })}</p>
              )}
            </div>
            {total > 1 && <Arrow side="right" disabled={!hasNext} label={t('assets.next')} onClick={() => onGo(1)} className="flex h-11 w-11 sm:hidden" />}
          </footer>
        )}
      </motion.div>
    </OverlayPortal>
  );
}

function Arrow({
  side,
  label,
  disabled,
  onClick,
  className,
}: {
  side: 'left' | 'right';
  label: string;
  disabled: boolean;
  onClick: () => void;
  className: string;
}) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`shrink-0 items-center justify-center text-ash-400 transition-colors hover:bg-white/5 hover:text-bone disabled:pointer-events-none disabled:opacity-25 ${className}`}
    >
      <Icon aria-hidden strokeWidth={1.9} className="size-6" />
    </button>
  );
}

/** PDF dentro da página só onde o navegador desenha todas as folhas: o celular mostra só a primeira, ou nada. */
function canEmbedPdf(url: string): boolean {
  if (isNative() || window.matchMedia('(pointer: coarse)').matches) return false;
  if ('pdfViewerEnabled' in navigator && !navigator.pdfViewerEnabled) return false;
  try {
    // Mesmos domínios do `frame-src` da CSP
    const { hostname, origin } = new URL(url, window.location.href);
    return origin === window.location.origin || hostname === 'firebasestorage.googleapis.com' || hostname.endsWith('.firebasestorage.app');
  } catch {
    return false;
  }
}

function Stage({ preview, onZoomChange }: { preview: AssetPreview; onZoomChange: (zoomed: boolean) => void }) {
  const { t } = useTranslation('admin');
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const { kind, url, posterUrl, title } = preview;

  // Desmontar não basta em todo WebView: alguns seguem tocando o elemento solto
  useEffect(() => () => mediaRef.current?.pause(), []);
  useEffect(() => () => onZoomChange(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return <Plate preview={preview} message={t('assets.loadFail')} />;

  const picture = kind === 'image' ? url : kind === 'meta' ? posterUrl : undefined;
  if (picture) {
    return (
      <div className="absolute inset-0">
        <ZoomableImage src={picture} alt={title} onZoomChange={onZoomChange} className="h-full w-full" />
      </div>
    );
  }

  if (kind === 'video' && url) {
    return (
      <div className="absolute inset-0 flex items-center justify-center p-2 sm:p-4">
        <video
          ref={(el) => {
            if (el) mediaRef.current = el;
          }}
          src={url}
          poster={posterUrl}
          controls
          playsInline
          preload="metadata"
          aria-label={title}
          onError={() => setFailed(true)}
          className="max-h-full max-w-full bg-black"
        />
      </div>
    );
  }

  if (kind === 'youtube' && preview.youtubeId) {
    return (
      <div className="absolute inset-0 flex items-center justify-center p-2 sm:p-4">
        <iframe
          title={title}
          src={`https://www.youtube.com/embed/${preview.youtubeId}?rel=0&modestbranding=1&playsinline=1`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="aspect-video max-h-full w-full max-w-[calc((100dvh-9rem)*16/9)] bg-black"
        />
      </div>
    );
  }

  if (kind === 'audio' && url) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 p-6">
        <div className="aspect-[4/3] w-full max-w-sm shrink">
          <Cassette preview={preview} variant="cover" playing={playing} />
        </div>
        <audio
          ref={(el) => {
            if (el) mediaRef.current = el;
          }}
          src={url}
          controls
          preload="metadata"
          aria-label={title}
          onPlaying={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setFailed(true)}
          className="w-full max-w-md"
        />
      </div>
    );
  }

  if (kind === 'text' && preview.text) {
    return (
      <div tabIndex={0} role="document" aria-label={title} className="custom-scrollbar absolute inset-0 overflow-y-auto px-5 py-8 sm:px-8">
        <p className="mx-auto max-w-[68ch] select-text whitespace-pre-wrap text-[16px] leading-[1.7] text-bone wrap-anywhere">{preview.text}</p>
      </div>
    );
  }

  if (kind === 'pdf' && url) {
    if (canEmbedPdf(url)) return <iframe title={title} src={url} className="absolute inset-0 h-full w-full bg-surface-container" />;
    return (
      <div className="custom-scrollbar absolute inset-0 overflow-y-auto px-4 py-2">
        <PdfDocument url={url} title={title} />
      </div>
    );
  }

  return <Plate preview={preview} message={kind === 'meta' ? undefined : t(url ? 'assets.noInline' : kind === 'text' ? 'assets.noText' : 'assets.noFile')} />;
}

/** Sem conteúdo para mostrar dentro da tela: o ícone do tipo, o motivo e a saída para o navegador. */
function Plate({ preview, message }: { preview: AssetPreview; message?: string }) {
  const { t } = useTranslation('admin');
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 p-6 text-center">
      {preview.glyph ? (
        <span className="max-w-full truncate text-7xl leading-none">{preview.glyph}</span>
      ) : (
        <MIcon name={preview.icon} className="text-6xl text-ash-500" />
      )}
      {message && <p className="max-w-[44ch] text-[14px] leading-relaxed text-ash-300">{message}</p>}
      {message && preview.url && (
        <a href={preview.url} target="_blank" rel="noopener noreferrer" className="lmb-btn lmb-btn-primary">
          <ExternalLink aria-hidden strokeWidth={1.9} className="size-4" />
          {t('assets.openTab')}
        </a>
      )}
    </div>
  );
}
