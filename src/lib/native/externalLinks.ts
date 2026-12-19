import { WEBSITE_URL } from '../appInfo';

/**
 * Links de nova aba e de outros sites no app nativo.
 *
 * O WebView não abre abas: no iOS o Capacitor manda `target="_blank"` para o
 * sistema, e um caminho relativo (`/termos`) vira `capacitor://localhost/termos`,
 * que não abre nada; no Android o link carrega por cima do app e perde o estado
 * da tela. Aqui esses links abrem no navegador do sistema dentro do app
 * (SFSafariViewController / Custom Tabs), com caminhos relativos apontando para o
 * site publicado. Links internos sem `_blank` seguem pelo roteador.
 */
/** Abre um endereço fora do app: navegador do sistema no nativo, aba nova na web. */
export async function openExternalUrl(url: string): Promise<void> {
  const { isNative } = await import('./platform');
  if (!isNative()) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url, presentationStyle: 'popover', toolbarColor: '#090A0C' });
}

export function initExternalLinks(): void {
  document.addEventListener(
    'click',
    (event) => {
      if (event.defaultPrevented || event.button !== 0) return;
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.hasAttribute('download')) return;

      const raw = anchor.getAttribute('href') ?? '';
      if (!raw || raw.startsWith('#')) return;

      let url: URL;
      try {
        url = new URL(raw, window.location.href);
      } catch {
        return;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:' && url.origin !== window.location.origin) return;

      const sameApp = url.origin === window.location.origin;
      if (sameApp && anchor.target !== '_blank') return;

      const target = sameApp ? new URL(`${url.pathname}${url.search}${url.hash}`, WEBSITE_URL) : url;
      event.preventDefault();
      void import('@capacitor/browser')
        .then(({ Browser }) => Browser.open({ url: target.href, presentationStyle: 'popover', toolbarColor: '#090A0C' }))
        .catch((err) => console.warn('[Native] link externo:', err));
    },
    true,
  );
}
