import React, { useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import MIcon from '../MIcon';
import type { AssetPreview } from './types';
import { usePdfCover } from './pdfCover';
import { fileExtension } from './previews';
import { useInView } from './useInView';

export type AssetVisualVariant = 'thumb' | 'cover';

/** Só o começo do texto: a capa não precisa do documento inteiro no DOM. */
const EXCERPT = { thumb: 90, cover: 420 } as const;

/** Parte visual da prévia, sem nenhuma ação: a mesma peça serve a miniatura e a capa. */
export default function AssetVisual({
  preview,
  variant,
  playing = false,
}: {
  preview: AssetPreview;
  variant: AssetVisualVariant;
  playing?: boolean;
}) {
  const { kind, url, posterUrl } = preview;
  const fallback = <IconPlate preview={preview} variant={variant} />;

  if (kind === 'image') return url ? <Picture src={url} fallback={<IconPlate preview={preview} variant={variant} broken />} /> : fallback;
  if (kind === 'audio') return <Cassette preview={preview} variant={variant} playing={playing} />;
  if (kind === 'text') return preview.text ? <Sheet text={preview.text} variant={variant} /> : fallback;
  if (posterUrl) {
    return (
      <Picture src={posterUrl} fallback={fallback} contain={kind === 'meta'}>
        {(kind === 'youtube' || kind === 'video') && <PlayMark variant={variant} />}
      </Picture>
    );
  }
  if (kind === 'video' && url) {
    return (
      <VideoFrame src={url} fallback={fallback}>
        <PlayMark variant={variant} />
      </VideoFrame>
    );
  }
  if (kind === 'pdf' && url) return <PdfSheet src={url} fallback={fallback} variant={variant} />;
  return fallback;
}

function Picture({
  src,
  fallback,
  contain = false,
  children,
}: {
  src: string;
  fallback: React.ReactNode;
  contain?: boolean;
  children?: React.ReactNode;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) return <>{fallback}</>;
  return (
    <>
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(src)}
        className={`h-full w-full ${contain ? 'object-contain p-[8%]' : 'object-cover'}`}
      />
      {children}
    </>
  );
}

