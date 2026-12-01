import { isNative } from './native/platform';

/**
 * Área de transferência. No app nativo usa o plugin, porque a Clipboard API do
 * WebView depende de contexto seguro e de gesto do usuário de formas diferentes
 * no WKWebView e no WebView do Android.
 */
export async function copyText(text: string): Promise<void> {
  if (isNative()) {
    const { Clipboard } = await import('@capacitor/clipboard');
    await Clipboard.write({ string: text });
    return;
  }
  await navigator.clipboard.writeText(text);
}

/** Copia uma imagem PNG gerada num canvas. */
export async function copyPngImage(canvas: HTMLCanvasElement): Promise<void> {
  if (isNative()) {
    const { Clipboard } = await import('@capacitor/clipboard');
    await Clipboard.write({ image: canvas.toDataURL('image/png') });
    return;
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('canvas vazio');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}
