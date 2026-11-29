import { callFunction } from './functions';

export type DataExportResult =
  | { ok: true; method: 'download' | 'share' }
  | { ok: false; error: 'cooldown' | 'unsupported' | 'cancelled' | 'unknown' };

function fileName(now = new Date()): string {
  return `limboos-meus-dados-${now.toISOString().slice(0, 10)}.json`;
}

/**
 * Pede a exportação à Function exportMyData e entrega o JSON: download no navegador,
 * folha de compartilhamento no app nativo (onde o WebView não baixa arquivos).
 */
export async function downloadMyData(): Promise<DataExportResult> {
  let data: unknown;
  try {
    data = await callFunction('exportMyData', {});
  } catch (err) {
    const reason = (err as { details?: { reason?: string } }).details?.reason;
    return { ok: false, error: reason === 'export-cooldown' ? 'cooldown' : 'unknown' };
  }

  const json = JSON.stringify(data, null, 2);
  const name = fileName();
  const file = new File([json], name, { type: 'application/json' });

  const { isNative } = await import('./native/platform');
  if (isNative()) {
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return { ok: true, method: 'share' };
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return { ok: false, error: 'cancelled' };
        return { ok: false, error: 'unsupported' };
      }
    }
    return { ok: false, error: 'unsupported' };
  }

  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { ok: true, method: 'download' };
}
