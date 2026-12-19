import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
// `?worker` sai do build como `.js`: o servidor de arquivos do Capacitor no iOS não
// reconhece `.mjs` e o WebView recusaria o worker.
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker';
import symbolFontUrl from 'pdfjs-dist/standard_fonts/FoxitSymbol.pfb?url';
import dingbatsFontUrl from 'pdfjs-dist/standard_fonts/FoxitDingbats.pfb?url';
import openjpegUrl from 'pdfjs-dist/wasm/openjpeg.wasm?url';
import jbig2Url from 'pdfjs-dist/wasm/jbig2.wasm?url';

/**
 * Abertura de PDF com pdf.js, carregado só quando alguém abre um documento.
 *
 * As páginas viram canvas porque o WebView do Android não mostra PDF embutido e o do iOS
 * mostra só a primeira folha de um iframe. A versão `legacy` cobre WebViews mais antigos;
 * onde nem ela roda, a promessa falha e a tela oferece abrir o arquivo fora do app.
 */

/**
 * Arquivos que o pdf.js pede pelo nome: as duas fontes de símbolos que o sistema não tem
 * e os decodificadores de PDF escaneado (JPEG 2000 e JBIG2). Os mapas de caracteres
 * asiáticos (1,6 MB) ficam de fora.
 */
const DATA_FILES: Record<string, string> = {
  'FoxitSymbol.pfb': symbolFontUrl,
  'FoxitDingbats.pfb': dingbatsFontUrl,
  'openjpeg.wasm': openjpegUrl,
  'jbig2.wasm': jbig2Url,
};

class BundledDataFactory {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = DATA_FILES[filename];
    if (!url) throw new Error(`Arquivo do pdf.js fora do pacote: ${filename}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${filename}: HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}

interface OpenPdfOptions {
  /** Cancelar fecha o documento e encerra o worker, antes ou depois de abrir. */
  signal: AbortSignal;
  /** Fração baixada (0 a 1); não é chamada quando o servidor não informa o tamanho. */
  onProgress?: (fraction: number) => void;
  /** Desiste do arquivo maior que isto assim que o tamanho aparece, sem baixar o resto. */
  maxBytes?: number;
}

export async function openPdf(url: string, { signal, onProgress, maxBytes = Infinity }: OpenPdfOptions): Promise<PDFDocumentProxy> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  signal.throwIfAborted();

  const port = new PdfWorker();
  // Com porta própria o pdf.js não percebe um worker que não subiu e esperaria para sempre.
  const workerFailed = new Promise<never>((_, reject) => {
    port.addEventListener('error', (event) => reject(new Error(event.message || 'O worker do PDF não subiu.')));
  });
  const worker = pdfjs.PDFWorker.create({ port });
  const task = pdfjs.getDocument({
    url,
    worker,
    BinaryDataFactory: BundledDataFactory,
    useWorkerFetch: false,
  });
  const overLimit = new Promise<never>((_, reject) => {
    task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
      if (Math.max(loaded, total || 0) > maxBytes) reject(new Error('PDF acima do tamanho aceito.'));
      else if (total > 0) onProgress?.(Math.min(1, loaded / total));
    };
  });

  const close = () => {
    void task
      .destroy()
      .catch(() => {})
      .finally(() => {
        worker.destroy();
        port.terminate();
      });
  };
  signal.addEventListener('abort', close, { once: true });

  try {
    return await Promise.race([task.promise, workerFailed, overLimit]);
  } catch (error) {
    signal.removeEventListener('abort', close);
    close();
    throw error;
  }
}

interface RenderPageOptions {
  /** Largura desejada em pixels reais (já multiplicada pela densidade da tela). */
  width: number;
  /** Teto de área: o Safari do iOS descarta canvas grande demais e a página sai em branco. */
  maxPixels: number;
  signal: AbortSignal;
}

/** Desenha a página num canvas novo, então dois desenhos nunca disputam o mesmo. */
export async function renderPdfPage(
  page: PDFPageProxy,
  { width, maxPixels, signal }: RenderPageOptions,
): Promise<HTMLCanvasElement> {
  const natural = page.getViewport({ scale: 1 });
  const scale = Math.min(width / natural.width, Math.sqrt(maxPixels / (natural.width * natural.height)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const task = page.render({ canvas, viewport });
  const cancel = () => task.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await task.promise;
    signal.throwIfAborted();
    return canvas;
  } catch (error) {
    releaseCanvas(canvas);
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

/** Zerar o tamanho devolve a memória na hora; o WebKit segura o canvas solto até a próxima coleta. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}
