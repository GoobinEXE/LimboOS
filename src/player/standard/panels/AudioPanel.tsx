import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AudioLines, LoaderCircle, Pause, Play, RotateCcw, RotateCw, SkipBack, Volume2, VolumeX } from 'lucide-react';
import IntelThumb from '../../../components/player/IntelThumb';
import { getPlatform } from '../../../lib/native/platform';
import { audioEngine } from '../../../services/AudioEngine';
import { usePlayerPlayback } from '../../context/PlayerProviders';
import { useAudioProgress } from '../../hooks/useAudioProgress';
import BottomSheet from '../BottomSheet';
import { Field, LevelMark, formatClock } from '../ui';

/** No iPhone e no iPad o volume do elemento de áudio é só leitura para o JS. */
const fixedVolume = () =>
  getPlatform() === 'ios' || (typeof navigator !== 'undefined' && /iP(hone|od|ad)/.test(navigator.userAgent));

/** Estado comum ao mini-player e à folha. `track` é nulo quando o que está carregado não é áudio. */
function useCurrentAudio() {
  const { currentIntel, walkmanStatus, isPlaying, isBuffering } = usePlayerPlayback();
  const { t } = useTranslation('standard');
  const track = currentIntel?.type === 'AUDIO' ? currentIntel : null;
  const progress = useAudioProgress(track?.id, walkmanStatus);
  const stateText =
    walkmanStatus === 'LOADING' ? t('audio.loading')
    : walkmanStatus === 'REWINDING' ? t('audio.rewinding')
    : isBuffering ? t('audio.buffering')
    : null;
  const spinning = walkmanStatus === 'LOADING' || isBuffering;
  return { track, walkmanStatus, isPlaying, stateText, spinning, ...progress };
}

export function MiniPlayer({ onExpand }: { onExpand: () => void }) {
  const { t } = useTranslation('standard');
  const { handleSetIsPlaying } = usePlayerPlayback();
  const { track, walkmanStatus, isPlaying, stateText, spinning, current, duration } = useCurrentAudio();
  if (!track && walkmanStatus !== 'LOADING') return null;

  const busy = walkmanStatus === 'LOADING' || walkmanStatus === 'REWINDING';
  const subtitle = stateText ?? track?.metadata?.artist ?? track?.metadata?.npc;
  const ratio = duration > 0 ? Math.min(1, current / duration) : 0;
  const Icon = isPlaying ? Pause : Play;

  return (
    <>
      <div className="in">
        <button type="button" className="ex" onClick={onExpand} disabled={!track} aria-label={t('audio.expand', { title: track?.title ?? '' })}>
          <span className="th" aria-hidden>
            {track ? (
              <IntelThumb intel={track} fallback={<AudioLines size={20} strokeWidth={1.75} />} className="h-full w-full" />
            ) : (
              <AudioLines size={20} strokeWidth={1.75} />
            )}
          </span>
          <span className="min-w-0">
            <b>{track?.title ?? t('audio.loading')}</b>
            {subtitle && track ? <small>{subtitle}</small> : null}
          </span>
        </button>
        <button
          type="button"
          className="pl"
          onClick={() => handleSetIsPlaying(!isPlaying)}
          disabled={!track || busy}
          aria-label={stateText ?? t(isPlaying ? 'audio.pause' : 'audio.play')}
        >
          {spinning ? <LoaderCircle className="ic animate-spin" aria-hidden /> : <Icon className="ic" aria-hidden />}
        </button>
        <span className="pg" aria-hidden>
          <i style={{ transform: `scaleX(${ratio})`, transition: isPlaying ? undefined : 'none' }} />
        </span>
      </div>
      <span className="sr" role="status">{stateText}</span>
    </>
  );
}

