import { useEffect, useState } from 'react';

/** Relógio para rótulos e janelas de tempo ("há 2 min", presença) que vencem sem novo dado. */
export function useNow(intervalMs = 20_000, enabled = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, enabled]);
  return now;
}
