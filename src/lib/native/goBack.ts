import { closeTopOverlay } from '../overlayStack';

/**
 * Voltar do sistema, comum ao botão do Android e ao gesto de borda do iOS: fecha o
 * overlay do topo ou volta uma entrada do histórico. Devolve `false` na raiz, onde o
 * Android fecha o app e o iOS não faz nada.
 */
export function goBackInApp(canGoBack: boolean): boolean {
  if (closeTopOverlay()) return true;
  if (!canGoBack) return false;
  window.history.back();
  return true;
}
