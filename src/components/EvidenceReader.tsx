import React, { useEffect, useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Maximize2, Send, X } from 'lucide-react';
import { EASE_ENTER, EASE_EXIT } from '../lib/motion';
import { IntelBase, VisualIntel, TextIntel, AudioIntel, MetaIntel, VideoIntel } from '../services/IntelEngine';
import { analyticsTracker } from '../services/AnalyticsTracker';
import { useOverlay } from '../lib/overlayStack';
import IntelTypeIcon from './player/IntelTypeIcon';
import ImageZoomOverlay from './player/ImageZoomOverlay';
import PdfDocument from './media/PdfDocument';
import { TextZoomButtons, useTextZoom } from './media/TextZoom';
import { usePinchOpen, type PinchPoint } from './media/usePinch';
import { useOptionalPlayerDevice } from '../player/context/PlayerDeviceContext';
import { Field, LevelMark, TYPE_ICON, formatClock } from '../player/standard/ui';
import '../player/standard/standard.css';

interface EvidenceReaderProps {
  evidence: IntelBase;
  onClose: () => void;
  /** Abre a denúncia do item; a prévia do console não passa. */
  onReport?: () => void;
  /** Abre a entrega de uma cópia a outro agente; ausente quando a mesa ou o item não permitem. */
  onTransfer?: () => void;
  /** Pedidos deste documento que esperam o mestre. */
  transfersPending?: number;
}

/**
 * Detects if text contains Zalgo/combining characters typical of corrupted data.
 */
function isCorruptedText(text: string): boolean {
  // Match combining diacritical marks (Zalgo chars)
  const zalgoPattern = /[\u0300-\u036f\u0489]/;
  return zalgoPattern.test(text);
}

/**
 * CorruptedTextRenderer — Renders corrupted/encrypted text with dramatic
 * glitch effects: chromatic aberration, flickering, scan distortion.
 */
