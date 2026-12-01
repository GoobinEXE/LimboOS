import { callFunction } from './functions';
import { saveTextFile } from './fileSave';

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

  try {
    const result = await saveTextFile(JSON.stringify(data, null, 2), fileName(), 'application/json');
    if (result === 'cancelled') return { ok: false, error: 'cancelled' };
    return { ok: true, method: result === 'shared' ? 'share' : 'download' };
  } catch {
    return { ok: false, error: 'unsupported' };
  }
}
