import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { db, storage } from '../../lib/firebase';
import {
  collection, onSnapshot, doc, deleteDoc, addDoc, updateDoc,
  serverTimestamp, query, orderBy, getDocs, writeBatch
} from 'firebase/firestore';
import { getTenantScope, subscribeScoped, wsCollection, wsDoc } from '../../lib/tenantScope';
import { ref, deleteObject } from 'firebase/storage';
import MediaSelectorModal from './MediaSelectorModal';
import { MediaAsset } from '../../types/media';
import { useModal } from './ConfirmModal';
import { useToast } from './ToastProvider';
import Screw from '../../components/player/Screw';
import MIcon from './MIcon';
import type { AssetPreview } from './assets/types';
import AssetThumb from './assets/AssetThumb';
import { useAssetLightbox } from './assets/AssetLightbox';

/* ── Types ─────────────────────────────────────────────── */
interface JukeboxTrack {
  id: string;
  type: 'youtube' | 'audio';
  title: string;
  url: string;
  storagePath?: string;
  order: number;
  createdAt: any;
}

/* ── YouTube helpers ───────────────────────────────────── */
function extractYoutubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

function isYoutubeUrl(url: string): boolean {
  return extractYoutubeId(url) !== null;
}

/** Miniatura da faixa. O ampliado abre com a pré-escuta da tela pausada (ela é local, nada chega aos jogadores). */
function trackPreview(track: JukeboxTrack, typeLabel: string): AssetPreview {
  const youtubeId = track.type === 'youtube' ? extractYoutubeId(track.url) : null;
  return {
    id: track.id,
    title: track.title,
    kind: youtubeId ? 'youtube' : 'audio',
    url: track.url,
    youtubeId: youtubeId ?? undefined,
    icon: youtubeId ? 'smart_display' : 'album',
    typeLabel,
  };
}

/* ── Component ─────────────────────────────────────────── */
/** Escopo de uma trilha nova: global para o dono; campanha do co-mestre para ele. */
function trackScope(): { campaignIds: string[]; global: boolean } {
  const scope = getTenantScope();
  if (!scope || scope.campaignIds === null) return { campaignIds: [], global: true };
  return { campaignIds: scope.campaignIds.slice(0, 1), global: false };
}

