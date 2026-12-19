import { useEffect, useState } from 'react';

/** A capa baixa o arquivo sozinha, sem ninguém pedir: PDF maior que isto fica com o ícone. */
const MAX_BYTES = 20 * 1024 * 1024;
/** Largura da imagem guardada: nítida na capa em tela densa e leve para dezenas delas. */
const COVER_WIDTH = 560;
const COVER_MAX_PIXELS = 900_000;
/** Cada PDF aberto tem um worker próprio; a fila segura a memória do celular. */
const MAX_RUNNING = 2;

/** Primeira página já desenhada, por URL, até a página recarregar. */
const ready = new Map<string, string>();

let running = 0;
const waiting: (() => void)[] = [];

async function takeSlot(signal: AbortSignal): Promise<void> {
  if (running < MAX_RUNNING) {
    running += 1;
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const start = () => {
      signal.removeEventListener('abort', leave);
      resolve();
    };
    const leave = () => {
      waiting.splice(waiting.indexOf(start), 1);
      reject(signal.reason);
    };
    waiting.push(start);
    signal.addEventListener('abort', leave, { once: true });
  });
}

function releaseSlot(): void {
  const next = waiting.shift();
  if (next) next();
  else running -= 1;
}

async function drawCover(url: string, signal: AbortSignal): Promise<string> {
  await takeSlot(signal);
  const file = new AbortController();
  const close = () => file.abort();
  signal.addEventListener('abort', close, { once: true });
  try {
    const { openPdf, releaseCanvas, renderPdfPage } = await import('../../../lib/pdfjs');
    signal.throwIfAborted();
    const doc = await openPdf(url, { signal: file.signal, maxBytes: MAX_BYTES });
    const canvas = await renderPdfPage(await doc.getPage(1), {
      width: COVER_WIDTH,
      maxPixels: COVER_MAX_PIXELS,
      signal: file.signal,
    });
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    releaseCanvas(canvas);
    if (!blob) throw new Error('canvas sem imagem');
    const cover = URL.createObjectURL(blob);
    ready.set(url, cover);
    return cover;
  } finally {
    signal.removeEventListener('abort', close);
    close();
    releaseSlot();
  }
}

/** Imagem da primeira página, ou `null` enquanto não há (carregando, grande demais ou sem abrir). */
export function usePdfCover(url: string, enabled: boolean): string | null {
  const [cover, setCover] = useState<{ url: string; src: string } | null>(null);
  const src = ready.get(url) ?? (cover?.url === url ? cover.src : null);
  useEffect(() => {
    if (!enabled || ready.has(url)) return;
    const controller = new AbortController();
    drawCover(url, controller.signal).then(
      (drawn) => {
        if (!controller.signal.aborted) setCover({ url, src: drawn });
      },
      (error) => {
        if (!controller.signal.aborted) console.warn('[PDF] capa:', error);
      },
    );
    return () => controller.abort();
  }, [url, enabled]);
  return src;
}
