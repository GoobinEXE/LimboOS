import { useCallback, useEffect, useRef, useState } from 'react';

const PAGE = 60;

/**
 * Entrega a lista em partes conforme a rolagem chega ao fim, para uma biblioteca
 * de centenas de arquivos não montar todas as capas de uma vez. `resetKey` muda
 * com busca, filtro ou pasta e volta à primeira parte. Ponha `sentinelRef` num
 * elemento vazio depois do último item.
 */
export function useProgressiveList<T>(items: T[], resetKey: string) {
  const [state, setState] = useState({ key: resetKey, limit: PAGE });
  const limit = state.key === resetKey ? state.limit : PAGE;
  const hasMore = items.length > limit;
  const observer = useRef<IntersectionObserver | null>(null);

  const sentinelRef = useCallback(
    (el: HTMLElement | null) => {
      observer.current?.disconnect();
      observer.current = null;
      if (!el || !hasMore) return;
      // A cada parte o ref muda e observa de novo: se o fim ainda estiver à vista, carrega a próxima
      observer.current = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) setState({ key: resetKey, limit: limit + PAGE });
        },
        { rootMargin: '600px 0px' },
      );
      observer.current.observe(el);
    },
    [hasMore, limit, resetKey],
  );
  useEffect(() => () => observer.current?.disconnect(), []);

  return { visible: hasMore ? items.slice(0, limit) : items, sentinelRef };
}
