import { useEffect, useState, type RefObject } from 'react';

type Callback = (visible: boolean) => void;
const callbacks = new WeakMap<Element, Callback>();
let observer: IntersectionObserver | null = null;

/** Um observador para todas as capas: a biblioteca pode ter centenas na mesma página. */
function getObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null;
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting);
    },
    { rootMargin: '160px 0px' },
  );
  return observer;
}

/** Verdadeiro enquanto o elemento está na tela (ou quase). Painel oculto conta como fora. */
export function useInView(ref: RefObject<Element | null>, enabled = true): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const io = getObserver();
    if (!io) {
      setInView(true);
      return;
    }
    callbacks.set(el, setInView);
    io.observe(el);
    return () => {
      io.unobserve(el);
      callbacks.delete(el);
    };
  }, [ref, enabled]);
  return enabled && inView;
}