export default function JukeboxPanel({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation('admin');
  const [tracks, setTracks] = useState<JukeboxTrack[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [linkInput, setLinkInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [isMediaSelectorOpen, setIsMediaSelectorOpen] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const ytApiReady = useRef(false);
  const { showAlert, showConfirm, modal } = useModal();
  const toast = useToast();

  const currentTrack = currentIndex >= 0 && currentIndex < tracks.length ? tracks[currentIndex] : null;

  /* ── Firestore listener ──────────────────────────────── */
  useEffect(() => {
    // Trilhas da pasta: do dono valem para todas as missões (global); co-mestre vê
    // as globais e as das campanhas dele.
    return subscribeScoped('jukeboxTracks', 'list', [], (docs) => {
      const data = docs.map((d) => ({ id: d.id, ...d.data() } as JukeboxTrack));
      setTracks(data.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
    }, (err) => console.warn('[JukeboxPanel] tracks listener error:', err));
  }, []);

  /* ── YouTube IFrame API ──────────────────────────────── */
  useEffect(() => {
    if ((window as any).YT && (window as any).YT.Player) {
      ytApiReady.current = true;
      return;
    }
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
    (window as any).onYouTubeIframeAPIReady = () => {
      ytApiReady.current = true;
    };
  }, []);

  /* ── Advance to next track ───────────────────────────── */
  const advanceTrack = useCallback(() => {
    if (isLooping && currentIndex >= 0) {
      // replay same
      const track = tracks[currentIndex];
      if (track.type === 'youtube' && ytPlayerRef.current) {
        ytPlayerRef.current.seekTo(0);
        ytPlayerRef.current.playVideo();
      } else if (track.type === 'audio' && audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play();
      }
      return;
    }
    const next = currentIndex + 1;
    if (next < tracks.length) {
      playTrackAtIndex(next);
    } else {
      setIsPlaying(false);
      setCurrentIndex(-1);
      destroyYtPlayer();
    }
  }, [isLooping, currentIndex, tracks]);

  /* ── Destroy YT player ───────────────────────────────── */
  const destroyYtPlayer = useCallback(() => {
    try { ytPlayerRef.current?.destroy(); } catch {}
    ytPlayerRef.current = null;
  }, []);

  /* ── Play a track at index ───────────────────────────── */
  const playTrackAtIndex = useCallback((idx: number) => {
    if (idx < 0 || idx >= tracks.length) return;
    const track = tracks[idx];
    setCurrentIndex(idx);
    setIsPlaying(true);

    // Stop audio element
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }

    if (track.type === 'youtube') {
      const videoId = extractYoutubeId(track.url);
      if (!videoId) return;

      // Destroy previous player
      destroyYtPlayer();

      const waitForApi = () => {
        if (!ytApiReady.current || !ytContainerRef.current) {
          setTimeout(waitForApi, 200);
          return;
        }
        ytPlayerRef.current = new (window as any).YT.Player(ytContainerRef.current, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: { autoplay: 1, controls: 1, rel: 0, modestbranding: 1 },
          events: {
            onStateChange: (e: any) => {
              if (e.data === (window as any).YT.PlayerState.ENDED) {
                advanceTrack();
              }
            },
          },
        });
      };
      waitForApi();
    } else {
      destroyYtPlayer();
      if (audioRef.current) {
        audioRef.current.src = track.url;
        audioRef.current.play().catch(console.error);
      }
    }
  }, [tracks, destroyYtPlayer, advanceTrack]);

  /* ── Audio ended handler ─────────────────────────────── */
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const handler = () => advanceTrack();
    el.addEventListener('ended', handler);
    return () => el.removeEventListener('ended', handler);
  }, [advanceTrack]);

  /* ── Add YouTube link ────────────────────────────────── */
  const handleAddLink = async () => {
    const url = linkInput.trim();
    if (!url) return;
    if (!isYoutubeUrl(url)) {
      await showAlert(t('jukebox.invalidUrl'), t('jukebox.invalidUrlBody'));
      return;
    }
    const title = titleInput.trim() || `YouTube — ${extractYoutubeId(url)}`;
    const maxOrder = tracks.length > 0 ? Math.max(...tracks.map(t => t.order)) + 1 : 0;
    await addDoc(wsCollection('jukeboxTracks'), {
      ...trackScope(),
      type: 'youtube',
      title,
      url,
      order: maxOrder,
      createdAt: serverTimestamp(),
    });
    setLinkInput('');
    setTitleInput('');
  };

  /* ── Media Selector handler ──────────────────────────── */
  const handleMediaSelect = async (asset: MediaAsset) => {
    try {
      const maxOrder = tracks.length > 0 ? Math.max(...tracks.map(t => t.order)) + 1 : 0;
      await addDoc(wsCollection('jukeboxTracks'), {
        ...trackScope(),
        type: 'audio',
        title: titleInput.trim() || asset.metadata.title || asset.filename,
        url: asset.url,
        storagePath: asset.storagePath,
        order: maxOrder,
        createdAt: serverTimestamp(),
      });
      setTitleInput('');
    } catch (err) {
      console.error(err);
      await showAlert(t('common.error'), t('jukebox.addFail'));
    }
  };

  /* ── Delete track ────────────────────────────────────── */
  const handleDelete = async (track: JukeboxTrack) => {
    const ok = await showConfirm(t('jukebox.removeTitle'), t('jukebox.removeBody', { title: track.title }), t('jukebox.removeAction'));
    if (!ok) return;
    // Documento primeiro: se falhar, a faixa continua listada e tocando.
    try {
      await deleteDoc(wsDoc('jukeboxTracks', track.id));
    } catch (err) {
      console.error(err);
      toast.error(t('jukebox.removeFail'));
      return;
    }
    if (track.storagePath) {
      try {
        await deleteObject(ref(storage, track.storagePath));
      } catch (err) {
        console.error(err);
        toast.error(t('jukebox.removeOrphan', { path: track.storagePath }));
      }
    }
    if (currentTrack?.id === track.id) {
      setCurrentIndex(-1);
      setIsPlaying(false);
      destroyYtPlayer();
      if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ''; }
    }
  };

  /* ── Reorder ─────────────────────────────────────────── */
  const moveTrack = async (idx: number, dir: -1 | 1) => {
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= tracks.length) return;
    const batch = writeBatch(db);
    batch.update(wsDoc('jukeboxTracks', tracks[idx].id), { order: tracks[swapIdx].order });
    batch.update(wsDoc('jukeboxTracks', tracks[swapIdx].id), { order: tracks[idx].order });
    await batch.commit();
  };

  /* ── Stop playback ───────────────────────────────────── */
  const stopPlayback = () => {
    setIsPlaying(false);
    setCurrentIndex(-1);
    destroyYtPlayer();
    if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ''; }
  };

  /* ── Ampliar faixa: pausa a pré-escuta local para não somar dois sons ── */
  const { openAsset, lightbox } = useAssetLightbox();
  const openTrack = (id: string) => {
    if (isPlaying) {
      if (currentTrack?.type === 'youtube') ytPlayerRef.current?.pauseVideo?.();
      else audioRef.current?.pause();
      setIsPlaying(false);
    }
    openAsset(
      tracks.map((tr) => trackPreview(tr, tr.type === 'youtube' ? 'YouTube' : t('jukebox.localAudio'))),
      id
    );
  };

  /* ── Pause / Resume ──────────────────────────────────── */
  const togglePause = () => {
    if (!currentTrack) return;
    if (currentTrack.type === 'youtube' && ytPlayerRef.current) {
      if (isPlaying) ytPlayerRef.current.pauseVideo(); else ytPlayerRef.current.playVideo();
    } else if (audioRef.current) {
      if (isPlaying) audioRef.current.pause(); else audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const statusLabel = !currentTrack ? t('jukebox.stopped') : isLooping ? t('jukebox.looping') : isPlaying ? t('jukebox.playing') : t('jukebox.paused');

  /* ── Render ──────────────────────────────────────────── */
  return (
    <section className="space-y-6">
      {modal}
      {lightbox}
      <audio ref={audioRef} preload="auto" className="hidden" />

      <MediaSelectorModal 
        isOpen={isMediaSelectorOpen}
        onClose={() => setIsMediaSelectorOpen(false)}
        onSelect={handleMediaSelect}
        title={t('jukebox.selectAudio')}
        allowedTypes={['audio']}
      />

      {/* Header */}
      {!embedded ? (
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="w-1.5 h-7 rounded-inset bg-primary animate-led" />
          <h2 className="font-black uppercase tracking-wider text-lg text-bone">{t('jukebox.title')}</h2>
          <span className="text-[10px] font-bold text-ash-500 tracking-wider uppercase">{t('jukebox.trackCount', { n: tracks.length })}</span>
        </div>
        <div className={`flex items-center gap-3 px-4 py-1.5 text-[10px] font-black uppercase tracking-wider rounded-sm ${
          isPlaying ? 'text-primary bg-primary/5' :
          isLooping ? 'text-amber-400 bg-amber-500/5' :
          'text-ash-500'
        }`}>
          <span className={`lmb-led ${isPlaying ? 'text-primary animate-led' : 'text-ash-700'}`} aria-hidden />
          {statusLabel}
        </div>
      </div>
      ) : (
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-display font-bold text-ash-500 tracking-wider uppercase">{t('jukebox.trackCount', { n: tracks.length })}</span>
        <div className={`flex items-center gap-3 px-4 py-1.5 text-[10px] font-display font-bold uppercase tracking-wider rounded-sm ${
          isPlaying ? 'text-primary bg-primary/5' :
          isLooping ? 'text-amber-400 bg-amber-500/5' :
          'text-ash-500 bg-accent-10'
        }`}>
          <span className={`lmb-led ${isPlaying ? 'text-primary animate-led' : 'text-ash-700'}`} aria-hidden />
          {statusLabel}
        </div>
      </div>
      )}

      {/* Player Area */}
      <div className="bg-seam rounded-card overflow-hidden machined-edge relative">
        <div className="p-4 sm:p-6 border-b-4 border-seam bg-black/40 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4 min-w-0">
            <div className="p-2 bg-primary/10 rounded-sm">
               <MIcon name="music_note" className="text-primary text-xl" />
            </div>
            <div className="min-w-0">
              <p className="break-words font-black text-sm tracking-tight text-bone uppercase group-hover:text-primary transition-colors">
                {currentTrack ? currentTrack.title : t('jukebox.waiting')}
              </p>
              <p className="text-[10px] font-black uppercase text-ash-500 tracking-wider mt-1">
                {currentTrack ? (currentTrack.type === 'youtube' ? t('jukebox.youtubeStream') : t('jukebox.localStream')) : '---'}
              </p>
            </div>
          </div>
          {/* Transport Controls */}
          <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-4 [&>button]:w-full sm:[&>button]:w-12">
            <button onClick={togglePause} disabled={!currentTrack}
              className="w-12 h-12 rounded-sm flex items-center justify-center text-primary hover:bg-primary hover:text-black transition disabled:opacity-10 active:translate-y-px shadow-lg bg-accent-10">
              <MIcon name={isPlaying ? 'pause' : 'play_arrow'} className="text-2xl" fill />
            </button>
            <button onClick={stopPlayback} disabled={!currentTrack}
              className="w-12 h-12 rounded-sm flex items-center justify-center text-red-500 hover:bg-red-500 hover:text-bone transition disabled:opacity-10 active:translate-y-px shadow-lg bg-red-500/10">
              <MIcon name="stop" className="text-2xl" fill />
            </button>
            <button onClick={() => setIsLooping(!isLooping)}
              className={`w-12 h-12 rounded-sm flex items-center justify-center transition active:translate-y-px ${
                isLooping ? 'text-amber-400 bg-amber-500/10 shadow-[0_0_10px_rgba(245,158,11,0.3)]' : 'text-ash-700 hover:text-amber-400 hover:bg-accent-10'
              }`} title={t('jukebox.loopTitle')}>
              <MIcon name="repeat_one" className="text-2xl" />
            </button>
          </div>
        </div>

        {/* YouTube / Audio display */}
        <div className="relative bg-black" style={{ minHeight: currentTrack?.type === 'youtube' ? 360 : 120 }}>
          <div className="noise-overlay" /><div className="scanlines" />
          {currentTrack?.type === 'youtube' ? (
            <div ref={ytContainerRef} className="w-full relative z-10" style={{ height: 360 }} />
          ) : currentTrack?.type === 'audio' ? (
            <div className="flex items-center justify-center h-32 gap-3 relative z-10">
              {Array.from({ length: 32 }).map((_, i) => (
                <div key={i} className={`w-1.5 rounded-full transition-[height,color,background-color,border-color,opacity,transform,box-shadow] duration-150 ${isPlaying ? 'bg-primary shadow-[0_0_8px_rgba(255,140,0,0.4)]' : 'bg-ash-900'}`}
                  style={{ height: isPlaying ? `${15 + Math.random() * 60}px` : '10px', animationDelay: `${i * 40}ms` }} />
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center h-32 text-ash-800 text-[11px] font-black uppercase tracking-[0.12em] relative z-10">
              {t('jukebox.selectTrack')}
            </div>
          )}
        </div>
      </div>

      {/* Add Track Form */}
      <div className="bg-seam p-6 rounded-card shadow-panel space-y-4">
        <div className="flex items-center gap-3 mb-2">
          <MIcon name="add_circle" className="text-ash-700 text-lg" />
          <p className="font-black text-[10px] uppercase tracking-wider text-ash-500">{t('jukebox.inject')}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
           <input type="text" placeholder={t('jukebox.titlePlaceholder')} value={titleInput}
             onChange={(e) => setTitleInput(e.target.value)}
             className="w-full bg-black/60 text-[10px] font-black uppercase tracking-wider text-bone px-4 py-3 outline-none rounded-sm placeholder:text-ash-800 transition focus:bg-accent-10" />
           <div className="flex gap-2">
             <input type="text" placeholder={t('jukebox.urlPlaceholder')} value={linkInput}
               onChange={(e) => setLinkInput(e.target.value)}
               onKeyDown={(e) => e.key === 'Enter' && handleAddLink()}
               className="min-w-0 flex-1 bg-black/60 text-[10px] font-black uppercase tracking-wider text-bone px-4 py-3 outline-none rounded-sm placeholder:text-ash-800 transition focus:bg-red-500/10" />
             <button onClick={handleAddLink}
               className="shrink-0 px-4 sm:px-6 py-3 bg-red-950/20 text-red-500 text-[10px] font-black tracking-wider hover:bg-red-500 hover:text-bone transition rounded-sm active:translate-y-px">
               YOUTUBE
             </button>
           </div>
        </div>

        <div className="flex items-center gap-4 pt-2">
          <div className="h-px flex-1 bg-white/5" />
          <span className="text-[10px] font-black text-ash-700 uppercase tracking-wider">{t('jukebox.or')}</span>
          <div className="h-px flex-1 bg-white/5" />
        </div>

        <div className="flex justify-center">
          <button onClick={() => setIsMediaSelectorOpen(true)}
            className="flex items-center gap-3 px-10 py-3.5 bg-primary/10 text-primary text-[10px] font-black tracking-wider hover:bg-primary/20 transition rounded-sm active:translate-y-px glow-orange">
            <MIcon name="perm_media" className="text-sm" />
            {t('jukebox.addFromLibrary')}
          </button>
        </div>
      </div>

      {/* Playlist */}
      <div className="space-y-4">
        <div className="flex items-center gap-3 mb-2 px-2">
          <MIcon name="playlist_play" className="text-ash-700 text-lg" />
          <p className="font-black text-[10px] uppercase tracking-wider text-ash-500">{t('jukebox.playlist')}</p>
        </div>

        {tracks.length === 0 ? (
          <div className="bg-black/20 p-24 text-center rounded-panel">
            <p className="text-ash-500 font-black text-[12px] uppercase tracking-[0.12em]">{t('jukebox.empty')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {tracks.map((track, idx) => {
              const isActive = currentTrack?.id === track.id;
              return (
                <div key={track.id} className={`bg-seam p-4 flex items-center justify-between rounded-card shadow-lg transition group ${
                  isActive ? 'bg-primary/5 shadow-[0_0_20px_rgba(255,140,0,0.1)]' : ''
                }`}>
                  <div className="flex items-center gap-5 min-w-0 flex-1">
                    <span className={`font-black text-[11px] w-8 text-right font-mono ${isActive ? 'text-primary' : 'text-ash-800'}`}>
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <button onClick={() => playTrackAtIndex(idx)}
                      className={`w-10 h-10 rounded-sm flex items-center justify-center transition active:translate-y-px ${
                        isActive ? 'bg-primary text-black' : 'bg-black text-ash-500 hover:text-bone'
                      }`}>
                      <MIcon name={isActive && isPlaying ? 'equalizer' : 'play_arrow'} className="text-xl" fill />
                    </button>
                    <AssetThumb
                      preview={trackPreview(track, track.type === 'youtube' ? 'YouTube' : t('jukebox.localAudio'))}
                      size="md"
                      onOpen={() => openTrack(track.id)}
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`font-black text-sm tracking-tight truncate uppercase ${isActive ? 'text-bone' : 'text-ash-500 group-hover:text-ash-300'}`}>
                        {track.title}
                      </p>
                      <div className="flex items-center gap-3 mt-1">
                         <span className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-sm ${
                           track.type === 'youtube' ? 'text-red-500/60 bg-red-500/10' : 'text-phosphor-500/60'
                         }`}>
                           {track.type === 'youtube' ? 'YOUTUBE' : t('jukebox.localAudio')}
                         </span>
                         {isActive && isPlaying && (
                           <div className="flex gap-0.5">
                             {[1,2,3,4].map(i => <div key={i} className="w-1 h-2.5 bg-primary animate-led rounded-full" style={{ animationDelay: `${i * 100}ms` }} />)}
                           </div>
                         )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex flex-col gap-1">
                       <button onClick={() => moveTrack(idx, -1)} disabled={idx === 0}
                         className=" text-ash-800 hover:text-primary text-lg disabled:opacity-5 transition"><MIcon name="keyboard_arrow_up" /></button>
                       <button onClick={() => moveTrack(idx, 1)} disabled={idx === tracks.length - 1}
                         className=" text-ash-800 hover:text-primary text-lg disabled:opacity-5 transition"><MIcon name="keyboard_arrow_down" /></button>
                    </div>
                    <button onClick={() => handleDelete(track)}
                      className="w-10 h-10 bg-black/40 flex items-center justify-center text-ash-800 hover:text-red-500 transition rounded-sm group/del ml-2 hover:bg-red-500/10">
                      <MIcon name="delete" className="text-lg" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer / Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-black/40 rounded-card px-4 sm:px-8 py-4 shadow-inner">
        <div className="flex items-center gap-4">
           <div className="w-1.5 h-1.5 rounded-full bg-ash-800" />
           <span className="text-[10px] font-black uppercase tracking-[0.1em] text-ash-700">
             {t('jukebox.currentTrack')} {currentIndex >= 0 ? `${currentIndex + 1} / ${tracks.length}` : t('jukebox.inactive')}
           </span>
        </div>
        <div className="flex items-center gap-6">
          {isLooping && (
            <div className="flex items-center gap-2 text-amber-500/60">
               <MIcon name="sync" className="text-sm animate-spin-slow" />
               <span className="text-[10px] font-black uppercase tracking-wider">{t('jukebox.redundancy')}</span>
            </div>
          )}
          <span className={`text-[10px] font-black uppercase tracking-[0.1em] ${isPlaying ? 'text-primary' : 'text-ash-800'}`}>
            {t('jukebox.state')} {statusLabel}
          </span>
        </div>
      </div>
    </section>
  );
}
