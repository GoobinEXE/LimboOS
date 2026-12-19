import { isNative } from '../../lib/native/platform';

export function isAppVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

/**
 * Avisa quando o app some ou volta à tela. No nativo vale o estado do app
 * (`appStateChange`, como no PushService); no navegador, a visibilidade da aba.
 */
export function onAppVisibilityChange(listener: (visible: boolean) => void): () => void {
  if (!isNative()) {
    const onChange = () => listener(isAppVisible());
    const onPageHide = () => listener(false);
    document.addEventListener('visibilitychange', onChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onChange);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onChange);
    };
  }

  let removed = false;
  let remove: (() => Promise<void>) | null = null;
  void import('@capacitor/app')
    .then(({ App }) => App.addListener('appStateChange', ({ isActive }) => listener(isActive)))
    .then((handle) => {
      if (removed) void handle.remove();
      else remove = () => handle.remove();
    })
    .catch((err) => console.warn('[Native] estado do app:', err));
  return () => {
    removed = true;
    void remove?.();
  };
}
