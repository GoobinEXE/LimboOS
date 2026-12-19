/**
 * Prepara no aparelho o arquivo que o mestre escolheu.
 *
 * Nem tudo que chega serve para o jogador: só o Safari abre foto HEIC, e o leitor não
 * mostra `.docx` nem `.txt`. Aqui a foto vira JPG e o documento vira texto, antes do envio.
 * Os decodificadores pesados só carregam quando aparece um arquivo que precisa deles.
 */
import type { MediaType } from '../types/media';

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
/** O texto mora no documento do Firestore, que aceita no máximo 1 MB somando tudo. */
export const MAX_TEXT_BYTES = 500 * 1024;
/** Maior lado da foto convertida; acima disso o canvas do iOS não desenha. */
const MAX_IMAGE_SIDE = 4096;

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// Vai a extensão junto do MIME: o Windows não reconhece HEIC nem Markdown pelo tipo.
export const IMAGE_ACCEPT = 'image/*,.heic,.heif';
export const DOCUMENT_ACCEPT = `application/pdf,.pdf,${DOCX_MIME},.docx,text/plain,.txt,text/markdown,.md`;
export const UPLOAD_ACCEPT = `audio/*,video/*,${IMAGE_ACCEPT},${DOCUMENT_ACCEPT}`;

/** Imagens que as regras do Storage aceitam e qualquer navegador mostra. */
const READY_IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export type UploadErrorCode =
  | 'badType'
  | 'tooLarge'
  | 'emptyFile'
  | 'legacyDoc'
  | 'badImage'
  | 'badDoc'
  | 'emptyDoc'
  | 'textTooLong';

/** Arquivo que não dá para usar. A tela traduz pelo `code`; tentar de novo não resolve. */
export class UploadError extends Error {
  constructor(public readonly code: UploadErrorCode, cause?: unknown) {
    super(code, { cause });
    this.name = 'UploadError';
  }
}

export type PreparedUpload =
  | { kind: 'file'; file: File; type: MediaType }
  /** `partial`: o arquivo tinha imagem ou nota de rodapé, que ficaram de fora. */
  | { kind: 'text'; text: string; partial: boolean };

const extensionOf = (file: File) => /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase() ?? '';

export const fileTitle = (name: string) => name.replace(/\.[^/.]+$/, '').trim() || name;

/** Tipo na biblioteca pelo MIME ou, quando o sistema não informa, pela extensão. */
export function uploadTypeOf(file: File): MediaType | null {
  const ext = extensionOf(file);
  const mime = file.type.toLowerCase();
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/') || ext === 'heic' || ext === 'heif') return 'image';
  if (mime === 'application/pdf') return 'document';
  if (mime === DOCX_MIME || ext === 'docx') return 'text';
  if (mime === 'text/plain' || mime === 'text/markdown' || ['txt', 'md', 'markdown'].includes(ext)) return 'text';
  return null;
}

/** Motivo para nem colocar o arquivo na fila, ou null. */
export function validateUploadFile(file: File): UploadErrorCode | null {
  if (extensionOf(file) === 'doc' || file.type === 'application/msword') return 'legacyDoc';
  if (!uploadTypeOf(file)) return 'badType';
  if (file.size <= 0) return 'emptyFile';
  if (file.size > MAX_UPLOAD_BYTES) return 'tooLarge';
  return null;
}

/** Formato real da imagem. Foto do iPhone aparece como `.jpg` com HEIC dentro, e o contrário. */
async function sniffImage(file: File): Promise<string> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = String.fromCharCode(...b);
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (ascii.startsWith('\x89PNG')) return 'image/png';
  if (ascii.startsWith('GIF8')) return 'image/gif';
  if (ascii.startsWith('RIFF') && ascii.slice(8) === 'WEBP') return 'image/webp';
  if (ascii.slice(4, 8) === 'ftyp') return /^avi[fs]/.test(ascii.slice(8)) ? 'image/avif' : 'image/heic';
  return file.type;
}

async function decodeNatively(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('Imagem sem tamanho.');
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function decodeHeic(file: File): Promise<ImageBitmap> {
  // A variante `csp` dispensa `unsafe-eval`, que a política do site não libera.
  const { heicTo } = await import('heic-to/csp');
  return heicTo({ blob: file, type: 'bitmap' });
}

async function drawImage(source: HTMLImageElement | ImageBitmap, mime: string, maxSide: number): Promise<Blob> {
  const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível.');
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92));
  // Devolve a memória na hora: o iOS limita o total gasto com canvas.
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('A imagem não pôde ser convertida.');
  return blob;
}

/**
 * Imagem pronta para o Storage. JPG, PNG, WebP e GIF passam intactos; o resto (HEIC, AVIF,
 * BMP, SVG) é redesenhado, o que também descarta a localização gravada pela câmera.
 */
export async function prepareImage(file: File, maxSide = MAX_IMAGE_SIDE): Promise<File> {
  const mime = await sniffImage(file);
  if (READY_IMAGES.has(mime)) {
    return mime === file.type ? file : new File([file], file.name, { type: mime });
  }
  const isHeic = mime === 'image/heic' || mime === 'image/heif';
  // SVG costuma ter fundo transparente
  const target = mime === 'image/svg+xml' ? 'image/png' : 'image/jpeg';
  try {
    const source = await decodeNatively(file).catch((err) => {
      if (isHeic) return decodeHeic(file);
      throw err;
    });
    const blob = await drawImage(source, target, maxSide);
    if (source instanceof ImageBitmap) source.close();
    return new File([blob], `${fileTitle(file.name)}.${target === 'image/png' ? 'png' : 'jpg'}`, { type: target });
  } catch (err) {
    throw new UploadError('badImage', err);
  }
}

/** Lê UTF-8, UTF-16 com marca e, no que sobrar, o Windows-1252 dos arquivos antigos. */
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

async function readDocument(file: File): Promise<{ text: string; partial: boolean }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isDocx = extensionOf(file) === 'docx' || file.type === DOCX_MIME;
  let result: { text: string; partial: boolean };
  if (isDocx) {
    const { extractDocx } = await import('./docxText');
    try {
      result = extractDocx(bytes);
    } catch (err) {
      throw new UploadError('badDoc', err);
    }
  } else {
    result = { text: decodeText(bytes), partial: false };
  }
  // Um binário renomeado para .txt passa pelo decodificador, mas traz caracteres nulos
  if (result.text.includes('\0')) throw new UploadError('badDoc');
  const text = result.text.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{4,}/g, '\n\n\n').replace(/^\s*\n/, '').trimEnd();
  if (!text.trim()) throw new UploadError('emptyDoc');
  if (new TextEncoder().encode(text).length > MAX_TEXT_BYTES) throw new UploadError('textTooLong');
  return { text, partial: result.partial };
}

export async function prepareUpload(file: File): Promise<PreparedUpload> {
  const rejection = validateUploadFile(file);
  if (rejection) throw new UploadError(rejection);
  const type = uploadTypeOf(file)!;
  if (type === 'text') return { kind: 'text', ...(await readDocument(file)) };
  return { kind: 'file', type, file: type === 'image' ? await prepareImage(file) : file };
}