export default function AudioPanel({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('standard');
  const { volume, setVolume, isMuted, seekBy, handleSetIsPlaying, handleRewind, handleEject, handleToggleMute } = usePlayerPlayback();
  const { track, walkmanStatus, isPlaying, stateText, spinning, current, duration, refresh } = useCurrentAudio();
  const [drag, setDrag] = useState<number | null>(null);
  const [brokenCover, setBrokenCover] = useState<string | null>(null);
  const seekRef = useRef<HTMLInputElement>(null);

  // O `change` nativo dispara ao soltar e também no ajuste por leitor de tela, que não solta ponteiro.
  const hasTrack = !!track;
  useEffect(() => {
    const el = seekRef.current;
    if (!el) return;
    const commit = () => {
      audioEngine.seekTo(Number(el.value));
      refresh();
      setDrag(null);
    };
    el.addEventListener('change', commit);
    return () => el.removeEventListener('change', commit);
  }, [hasTrack, refresh]);

  const busy = walkmanStatus === 'LOADING' || walkmanStatus === 'REWINDING';
  const total = duration || track?.metadata?.duration || 0;
  const position = Math.min(drag ?? current, total || Infinity);
  const cover = track?.metadata?.imageUrl;
  const PlayIcon = isPlaying ? Pause : Play;
  const VolumeIcon = volume === 0 ? VolumeX : Volume2;

  const skip = (delta: number) => {
    seekBy(delta);
    refresh();
  };
  const changeVolume = (value: number) => {
    // Sai do mudo antes, senão o próximo toque no botão devolveria o volume antigo.
    if (isMuted) handleToggleMute();
    setVolume(value);
  };
  const toggleMute = () => {
    if (volume === 0 && !isMuted) setVolume(80);
    else handleToggleMute();
  };

  return (
    <BottomSheet id="std-audio" title={t('audio.title')} onClose={onClose}>
      <div className="slab">
        {cover && cover !== brokenCover ? (
          <div className="cover">
            <img src={cover} alt="" draggable={false} onError={() => setBrokenCover(cover)} className="h-full w-full object-cover" />
          </div>
        ) : null}
        <div className="cell pt1">
          <h3>{track?.title ?? t('audio.loading')}</h3>
          <p className="state" role="status">
            {stateText ? (
              <>
                {spinning ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : null}
                {stateText}
              </>
            ) : null}
          </p>
        </div>
        {track ? (
          <div className="rfields">
            <Field label={t('audio.voice')}>{track.metadata?.npc}</Field>
            <Field label={t('audio.artist')}>{track.metadata?.artist}</Field>
            <Field label={t('audio.chapter')}>{track.metadata?.chapter}</Field>
            <Field label={t('audio.level')}><LevelMark level={track.level} /></Field>
          </div>
        ) : null}
        <div className="cell seek">
          <input
            ref={seekRef}
            type="range"
            min={0}
            max={total || 1}
            step={1}
            value={position}
            disabled={!track || busy || duration <= 0}
            onChange={(e) => setDrag(Number(e.target.value))}
            onPointerCancel={() => setDrag(null)}
            onBlur={() => setDrag(null)}
            aria-label={t('audio.position')}
            aria-valuetext={t('audio.positionValue', { current: formatClock(position), total: formatClock(total) })}
            style={{ '--v': `${total > 0 ? (position / total) * 100 : 0}%` } as React.CSSProperties}
          />
          <div className="num">
            <span>{formatClock(position)}</span>
            <span>{total > 0 ? formatClock(total) : null}</span>
          </div>
        </div>
        <div className="ctl">
          <button type="button" className="cell" onClick={handleRewind} disabled={!track || busy}>
            <SkipBack className="ic" aria-hidden />
            {t('audio.restart')}
          </button>
          <button type="button" className="cell" onClick={() => skip(-10)} disabled={!track || busy} aria-label={t('audio.back10')}>
            <RotateCcw className="ic" aria-hidden />
            {t('audio.seconds')}
          </button>
          <button
            type="button"
            className="cell play"
            onClick={() => handleSetIsPlaying(!isPlaying)}
            disabled={!track || busy}
            aria-label={stateText ?? t(isPlaying ? 'audio.pause' : 'audio.play')}
          >
            {spinning ? <LoaderCircle className="ic animate-spin" aria-hidden /> : <PlayIcon className="ic" aria-hidden />}
          </button>
          <button type="button" className="cell" onClick={() => skip(10)} disabled={!track || busy} aria-label={t('audio.forward10')}>
            <RotateCw className="ic" aria-hidden />
            {t('audio.seconds')}
          </button>
        </div>
        <div className="cell vol">
          <button type="button" className="act" onClick={toggleMute} aria-pressed={volume === 0} aria-label={t('audio.mute')}>
            <VolumeIcon className="ic" aria-hidden />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={volume}
            onChange={(e) => changeVolume(Number(e.target.value))}
            aria-label={t('audio.volume')}
            aria-valuetext={`${volume}%`}
            style={{ '--v': `${volume}%` } as React.CSSProperties}
          />
          <button type="button" className="link" onClick={handleEject} disabled={!track}>{t('audio.remove')}</button>
        </div>
        {fixedVolume() ? <p className="cell volnote">{t('audio.iosVolume')}</p> : null}
      </div>
    </BottomSheet>
  );
}
