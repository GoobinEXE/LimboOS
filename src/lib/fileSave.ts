import { isNative } from './native/platform';

export type SaveFileResult = 'downloaded' | 'shared' | 'cancelled';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Entrega um arquivo gerado no cliente. No navegador baixa pelo link `download`;
 * no app nativo, onde o WebView não baixa arquivos, grava no cache do app e abre
 * a folha de compartilhamento (Salvar em Arquivos, Drive, e-mail...).
 */
export async function saveFile(blob: Blob, filename: string): Promise<SaveFileResult> {
  if (isNative()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: await blobToBase64(blob),
      directory: Directory.Cache,
    });
    try {
      await Share.share({ title: filename, files: [uri] });
      return 'shared';
    } catch (err) {
      if (/cancel/i.test(String((err as Error)?.message ?? err))) return 'cancelled';
      throw err;
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

/** Atalho para texto (JSON, CSV, Markdown). */
export function saveTextFile(content: string, filename: string, mime: string): Promise<SaveFileResult> {
  return saveFile(new Blob([content], { type: mime }), filename);
}
