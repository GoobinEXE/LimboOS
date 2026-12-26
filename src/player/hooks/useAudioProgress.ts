import { useCallback, useEffect, useState } from 'react';
import { audioEngine } from '../../services/AudioEngine';
import type { WalkmanStatus } from '../../types/player';

const TICK_MS = 250;
/** Teto de espera pelos metadados com o áudio parado. */
const METADATA_TICKS = 40;

interface AudioProgress {
  current: number;
  duration: number;
}

/**
 * Posição e duração do áudio carregado. Só repete a leitura enquanto toca; parado, lê até os
 * metadados chegarem. O `audioEngine` guarda um único ouvinte de metadados (o do playback),
 * por isso a espera é por consulta.
 */
export function useAudioProgress(trackId: string | undefined, status: WalkmanStatus) {
  const [progress, setProgress] = useState<AudioProgress>({ current: 0, duration: 0 });

  const refresh = useCallback(() => {
    const current = audioEngine.getCurrentTime();
    const raw = audioEngine.getDuration();
    const duration = Number.isFinite(raw) ? raw : 0;
    setProgress((prev) => (prev.current === current && prev.duration === duration ? prev : { current, duration }));
    return duration;
  }, []);

  useEffect(() => {
    let ticks = 0;
    refresh();
    // A primeira repetição cobre o que só assenta depois: o fade da pausa, a volta ao início e a
    // troca de faixa, carregada por um efeito do provider que roda depois deste.
    const timer = window.setInterval(() => {
      ticks += 1;
      const duration = refresh();
      if (status !== 'PLAYING' && (duration > 0 || ticks >= METADATA_TICKS)) window.clearInterval(timer);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [trackId, status, refresh]);

  return { ...progress, refresh };
}
