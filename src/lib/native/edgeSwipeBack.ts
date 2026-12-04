import { haptic } from './haptics';
import { goBackInApp } from './goBack';

/**
 * Gesto de voltar do iOS: arrastar da borda esquerda. O gesto do próprio WKWebView
 * fica desligado porque só conhece o histórico e navegaria por baixo de um modal;
 * este usa a mesma regra do botão voltar do Android (goBack.ts).
 *
 * O toque só é capturado quando o arrasto fica claramente horizontal, então botões
 * e listas junto da borda seguem funcionando. Uma tela que precisa da borda para um
 * arrasto próprio marca um ancestral com `data-edge-swipe="off"`.
 */

const EDGE_PX = 24;
const CLAIM_PX = 10;
const COMMIT_PX = 72;
/** Arrasto curto e rápido também conta (px/ms). */
const FLICK_VELOCITY = 0.5;
const INDICATOR_PX = 40;

function createIndicator(): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.className = 'edge-swipe-indicator';
  el.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square"><path d="M15 5l-7 7 7 7"/></svg>';
  return el;
}

export function initEdgeSwipeBack(): void {
  const indicator = createIndicator();
  document.body.appendChild(indicator);

  let start: { id: number; x: number; y: number; at: number } | null = null;
  let claimed = false;
  let armed = false;

  const paint = (dx: number, y: number) => {
    const progress = Math.min(1, Math.max(0, dx / COMMIT_PX));
    indicator.style.transform = `translate3d(${progress * INDICATOR_PX - INDICATOR_PX}px, ${y}px, 0)`;
    indicator.style.opacity = String(progress);
  };

  const reset = () => {
    start = null;
    claimed = false;
    armed = false;
    indicator.removeAttribute('data-dragging');
    indicator.removeAttribute('data-armed');
    indicator.style.opacity = '0';
  };

  window.addEventListener(
    'touchstart',
    (event) => {
      reset();
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch || touch.clientX > EDGE_PX) return;
      if ((event.target as Element | null)?.closest?.('[data-edge-swipe="off"]')) return;
      start = { id: touch.identifier, x: touch.clientX, y: touch.clientY, at: event.timeStamp };
    },
    { capture: true, passive: true },
  );

  window.addEventListener(
    'touchmove',
    (event) => {
      if (!start) return;
      const touch = [...event.touches].find((item) => item.identifier === start?.id);
      if (!touch || event.touches.length !== 1) {
        reset();
        return;
      }
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (!claimed) {
        if (Math.abs(dy) > CLAIM_PX && Math.abs(dy) >= dx) {
          reset();
          return;
        }
        if (dx < CLAIM_PX) return;
        claimed = true;
        indicator.setAttribute('data-dragging', '');
      }
      // Capturado: nem a rolagem nem o swipe player↔perfil podem reagir ao mesmo arrasto.
      event.stopImmediatePropagation();
      if (event.cancelable) event.preventDefault();
      const nowArmed = dx >= COMMIT_PX;
      if (nowArmed !== armed) {
        armed = nowArmed;
        indicator.toggleAttribute('data-armed', armed);
        if (armed) haptic('light');
      }
      paint(dx, start.y);
    },
    { capture: true, passive: false },
  );

  window.addEventListener(
    'touchend',
    (event) => {
      if (!start || !claimed) {
        reset();
        return;
      }
      event.stopImmediatePropagation();
      if (event.cancelable) event.preventDefault();
      const touch = event.changedTouches[0];
      const dx = touch ? touch.clientX - start.x : 0;
      const velocity = dx / Math.max(1, event.timeStamp - start.at);
      const commit = dx >= COMMIT_PX || (dx >= COMMIT_PX / 2 && velocity >= FLICK_VELOCITY);
      reset();
      if (commit) goBackInApp(window.history.length > 1);
    },
    { capture: true, passive: false },
  );

  window.addEventListener('touchcancel', reset, { capture: true, passive: true });
}
