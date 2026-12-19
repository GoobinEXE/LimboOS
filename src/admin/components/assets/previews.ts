import type { IntelItem } from '../../../types/intel';
import type { MediaAsset } from '../../../types/media';
import { extractYoutubeId } from '../../../lib/youtube';
import { isPdfUrl } from '../../../lib/pdfUrl';
import { adminT } from '../../lib/adminText';
import { formatFileSize, intelTypeIcon, intelTypeLabel } from '../../lib/intelDisplay';
import type { AssetPreview, AssetPreviewKind } from './types';

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'bmp', 'heic']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'm4v', 'mkv', 'ogv']);
const AUDIO_EXT = new Set(['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus']);

/** Extensão do arquivo. URLs do Storage guardam o caminho codificado (`%2F`) antes do `?`. */
export function fileExtension(urlOrName: string | undefined): string {
  if (!urlOrName) return '';
  const last = urlOrName.split(/[?#]/)[0].split(/\/|%2F/i).pop() ?? '';
  const dot = last.lastIndexOf('.');
  return dot > 0 ? last.slice(dot + 1).toLowerCase().slice(0, 5) : '';
}

function kindFromUrl(url: string): AssetPreviewKind {
  const ext = fileExtension(url);
  if (IMAGE_EXT.has(ext)) return 'image';
  if (VIDEO_EXT.has(ext)) return 'video';
  if (AUDIO_EXT.has(ext)) return 'audio';
  if (isPdfUrl(url)) return 'pdf';
  return 'file';
}

export function formatDuration(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Quadro público do próprio vídeo; `img-src https:` da CSP já cobre o domínio. */
export function youtubePosterUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

const joinDetail = (...parts: (string | undefined | false)[]): string | undefined =>
  parts.filter(Boolean).join(' · ') || undefined;

const isUrlLike = (v: string | undefined): v is string => Boolean(v && /^(https?:|data:|blob:|\/)/.test(v));

export function previewFromIntel(item: IntelItem): AssetPreview {
  const meta = item.metadata ?? {};
  const url = item.mediaUrl?.trim() || undefined;
  const image = meta.imageUrl?.trim() || undefined;
  const source = meta.npc?.trim() || meta.artist?.trim() || meta.chapter?.trim() || undefined;
  const base = {
    id: item.id,
    title: item.title || item.id,
    icon: intelTypeIcon(item.type),
    typeLabel: intelTypeLabel(item.type),
    intelType: item.type,
    level: item.level,
    description: item.description?.trim() || undefined,
  };

  if (item.type === 'AUDIO') {
    return { ...base, kind: 'audio', url, posterUrl: image, detail: joinDetail(formatDuration(meta.duration), source) };
  }

  if (item.type === 'VIDEO') {
    const youtubeId = meta.youtubeId || (url ? extractYoutubeId(url) : null) || undefined;
    const detail = joinDetail(meta.videoFormat, formatDuration(meta.duration), source);
    return youtubeId && meta.videoSource !== 'upload'
      ? { ...base, kind: 'youtube', youtubeId, url, posterUrl: image || youtubePosterUrl(youtubeId), detail }
      : { ...base, kind: 'video', url, posterUrl: image, detail };
  }

  if (item.type === 'VISUAL') {
    const main = url || image;
    const category = meta.visualCategory && adminT(`assets.category.${meta.visualCategory}`);
    // O catálogo aceita vídeo curto cadastrado como evidência visual
    const kind = main && kindFromUrl(main) === 'video' ? 'video' : 'image';
    return { ...base, kind, url: main, detail: joinDetail(category, source) };
  }

  if (item.type === 'META') {
    const iconUrl = isUrlLike(meta.icon?.trim()) ? meta.icon?.trim() : undefined;
    return {
      ...base,
      kind: 'meta',
      posterUrl: image || (url && kindFromUrl(url) === 'image' ? url : undefined) || iconUrl,
      glyph: iconUrl ? undefined : meta.icon?.trim() || undefined,
      detail: source,
    };
  }

  const text = item.textContent?.trim() ? item.textContent : undefined;
  // Com PDF o jogador recebe as páginas junto com o texto, então a capa é o arquivo
  if (url && (!text || isPdfUrl(url))) {
    const kind = kindFromUrl(url);
    return {
      ...base,
      kind,
      url,
      icon: kind === 'pdf' || kind === 'file' ? 'description' : base.icon,
      description: base.description ?? text,
      detail: joinDetail(kind === 'pdf' ? 'PDF' : fileExtension(url).toUpperCase(), source),
    };
  }
  // Sem corpo, o leitor do jogador mostra a descrição no lugar do texto
  return {
    ...base,
    kind: 'text',
    text: text ?? base.description,
    description: text ? base.description : undefined,
    icon: 'description',
    detail: source,
  };
}

/** Documentos de intel sem arquivo (texto, meta) moram na mesma coleção, com `textContent` e outros `type`. */
type RawMediaAsset = Omit<MediaAsset, 'type'> & { type: string; textContent?: string };

export function previewFromMediaAsset(asset: MediaAsset): AssetPreview {
  const raw = asset as RawMediaAsset;
  const meta: Partial<MediaAsset['metadata']> = raw.metadata ?? {};
  const mime = raw.mimeType || '';
  const url = raw.url || undefined;
  const size = raw.size ? formatFileSize(raw.size) : undefined;
  const duration = formatDuration(meta.duration);
  const base = {
    id: raw.id,
    title: meta.title || raw.filename || raw.id,
    description: meta.description?.trim() || undefined,
  };

  if (raw.type === 'audio') {
    return {
      ...base, kind: 'audio', url, icon: 'album', typeLabel: adminT('intel.type.audio'),
      detail: joinDetail(duration, meta.artist, size),
    };
  }
  if (raw.type === 'image') {
    const kind = url && kindFromUrl(url) === 'video' ? 'video' : 'image';
    return {
      ...base, kind, url, icon: 'image', typeLabel: adminT('assets.type.image'),
      detail: joinDetail(meta.width && meta.height ? `${meta.width}×${meta.height}` : undefined, size),
    };
  }
  if (raw.type === 'video') {
    const youtubeId = url ? extractYoutubeId(url) ?? undefined : undefined;
    const common = { ...base, url, icon: 'videocam', typeLabel: adminT('intel.type.video') };
    return youtubeId
      ? { ...common, kind: 'youtube', youtubeId, posterUrl: youtubePosterUrl(youtubeId), detail: joinDetail('YouTube', duration) }
      : { ...common, kind: 'video', detail: joinDetail(duration, size) };
  }
  // O editor regrava o documento como `text`; com PDF, o arquivo continua valendo
  const isPdf = mime === 'application/pdf' || isPdfUrl(url);
  if (!isPdf && (raw.type === 'text' || raw.textContent)) {
    return { ...base, kind: 'text', text: raw.textContent, icon: 'description', typeLabel: adminT('intel.type.text') };
  }
  if (raw.type === 'meta' || raw.type === 'achievement') {
    return { ...base, kind: 'meta', icon: 'emoji_events', typeLabel: adminT('intel.type.meta') };
  }

  const ext = fileExtension(raw.filename) || fileExtension(url);
  const kind: AssetPreviewKind = isPdf || ext === 'pdf' ? 'pdf' : url ? kindFromUrl(url) : 'file';
  return {
    ...base,
    kind,
    url,
    icon: 'description',
    typeLabel: adminT('assets.type.document'),
    detail: joinDetail(ext.toUpperCase(), size),
  };
}

/**
 * Item do catálogo com o arquivo da biblioteca por trás dele. A prévia de PDF e a de item sem
 * conteúdo próprio saem do arquivo, porque tamanho e extensão só existem lá.
 */
export function previewFromCatalog(item: IntelItem, asset?: MediaAsset): AssetPreview {
  const preview = previewFromIntel(item);
  const hasContent =
    preview.kind === 'text' ? Boolean(item.textContent?.trim()) : preview.kind === 'meta' || (preview.kind !== 'pdf' && Boolean(preview.url));
  if (hasContent || !asset?.url) return preview;
  return {
    ...previewFromMediaAsset(asset),
    title: preview.title,
    intelType: preview.intelType,
    level: preview.level,
    description: preview.kind === 'pdf' ? preview.description : item.description?.trim() || undefined,
  };
}

/** Capa de missão, avatar, ícone de conquista: uma imagem avulsa com rótulo próprio. */
export function previewFromImage({
  id,
  title,
  url,
  typeLabel,
  icon = 'image',
}: {
  id: string;
  title: string;
  url: string | undefined | null;
  typeLabel: string;
  icon?: string;
}): AssetPreview {
  return { id, title, kind: 'image', url: url || undefined, icon, typeLabel };
}
