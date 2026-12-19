import React from 'react';
import { useTranslation } from 'react-i18next';
import MIcon from '../MIcon';
import type { AssetPreview } from './types';
import { useAssetAudio, type AssetAudio } from './assetAudio';

/** Botão de ouvir/parar; quem chama já tem o estado do áudio (a capa gira os carretéis com ele). */
export function AudioToggle({ title, audio, className }: { title: string; audio: AssetAudio; className: string }) {
  const { t } = useTranslation('admin');
  const active = audio.playing || audio.loading;
  const label = audio.error ? t('assets.audioFail') : t(active ? 'assets.stopName' : 'assets.listenName', { name: title });
  return (
    <button
      type="button"
      onClick={audio.toggle}
      aria-label={label}
      title={label}
      className={`flex shrink-0 items-center justify-center rounded-full transition-colors ${className} ${
        active
          ? 'bg-accent text-black'
          : audio.error
            ? 'bg-red-950 text-red-300'
            : 'bg-black/75 text-bone hover:bg-black/90 hover:text-primary'
      }`}
    >
      <MIcon
        name={audio.error ? 'warning' : audio.loading ? 'progress_activity' : audio.playing ? 'stop' : 'play_arrow'}
        fill={audio.playing}
        className={audio.loading ? 'motion-safe:animate-spin' : ''}
      />
    </button>
  );
}

/** Ouvir a fita na linha da lista. Não desenha nada para outros tipos ou sem arquivo. */
export default function AssetAudioButton({ preview }: { preview: AssetPreview }) {
  if (preview.kind !== 'audio' || !preview.url) return null;
  return <RowAudio title={preview.title} url={preview.url} />;
}

function RowAudio({ title, url }: { title: string; url: string }) {
  return <AudioToggle title={title} audio={useAssetAudio(url)} className="h-9 w-9 text-base pointer-coarse:h-11 pointer-coarse:w-11" />;
}
