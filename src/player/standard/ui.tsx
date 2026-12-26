import React, { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AudioLines, FileText, Image as ImageIcon, Send, Stamp, Video, type LucideIcon } from 'lucide-react';
import IntelThumb from '../../components/player/IntelThumb';
import { isTransferable } from '../../components/transfer/isTransferable';
import type { IntelBase } from '../../services/IntelEngine';
import type { IntelType } from '../../types/intel';

export const TYPE_ICON: Record<IntelType, LucideIcon> = {
  AUDIO: AudioLines,
  VISUAL: ImageIcon,
  TEXT: FileText,
  VIDEO: Video,
  META: Stamp,
};

/** Placa: grupo de células separadas por juntas. */
export function Slab({ className = '', ...rest }: React.ComponentProps<'section'>) {
  return <section className={`slab ${className}`} {...rest} />;
}

/** Campo da ficha: rótulo em cima, valor embaixo. Sem valor, não desenha nada. */
export function Field({ label, children, className = '' }: { label: string; children?: React.ReactNode; className?: string }) {
  if (children === undefined || children === null || children === '') return null;
  return (
    <div className={`cell f ${className}`}>
      <span>{label}</span>
      <b>{children}</b>
    </div>
  );
}

/** Marcas decorativas de perigo: o número escrito ao lado é que informa. */
export function DangerPips({ value }: { value: number }) {
  return (
    <span className="pips" aria-hidden>
      {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= value ? 'on' : ''} />)}
    </span>
  );
}

export function LevelMark({ level }: { level: number }) {
  const { t } = useTranslation('standard');
  return (
    <span className="lv">
      {[1, 2, 3, 4].map((n) => <i key={n} aria-hidden className={n <= level ? 'on' : ''} />)}
      <span>{t(`level.${level}`)}</span>
    </span>
  );
}

export function initialsOf(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => [...part][0] ?? '').join('').toUpperCase();
}

/** Foto do agente ou as iniciais, também quando a imagem não carrega. */
export function Portrait({ url, name }: { url?: string; name: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!url || failed === url) return <span className="ini" aria-hidden>{initialsOf(name)}</span>;
  return (
    <img src={url} alt="" draggable={false} onError={() => setFailed(url)} className="h-full w-full object-cover object-[50%_25%]" />
  );
}

const MIN_WIDTH_AXIS = 62;
const MAX_WIDTH_AXIS = 125;

/** Texto de uma linha que preenche a célula pelo corpo e pelo eixo de largura da Archivo. */
export function FitText({ text, min, max }: { text: string; min: number; max: number }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    let lastWidth = -1;
    const fit = () => {
      const style = getComputedStyle(box);
      // 1 px de folga: scrollWidth arredonda, e uma fração a mais já viraria reticências.
      const room = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 1;
      if (room <= 0) return;
      lastWidth = box.clientWidth;
      const measure = (size: number, wdth: number) => {
        el.style.fontSize = `${size}px`;
        el.style.fontVariationSettings = `"wdth" ${wdth}`;
        return el.scrollWidth;
      };
      el.style.transition = 'none';
      el.style.width = 'max-content';
      // Corpo que cabe na largura média; depois o eixo consome a folga (ou aperta).
      let size = Math.min(max, Math.max(min, (max * room) / measure(max, 100)));
      let low = MIN_WIDTH_AXIS;
      let high = MAX_WIDTH_AXIS;
      for (let i = 0; i < 7; i++) {
        const mid = (low + high) / 2;
        if (measure(size, mid) <= room) low = mid;
        else high = mid;
      }
      // Nome longo demais até no eixo mínimo: reduz o corpo em vez de cortar.
      const width = measure(size, low);
      if (width > room) size = Math.max(18, (size * room) / width);
      measure(size, low);
      el.style.width = '';
    };
    fit();
    const ro = new ResizeObserver(() => {
      if (box.clientWidth !== lastWidth) fit();
    });
    ro.observe(box);
    let alive = true;
    void document.fonts?.ready.then(() => alive && fit());
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, [text, min, max]);
  return <h1 ref={ref} className="max-w-full overflow-hidden text-ellipsis">{text}</h1>;
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

interface IntelRowProps {
  intel: IntelBase;
  onOpen: (intel: IntelBase) => void;
  onTransfer?: (intel: IntelBase) => void;
  /** Áudio carregado no momento. */
  current?: boolean;
  /** Aberto no painel ao lado. */
  selected?: boolean;
}

export function IntelRow({ intel, onOpen, onTransfer, current, selected }: IntelRowProps) {
  const { t } = useTranslation('standard');
  const { t: tp } = useTranslation('player');
  const Icon = TYPE_ICON[intel.type];
  const duration = intel.metadata?.duration;
  return (
    <div className={`row${current ? ' now' : ''}${selected ? ' sel' : ''}`}>
      <button type="button" className="open" onClick={() => onOpen(intel)} aria-current={current || selected ? 'true' : undefined}>
        <span className="th" aria-hidden>
          <IntelThumb intel={intel} fallback={<Icon size={22} strokeWidth={1.75} />} className="h-full w-full" />
        </span>
        <span className="min-w-0">
          <b>{intel.title}</b>
          <span className="meta">
            <span>
              {t(`type.${intel.type}`)}
              {duration ? <span className="num"> {formatClock(duration)}</span> : null}
            </span>
            <LevelMark level={intel.level} />
          </span>
        </span>
      </button>
      {onTransfer && isTransferable(intel) ? (
        <button type="button" className="act" onClick={() => onTransfer(intel)} aria-label={tp('transfer.actionAria', { title: intel.title })}>
          <Send size={20} strokeWidth={1.75} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