function CorruptedTextRenderer({ text }: { text: string }) {
  const { t } = useTranslation('player');
  const containerRef = useRef<HTMLDivElement>(null);
  const [glitchOffset, setGlitchOffset] = useState(0);
  const [flickerOpacity, setFlickerOpacity] = useState(1);

  const reduceMotion = useReducedMotion();

  // Random glitch flicker effect
  useEffect(() => {
    if (reduceMotion) {
      setGlitchOffset(0);
      setFlickerOpacity(1);
      return;
    }
    const interval = setInterval(() => {
      // Random chromatic aberration offset
      setGlitchOffset(Math.random() > 0.7 ? (Math.random() * 4 - 2) : 0);
      // Random flicker
      setFlickerOpacity(Math.random() > 0.85 ? 0.3 + Math.random() * 0.4 : 1);
    }, 100);
    return () => clearInterval(interval);
  }, [reduceMotion]);

  // Split text into lines for per-line glitch offsets
  const lines = text.split('\n');

  return (
    <div
      ref={containerRef}
      className="relative py-4 overflow-hidden"
      style={{ opacity: flickerOpacity, transition: 'opacity 0.05s' }}
    >
      {/* Glitch CSS */}
      <style>{`
        @keyframes corrupted-scan {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(calc(100% + 200px)); }
        }
        @keyframes corrupted-noise {
          0%, 100% { clip-path: inset(0 0 95% 0); }
          10% { clip-path: inset(40% 0 20% 0); }
          20% { clip-path: inset(10% 0 60% 0); }
          30% { clip-path: inset(80% 0 0% 0); }
          40% { clip-path: inset(5% 0 70% 0); }
          50% { clip-path: inset(50% 0 30% 0); }
          60% { clip-path: inset(20% 0 40% 0); }
          70% { clip-path: inset(70% 0 10% 0); }
          80% { clip-path: inset(30% 0 55% 0); }
          90% { clip-path: inset(60% 0 15% 0); }
        }
        @keyframes corrupted-jitter {
          0%, 100% { transform: translateX(0); }
          10% { transform: translateX(-2px); }
          20% { transform: translateX(1px); }
          30% { transform: translateX(-1px); }
          40% { transform: translateX(3px); }
          50% { transform: translateX(0); }
          60% { transform: translateX(-3px); }
          70% { transform: translateX(2px); }
          80% { transform: translateX(-1px); }
          90% { transform: translateX(1px); }
        }
        .corrupted-line {
          position: relative;
          animation: corrupted-jitter 3s step-end infinite;
          animation-delay: var(--jitter-delay);
        }
        .corrupted-glow {
          text-shadow:
            0 0 5px rgba(255, 0, 0, 0.4),
            0 0 10px rgba(255, 0, 0, 0.2),
            2px 0 2px rgba(0, 255, 255, 0.3),
            -2px 0 2px rgba(255, 0, 0, 0.3);
        }
        .corrupted-chromatic::before,
        .corrupted-chromatic::after {
          content: attr(data-text);
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
        }
        .corrupted-chromatic::before {
          color: rgba(255, 0, 0, 0.5);
          animation: corrupted-noise 2s step-end infinite;
          left: 2px;
          z-index: -1;
        }
        .corrupted-chromatic::after {
          color: rgba(0, 255, 255, 0.5);
          animation: corrupted-noise 3s step-end infinite reverse;
          left: -2px;
          z-index: -1;
        }
        @media (prefers-reduced-motion: reduce) {
          .corrupted-line, .corrupted-warning { animation: none; }
          .corrupted-scanbar { display: none; }
          .corrupted-chromatic::before, .corrupted-chromatic::after { content: none; }
        }
      `}</style>

      {/* Corrupted scan bar */}
      <div
        className="corrupted-scanbar absolute left-0 right-0 h-8 pointer-events-none z-10"
        style={{
          background: 'linear-gradient(transparent, rgba(255, 0, 0, 0.08), rgba(0, 255, 255, 0.04), transparent)',
          animation: 'corrupted-scan 4s linear infinite',
        }}
      />

      {/* Noise overlay on the text */}
      <div
        className="absolute inset-0 pointer-events-none z-20 mix-blend-overlay opacity-20"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
        }}
      />

      {/* Main corrupted text */}
      <div
        className="font-mono text-[length:calc(12px*var(--text-zoom,1))] leading-loose tracking-wider whitespace-pre-wrap break-all relative z-5"
        style={{ transform: `translateX(${glitchOffset}px)` }}
      >
        {lines.map((line, i) => (
          <div
            key={i}
            className="corrupted-line corrupted-glow"
            style={{
              '--jitter-delay': `${i * 0.15}s`,
              color: i % 3 === 0 ? '#ff3333' : i % 3 === 1 ? '#ff6633' : '#cc0000',
              opacity: 0.7 + Math.random() * 0.3,
            } as React.CSSProperties}
          >
            <span className="corrupted-chromatic" data-text={line}>
              {line}
            </span>
          </div>
        ))}
      </div>

      {/* Bottom warning bar */}
      <div className="corrupted-warning mt-4 flex items-center gap-2 text-red-500/60 text-[10px] font-mono uppercase tracking-[0.12em] animate-led">
        <span>⚠</span>
        <span>{t('evidence.crcError')}</span>
        <span>⚠</span>
      </div>
    </div>
  );
}

/**
 * EvidenceReader — Visualizador unificado para todos os tipos de IntelItem.
 * 
 * Suporta:
 * - TEXT   → Renderiza textContent em estilo terminal verde e, quando há arquivo, as páginas do PDF
 * - VISUAL → Exibe imagem com descrição em estilo ciano
 * - AUDIO  → Exibe player de áudio embutido (caso acessado fora do deck)
 * - VIDEO  → Overlay de vídeo (upload / YouTube) para deck desktop e evidências
 * - META   → Exibe ícone e descrição de conquista/flag
 */
