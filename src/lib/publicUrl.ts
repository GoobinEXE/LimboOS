import { WEBSITE_URL } from './appInfo';
import { isNative } from './native/platform';

/**
 * Origem pública dos links que saem do app (convites, vagas do Oráculo).
 * No app nativo `window.location.origin` é `capacitor://localhost` (iOS) ou
 * `https://localhost` (Android), endereços que só existem dentro do aparelho;
 * lá o link usa o site publicado.
 */
export function publicOrigin(): string {
  if (typeof window === 'undefined' || isNative()) {
    return ((import.meta.env.VITE_APP_URL as string | undefined) || WEBSITE_URL).replace(/\/$/, '');
  }
  return window.location.origin;
}
