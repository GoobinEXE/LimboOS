import type { AccessLevel, IntelType } from '../../../types/intel';

/** Como o arquivo é mostrado na capa e na visualização ampliada. */
export type AssetPreviewKind = 'image' | 'video' | 'youtube' | 'audio' | 'text' | 'pdf' | 'file' | 'meta';

/** Arquivo pronto para pré-visualização, venha ele do catálogo de intel, da biblioteca de mídia ou de uma capa. */
export interface AssetPreview {
  id: string;
  title: string;
  kind: AssetPreviewKind;
  /** Arquivo principal (imagem, áudio, vídeo, PDF ou download). */
  url?: string;
  /** Imagem de capa quando o principal não é imagem (arte da fita, quadro do vídeo). */
  posterUrl?: string;
  youtubeId?: string;
  /** Conteúdo de texto integral; a capa mostra só o começo. */
  text?: string;
  /** Ícone do MIcon usado quando não há imagem. */
  icon: string;
  /** Símbolo escolhido pelo mestre para um item META (`metadata.icon`); vale mais que `icon`. */
  glyph?: string;
  /** Rótulo do tipo, já traduzido. */
  typeLabel: string;
  intelType?: IntelType;
  level?: AccessLevel;
  /** Linha secundária: duração, tamanho, NPC ou pasta. */
  detail?: string;
  description?: string;
}

/** `list`: linha com miniatura; `cover`: grade em que a capa é a prévia. */
export type AssetView = 'list' | 'cover';