/** Primeiro quadro do vídeo. O elemento só existe perto da tela e pede só o cabeçalho do arquivo. */
function VideoFrame({ src, fallback, children }: { src: string; fallback: React.ReactNode; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => setStatus('loading'), [src, inView]);
  return (
    <div ref={ref} className="relative h-full w-full">
      {status !== 'ready' && <div className="absolute inset-0">{fallback}</div>}
      {inView && status !== 'error' && (
        <video
          // O fragmento faz o Safari pintar um quadro sem tocar o vídeo
          src={src.includes('#') ? src : `${src}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          tabIndex={-1}
          disablePictureInPicture
          onLoadedData={() => setStatus('ready')}
          onError={() => setStatus('error')}
          className={`absolute inset-0 h-full w-full object-cover ${status === 'ready' ? '' : 'opacity-0'}`}
        />
      )}
      {status === 'ready' && children}
    </div>
  );
}

/** Primeira página do PDF, pelo alto da folha. Só abre o arquivo perto da tela. */
function PdfSheet({ src, fallback, variant }: { src: string; fallback: React.ReactNode; variant: AssetVisualVariant }) {
  const ref = useRef<HTMLDivElement>(null);
  const page = usePdfCover(src, useInView(ref));
  return (
    <div ref={ref} className={`h-full w-full overflow-hidden ${page && variant === 'cover' ? 'bg-surface-sunken px-5 pt-4' : ''}`}>
      {page ? (
        <img src={page} alt="" draggable={false} className={`block w-full ${variant === 'cover' ? 'rounded-t-inset shadow-lg' : ''}`} />
      ) : (
        fallback
      )}
    </div>
  );
}

function PlayMark({ variant }: { variant: AssetVisualVariant }) {
  return (
    <span
      className={`pointer-events-none absolute inset-0 m-auto flex items-center justify-center rounded-full bg-black/60 text-bone ${
        variant === 'thumb' ? 'h-5 w-5 text-[10px]' : 'h-11 w-11 text-xl'
      }`}
    >
      <MIcon name="play_arrow" fill />
    </span>
  );
}

/** Folha com o começo do texto, legível na própria capa. */
function Sheet({ text, variant }: { text: string; variant: AssetVisualVariant }) {
  const excerpt = text.trim().slice(0, EXCERPT[variant]);
  if (variant === 'thumb') {
    return (
      <div className="h-full w-full overflow-hidden bg-secondary-fixed p-1 text-left">
        <p className="origin-top-left scale-[0.42] w-[238%] whitespace-pre-wrap wrap-anywhere text-[11px] leading-[1.25] text-on-secondary-fixed">{excerpt}</p>
      </div>
    );
  }
  return (
    <div className="h-full w-full overflow-hidden bg-surface-sunken px-5 pt-4">
      <div className="h-full overflow-hidden rounded-t-inset bg-secondary-fixed px-3.5 pt-3 shadow-lg mask-b-from-70%">
        <p className="whitespace-pre-wrap wrap-anywhere text-[12px] leading-[1.5] text-on-secondary-fixed">{excerpt}</p>
      </div>
    </div>
  );
}

/**
 * Fita da bancada: carcaça escura, etiqueta com o título e os dois carretéis.
 * As peças usam posição em porcentagem para a fita crescer da miniatura à tela cheia.
 */
export function Cassette({ preview, variant, playing }: { preview: AssetPreview; variant: AssetVisualVariant; playing: boolean }) {
  const [artFailed, setArtFailed] = useState(false);
  const art = preview.posterUrl && !artFailed ? preview.posterUrl : null;
  const thumb = variant === 'thumb';
  return (
    <div className="flex h-full w-full items-center justify-center bg-surface-sunken">
      <div
        className={`relative aspect-[31/20] bg-surface-container-highest ${
          thumb ? 'w-[88%] rounded-inset shadow-hairline' : 'w-[84%] rounded-control shadow-panel'
        }`}
      >
        <div className={`absolute inset-x-[5%] top-[7%] h-[48%] overflow-hidden rounded-inset bg-secondary-fixed ${thumb ? 'h-[40%]' : ''}`}>
          {art && (
            <img
              src={art}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              onError={() => setArtFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          {!thumb && (
            <p
              className={`absolute inset-x-0 top-0 line-clamp-2 px-2.5 pt-1.5 text-[12px] font-semibold leading-tight text-on-secondary-fixed ${
                art ? 'bg-secondary-fixed/90 pb-1.5' : ''
              }`}
            >
              {preview.title}
            </p>
          )}
          {!art && <span className="absolute inset-x-0 bottom-0 h-[26%] bg-accent-80" />}
        </div>
        <div className="absolute inset-x-[21%] bottom-[9%] h-[30%] rounded-full bg-surface-sunken shadow-pressed">
          <Reel className="left-[4%]" playing={playing} />
          <Reel className="right-[4%]" playing={playing} />
        </div>
      </div>
    </div>
  );
}

function Reel({ className, playing }: { className: string; playing: boolean }) {
  return (
    <span
      className={`absolute inset-y-[10%] aspect-square rounded-full bg-secondary-fixed-dim ${className} ${
        playing ? 'motion-safe:animate-spin [animation-duration:2.6s]' : ''
      }`}
    >
      <span className="absolute left-1/2 top-0 h-full w-[14%] -translate-x-1/2 bg-surface-sunken/70" />
      <span className="absolute left-0 top-1/2 h-[14%] w-full -translate-y-1/2 bg-surface-sunken/70" />
      <span className="absolute inset-[28%] rounded-full bg-surface-sunken" />
    </span>
  );
}

/** Sem imagem para mostrar: ícone do tipo e, nos documentos, a extensão. */
function IconPlate({
  preview,
  variant,
  broken = false,
}: {
  preview: AssetPreview;
  variant: AssetVisualVariant;
  broken?: boolean;
}) {
  const ext = preview.kind === 'pdf' || preview.kind === 'file' ? fileExtension(preview.url) || (preview.kind === 'pdf' ? 'pdf' : '') : '';
  const thumb = variant === 'thumb';
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-surface-sunken text-ash-500">
      {preview.glyph ? (
        <span className={`max-w-full truncate px-1 leading-none text-bone ${thumb ? 'text-lg' : 'text-5xl'}`}>{preview.glyph}</span>
      ) : broken ? (
        <ImageOff aria-hidden strokeWidth={1.9} className={thumb ? 'size-4.5' : 'size-9'} />
      ) : (
        <MIcon name={preview.icon} className={thumb ? 'text-lg' : 'text-4xl'} />
      )}
      {ext && (
        <span className={`font-mono uppercase text-ash-400 ${thumb ? 'text-[10px] leading-none' : 'text-[12px]'}`}>{ext}</span>
      )}
    </div>
  );
}
