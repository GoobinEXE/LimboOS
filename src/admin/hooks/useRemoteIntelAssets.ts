import { useEffect, useMemo, useState } from 'react';
import { intelRegistry } from '../../data/intel_registry';
import { fetchAudioTapesByIds } from '../../store/firestore';
import type { MediaAsset } from '../../types/media';

/**
 * Mídias dos ids que não estão no catálogo embutido (intel do mestre), para dar
 * prévia real a inventários. O que não volta da busca foi apagado.
 */
export function useRemoteIntelAssets(ids: string[]): Record<string, MediaAsset> {
  const [assets, setAssets] = useState<Record<string, MediaAsset>>({});
  const missing = useMemo(
    () => [...new Set(ids)].filter((id) => !intelRegistry.get(id)).sort(),
    // chave estável: a lista só muda quando os ids mudam
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids.join('|')],
  );
  useEffect(() => {
    if (missing.length === 0) {
      setAssets({});
      return;
    }
    let cancelled = false;
    fetchAudioTapesByIds(missing)
      .then((results) => {
        if (cancelled) return;
        const next: Record<string, MediaAsset> = {};
        results.forEach((a) => {
          if (a?.id) next[a.id] = a as MediaAsset;
        });
        setAssets(next);
      })
      .catch((err) => console.error('Erro ao resolver intel remota', err));
    return () => {
      cancelled = true;
    };
  }, [missing]);
  return assets;
}