export default function EvidenceReader({ evidence, onClose, onReport, onTransfer, transfersPending = 0 }: EvidenceReaderProps) {
  const { t } = useTranslation('player');
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomFocus, setZoomFocus] = useState<PinchPoint | null>(null);
  const openZoom = (focus?: PinchPoint) => {
    setZoomFocus(focus ?? null);
    setZoomOpen(true);
  };
  const device = useOptionalPlayerDevice();
  useOverlay(true, onClose, { id: 'evidence-reader', allowZoom: true });
  const isVisual = evidence instanceof VisualIntel;
  const isText = evidence instanceof TextIntel;
  const isAudio = evidence instanceof AudioIntel;
  const isVideo = evidence instanceof VideoIntel;
  const isMeta = evidence instanceof MetaIntel;

  useEffect(() => {
    if (!isAudio) {
      analyticsTracker.markFlag('archiveOpened');
    }
  }, [isAudio, evidence.id]);

  // Outro item no mesmo leitor (vídeo transmitido, por exemplo) começa sem a imagem ampliada.
  useEffect(() => setZoomOpen(false), [evidence.id]);
  
  const levelLabel = evidence.getFormattedLevel();
  const details = evidence.getDetails();

  if (device === 'standard') {
    return (
      <StandardReader
        evidence={evidence}
        onClose={onClose}
        onReport={onReport}
        onTransfer={onTransfer}
        transfersPending={transfersPending}
        zoomOpen={zoomOpen}
        zoomFocus={zoomFocus}
        onZoom={openZoom}
        onZoomClose={() => setZoomOpen(false)}
      />
    );
  }

  // Color scheme per type — corrupted text gets a red/danger scheme
  const isCorrupted = isText && (evidence as TextIntel).isCorrupted();
  
  const scheme = isVisual
    ? { bg: 'bg-[#0a0a0f]', text: 'text-tube-400', border: 'border-tube-400', accent: 'cyan', selBg: 'selection:bg-tube-400', selText: 'selection:text-[#0a0a0f]', scrollThumb: '#86a5b4' }
    : isVideo
      ? { bg: 'bg-[#0a0a0a]', text: 'text-orange-400', border: 'border-orange-400', accent: 'orange', selBg: 'selection:bg-orange-400', selText: 'selection:text-[#0a0a0a]', scrollThumb: '#fb923c' }
      : isMeta
      // Fósforo branco (P4) para registros de sistema/conquista
      ? { bg: 'bg-[#0c0b0a]', text: 'text-bone', border: 'border-bone', accent: 'bone', selBg: 'selection:bg-bone', selText: 'selection:text-[#0c0b0a]', scrollThumb: '#e8e0d0' }
      : isAudio
        ? { bg: 'bg-[#0d0a00]', text: 'text-amber-400', border: 'border-amber-400', accent: 'amber', selBg: 'selection:bg-amber-400', selText: 'selection:text-[#0d0a00]', scrollThumb: '#f59e0b' }
        : isCorrupted
          ? { bg: 'bg-[#0a0000]', text: 'text-red-500', border: 'border-red-500', accent: 'red', selBg: 'selection:bg-red-500', selText: 'selection:text-black', scrollThumb: '#ef4444' }
          : { bg: 'bg-[#07110a]', text: 'text-crt', border: 'border-crt', accent: 'green', selBg: 'selection:bg-crt', selText: 'selection:text-[#07110a]', scrollThumb: '#33ff33' };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 24, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 16, scale: 0.99, transition: { duration: 0.18, ease: EASE_EXIT } }}
      transition={{ duration: 0.32, ease: EASE_ENTER }}
      role="dialog"
      aria-modal="true"
      aria-label={evidence.title}
      className={`absolute inset-0 z-50 flex flex-col ${scheme.bg} ${scheme.text} font-mono safe-area-pad [--safe-pad:1rem] sm:[--safe-pad:1.5rem] sm:rounded-panel overflow-hidden shadow-[0_24px_64px_-24px_rgba(0,0,0,0.9)]`}
    >
      {/* Scanline overlay */}
      <div className="absolute inset-0 pointer-events-none z-10" style={{
        background: 'linear-gradient(rgba(18, 16, 16, 0) 50%, rgba(0, 0, 0, 0.1) 50%), linear-gradient(90deg, rgba(255, 0, 0, 0.02), rgba(0, 255, 0, 0.01), rgba(0, 0, 255, 0.02))',
        backgroundSize: '100% 2px, 3px 100%'
      }} />
      <div className="absolute inset-0 pointer-events-none z-20" style={{
        background: 'radial-gradient(circle, transparent 70%, rgba(0,0,0,0.3) 100%)'
      }} />
      {/* Faixa de protocolo — enquadramento de documento */}
      <div className="flex items-center justify-between gap-3 mb-3 shrink-0 text-[10px] uppercase tracking-[0.12em] opacity-70 select-none">
        <span className="flex items-center gap-2 whitespace-nowrap">
          <span aria-hidden className="inline-block w-1.5 h-1.5 bg-current animate-led" />
          {t('evidence.registry')}
        </span>
        <span aria-hidden className="flex-1 border-t border-dashed border-current/40" />
        <span className="truncate min-w-0">{t('evidence.archive', { id: evidence.id })}</span>
      </div>
      {/* Header */}
      <div className={`flex items-start justify-between gap-3 border-b ${scheme.border}/30 pb-4 mb-4 shrink-0`}>
        <div className="flex items-start gap-3 min-w-0">
          <IntelTypeIcon type={evidence.type} size={22} className={`shrink-0 ${scheme.text}`} />
          <div className="min-w-0">
            <h2 className="text-sm font-bold uppercase tracking-wider wrap-break-word">{evidence.title}</h2>
            <p className="text-[10px] opacity-70 italic">
              {isVisual 
                ? t('evidence.category', { cat: details.category || t('evidence.categoryFallback') })
                : isVideo
                  ? t('evidence.format', {
                      format: (details as { format?: string }).format || t('evidence.formatVideo'),
                      source: (details as { isYoutube?: boolean }).isYoutube ? t('evidence.sourceYoutube') : t('evidence.sourceUpload'),
                    })
                : isAudio
                  ? t('evidence.artist', { artist: details.artist || t('unknown', { ns: 'common' }) })
                  : isMeta
                    ? t('evidence.achievement', { condition: details.condition || t('evidence.achievementFallback') })
                    : t('evidence.recoveredBy', { npc: details.npc || t('unknown', { ns: 'common' }) })
              }
            </p>
          </div>
        </div>
        <div className="flex flex-col-reverse items-end gap-2 sm:flex-row sm:items-center sm:gap-3 shrink-0">
          <span className={`text-[10px] font-bold uppercase tracking-[0.1em] px-2 py-0.5 rounded ${
            evidence.level >= 3 
              ? 'bg-current/10' 
              : 'opacity-80'
          }`}>
            {levelLabel}
          </span>
          <button 
            onClick={onClose}
            aria-label={t('evidence.closeAria')}
            className={`min-h-11 -mt-2 -mr-1 px-3 sm:m-0 whitespace-nowrap ${scheme.border} bg-transparent hover:bg-current/15 active:bg-current/25 focus-visible:outline-1 focus-visible:outline-current text-[10px] transition-colors duration-150 uppercase font-bold cursor-pointer`}
          >
            {t('evidence.close')}
          </button>
        </div>
      </div>
      {/* Content */}
      <ReaderScroll className="flex-1 overflow-y-auto overscroll-contain pr-2 custom-scrollbar" sizable={Boolean(evidence.description || (isText && details.body))}>
        <style>{`
          .custom-scrollbar::-webkit-scrollbar { width: 4px; }
          .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
          .custom-scrollbar::-webkit-scrollbar-thumb { background: ${scheme.scrollThumb}; border-radius: 2px; }
        `}</style>

        {/* VIDEO: player unificado (deck desktop / evidência) */}
        {isVideo ? (
          <div className="flex flex-col items-center py-4 gap-4">
            <div className="w-full aspect-video max-h-[55vh] lg:max-h-[68vh] rounded-lg overflow-hidden bg-black">
              {(evidence as VideoIntel).isYoutube() && (evidence as VideoIntel).youtubeId ? (
                <iframe
                  title={evidence.title}
                  src={`https://www.youtube.com/embed/${(evidence as VideoIntel).youtubeId}?rel=0&modestbranding=1`}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <video
                  src={(evidence as VideoIntel).mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-contain"
                />
              )}
            </div>
            {evidence.description && (
              <div className={`w-full text-[length:calc(14px*var(--text-zoom,1))] leading-relaxed whitespace-pre-wrap wrap-anywhere ${scheme.selBg} ${scheme.selText} opacity-80`}>
                {evidence.description}
              </div>
            )}
          </div>
        ) : isVisual && details.url ? (
          <div className="flex flex-col items-center py-4 gap-4">
            {details.isVideo ? (
              <video
                src={details.url}
                controls
                className="w-full max-h-[50vh] lg:max-h-[68vh] rounded-lg bg-black"
                playsInline
              />
            ) : (
              <ZoomButton
                onOpen={openZoom}
                aria-label={t('evidence.zoomAria', { title: evidence.title })}
                className="relative block w-full cursor-zoom-in focus-visible:outline-1 focus-visible:outline-current"
              >
                <img
                  src={details.url}
                  alt=""
                  className="w-full max-h-[50vh] lg:max-h-[68vh] object-contain rounded-lg"
                />
                <span
                  aria-hidden
                  className="absolute bottom-2 right-2 flex items-center gap-1.5 bg-black/75 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em]"
                >
                  <Maximize2 size={12} />
                  {t('evidence.zoom')}
                </span>
              </ZoomButton>
            )}
            {evidence.description && (
              <div className={`w-full text-[length:calc(14px*var(--text-zoom,1))] leading-relaxed whitespace-pre-wrap wrap-anywhere ${scheme.selBg} ${scheme.selText} text-tube-300/90`}>
                {evidence.description}
              </div>
            )}
          </div>
        ) : isAudio && details.source ? (
          /* AUDIO: Embedded player */
          <div className="flex flex-col items-center py-8 gap-6">
            <div className="w-24 h-24 rounded-card bg-amber-400/10 flex items-center justify-center">
              <IntelTypeIcon type="AUDIO" size={44} />
            </div>
            <div className="w-full max-w-sm">
              <audio src={details.source} controls className="w-full" preload="metadata" />
            </div>
            {details.duration && (
              <p className="text-[10px] opacity-50 uppercase">
                {t('evidence.duration', {
                  time: `${Math.floor(details.duration / 60)}:${String(details.duration % 60).padStart(2, '0')}`,
                })}
              </p>
            )}
            {evidence.description && (
              <div className={`w-full text-[length:calc(14px*var(--text-zoom,1))] leading-relaxed whitespace-pre-wrap wrap-anywhere ${scheme.selBg} ${scheme.selText} opacity-80`}>
                {evidence.description}
              </div>
            )}
          </div>
        ) : isMeta ? (
          /* META: Achievement/flag display */
          <div className="flex flex-col items-center py-8 gap-4 text-center">
            {details.icon ? (
              <div className="text-6xl">{details.icon}</div>
            ) : (
              <IntelTypeIcon type="META" size={56} />
            )}
            <h3 className="text-lg font-bold uppercase tracking-wider">{evidence.title}</h3>
            <p className={`text-sm leading-relaxed max-w-xs opacity-80 ${scheme.selBg} ${scheme.selText}`}>
              {evidence.description}
            </p>
            {details.hint && (
              <div className="mt-4 p-3 rounded-card text-[11px] opacity-60">
                <span className="font-bold uppercase">{t('evidence.hint')} </span>{details.hint}
              </div>
            )}
          </div>
        ) : (
          /* TEXT: Terminal-style text content — with corrupted rendering for damaged files */
          <>
            {/* Com arquivo, o texto vem antes: no fim de um PDF longo ninguém o acharia */}
            {details.pdfUrl && evidence.description && evidence.description !== details.body && (
              <div className={`text-[length:calc(14px*var(--text-zoom,1))] leading-relaxed whitespace-pre-wrap wrap-anywhere pt-4 ${scheme.selBg} ${scheme.selText}`}>
                {evidence.description}
              </div>
            )}
            {isCorrupted ? (
              <CorruptedTextRenderer text={details.body || ''} />
            ) : (
              details.body && (
                <div className={`text-[length:calc(14px*var(--text-zoom,1))] leading-relaxed whitespace-pre-wrap wrap-anywhere py-4 ${scheme.selBg} ${scheme.selText}`}>
                  {details.body}
                </div>
              )
            )}
            {details.pdfUrl && <PdfDocument url={details.pdfUrl} title={evidence.title} />}
          </>
        )}
        {onReport && (
          <button
            type="button"
            onClick={onReport}
            aria-label={t('safety.reportAria', { name: evidence.title })}
            className="mt-6 mb-2 mx-auto block min-h-11 px-4 bg-transparent text-[10px] uppercase tracking-[0.1em] underline underline-offset-4 opacity-70 hover:opacity-100 focus-visible:outline-1 focus-visible:outline-current transition-opacity duration-150 cursor-pointer"
          >
            {t('safety.reportAction')}
          </button>
        )}
      </ReaderScroll>
      {onTransfer && (
        <div className="relative z-30 mt-3 flex shrink-0 items-center justify-between gap-3">
          <button
            type="button"
            onClick={onTransfer}
            className="flex min-h-11 items-center gap-2 bg-current/10 px-4 text-[11px] font-bold uppercase tracking-[0.1em] transition-colors duration-150 hover:bg-current/15 active:bg-current/25 focus-visible:outline-1 focus-visible:outline-current cursor-pointer"
          >
            <Send size={14} aria-hidden />
            {t('transfer.action')}
          </button>
          {transfersPending > 0 && (
            <span className="min-w-0 truncate text-right text-[10px] uppercase tracking-[0.1em] opacity-75">
              {t('transfer.actionPending', { n: transfersPending })}
            </span>
          )}
        </div>
      )}
      {/* Footer with enriched metadata */}
      <div className={`mt-4 pt-3 border-t ${scheme.border}/30 text-[10px] opacity-75 flex justify-between gap-3 uppercase tracking-[0.15em] shrink-0`}>
        <span className="truncate">{t('evidence.sector', { chapter: evidence.metadata.chapter || t('unknown', { ns: 'common' }) })}</span>
        <span className="whitespace-nowrap">{t('evidence.level', { level: levelLabel })}</span>
        <span className="truncate text-right">{details.npc ? t('evidence.npc', { npc: details.npc }) : t('evidence.checksumOk')}</span>
      </div>
      <AnimatePresence>
        {zoomOpen && isVisual && details.url && !details.isVideo && (
          <ImageZoomOverlay src={details.url} title={evidence.title} focus={zoomFocus} onClose={() => setZoomOpen(false)} />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** Miniatura que abre a ampliação por toque ou por pinça. */
function ZoomButton({
  onOpen,
  children,
  ...rest
}: { onOpen: (focus?: PinchPoint) => void } & Omit<React.ComponentPropsWithoutRef<'button'>, 'onClick'>) {
  const ref = useRef<HTMLButtonElement>(null);
  usePinchOpen(ref, onOpen);
  return (
    <button {...rest} ref={ref} type="button" onClick={() => onOpen()}>
      {children}
    </button>
  );
}

/** Quadro que rola nos leitores de época, com o tamanho do texto. */
function ReaderScroll({ sizable, className, children }: { sizable: boolean; className: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const zoom = useTextZoom(ref);
  return (
    <>
      {sizable && (
        <TextZoomButtons
          zoom={zoom}
          className="relative z-30 -mt-4 flex shrink-0 justify-end"
          buttonClassName="flex size-11 items-center justify-center opacity-80 transition-colors duration-150 hover:bg-current/15 active:bg-current/25 focus-visible:outline-1 focus-visible:outline-current disabled:opacity-30"
        />
      )}
      <div ref={ref} className={`${className} [touch-action:pan-x_pan-y]`}>
        {children}
      </div>
    </>
  );
}

interface StandardReaderProps extends EvidenceReaderProps {
  zoomOpen: boolean;
  zoomFocus: PinchPoint | null;
  onZoom: (focus?: PinchPoint) => void;
  onZoomClose: () => void;
}

/** Folha de leitura do aparelho Padrão: a mesma para todo tipo de item, sem efeito de tela. */
function StandardReader({
  evidence,
  onClose,
  onReport,
  onTransfer,
  transfersPending = 0,
  zoomOpen,
  zoomFocus,
  onZoom,
  onZoomClose,
}: StandardReaderProps) {
  const { t } = useTranslation('player');
  const { t: ts } = useTranslation('standard');
  const reduceMotion = useReducedMotion();
  const scrollRef = useRef<HTMLDivElement>(null);
  const textZoom = useTextZoom(scrollRef);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeRef.current?.focus({ preventScroll: true }), []);

  const video = evidence instanceof VideoIntel ? evidence : null;
  const audioUrl = evidence instanceof AudioIntel ? evidence.mediaUrl : '';
  const visual = evidence instanceof VisualIntel ? evidence : null;
  const text = evidence instanceof TextIntel ? evidence : null;
  // Os valores de getDetails() têm reservas como "Terminal"; aqui campo vazio não aparece.
  const { npc, artist, chapter, duration, visualCategory, unlockCondition, hint } = evidence.metadata;
  const npcLabel = text ? 'author' : evidence instanceof AudioIntel || video ? 'voice' : 'source';
  const body = text ? text.content : evidence.description;
  const lead = text?.pdfUrl && evidence.description !== text.content ? evidence.description : '';
  const TypeIcon = TYPE_ICON[evidence.type];

  return (
    <motion.div
      initial={{ opacity: 0, y: reduceMotion ? 0 : 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.18, ease: EASE_EXIT } }}
      transition={{ duration: 0.28, ease: EASE_ENTER }}
      role="dialog"
      aria-modal="true"
      aria-label={evidence.title}
      className="std reader"
    >
      <header className="cell bar">
        <span className="kind">
          <TypeIcon size={20} strokeWidth={1.75} aria-hidden />
          {ts(`type.${evidence.type}`)}
        </span>
        {(body || lead) && <TextZoomButtons zoom={textZoom} className="rsize" buttonClassName="act" />}
        <button ref={closeRef} type="button" className="act" onClick={onClose} aria-label={t('evidence.standard.close')}>
          <X size={22} aria-hidden />
        </button>
      </header>

      <div ref={scrollRef} className="rscroll">
        <div className={`slab rcol${visual || text?.pdfUrl || video ? ' wide' : ''}`}>
          {video &&
            (video.isYoutube() && video.youtubeId ? (
              <iframe
                title={evidence.title}
                src={`https://www.youtube.com/embed/${video.youtubeId}?rel=0&modestbranding=1`}
                className="rvideo"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <video src={video.mediaUrl} controls autoPlay playsInline preload="metadata" className="rvideo" />
            ))}
          {visual?.mediaUrl &&
            (visual.isVideo() ? (
              <video src={visual.mediaUrl} controls playsInline className="rvideo" />
            ) : (
              <ZoomButton
                className="rimg"
                onOpen={onZoom}
                aria-label={t('evidence.zoomAria', { title: evidence.title })}
              >
                <img src={visual.mediaUrl} alt="" />
                <span aria-hidden>
                  <Maximize2 size={16} />
                  {t('evidence.zoom')}
                </span>
              </ZoomButton>
            ))}

          <div className="cell pt1">
            <h3>{evidence.title}</h3>
          </div>
          {audioUrl && (
            <div className="cell raudio">
              <audio src={audioUrl} controls preload="metadata" />
            </div>
          )}
          <div className="rfields">
            <Field label={t('evidence.standard.level')}>
              <LevelMark level={evidence.level} />
            </Field>
            <Field label={t(`evidence.standard.${npcLabel}`)}>{npc}</Field>
            <Field label={t('evidence.standard.artist')}>{artist}</Field>
            <Field label={t('evidence.standard.category')}>
              {visualCategory ? ts(`category.${visualCategory}`) : null}
            </Field>
            <Field label={t('evidence.standard.chapter')}>{chapter}</Field>
            <Field label={t('evidence.standard.duration')}>
              {duration ? <span className="num">{formatClock(duration)}</span> : null}
            </Field>
            <Field label={t('evidence.standard.condition')}>{unlockCondition}</Field>
            <Field label={t('evidence.standard.hint')}>{hint}</Field>
          </div>
          {lead && <div className="cell read">{lead}</div>}
          {body && <div className="cell read">{body}</div>}
          {text?.pdfUrl && (
            <div className="cell rpdf">
              <PdfDocument url={text.pdfUrl} title={evidence.title} />
            </div>
          )}
        </div>
      </div>

      {(onTransfer || onReport) && (
        <footer className="cell rfoot">
          {onTransfer && (
            <button type="button" className="btn" onClick={onTransfer}>
              <Send size={18} strokeWidth={1.75} aria-hidden />
              {t('transfer.action')}
            </button>
          )}
          {onTransfer && transfersPending > 0 && <span>{t('transfer.actionPending', { n: transfersPending })}</span>}
          {onReport && (
            <button type="button" className="link" onClick={onReport} aria-label={t('safety.reportAria', { name: evidence.title })}>
              {t('safety.reportAction')}
            </button>
          )}
        </footer>
      )}

      <AnimatePresence>
        {zoomOpen && visual?.mediaUrl && !visual.isVideo() && (
          <ImageZoomOverlay src={visual.mediaUrl} title={evidence.title} focus={zoomFocus} onClose={onZoomClose} />
        )}
      </AnimatePresence>
    </motion.div>
  );
}
