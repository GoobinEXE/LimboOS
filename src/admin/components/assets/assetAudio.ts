import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAdminPanelActive } from '../AdminTabPanel';

/**
 * Escuta rápida de fitas no console: um único elemento de áudio para o painel
 * inteiro, então tocar uma para a anterior. A fita para sozinha quando o controle
 * dela sai da tela (filtro, gaveta fechada, troca de seção), para nunca sobrar
 * som sem botão de parar.
 */

interface AudioState {
  url: string | null;
  status: 'idle' | 'loading' | 'playing' | 'error';
}

const IDLE: AudioState = { url: null, status: 'idle' };
let state: AudioState = IDLE;
let element: HTMLAudioElement | null = null;
const listeners = new Set<() => void>();
const mounted = new Map<string, number>();

function setState(next: AudioState) {
  state = next;
  for (const listener of listeners) listener();
}

function getElement(): HTMLAudioElement {
  if (element) return element;
  const el = new Audio();
  el.preload = 'none';
  el.addEventListener('playing', () => state.url && setState({ url: state.url, status: 'playing' }));
  el.addEventListener('waiting', () => state.url && setState({ url: state.url, status: 'loading' }));
  el.addEventListener('ended', () => setState(IDLE));
  // Pausa vinda de fora (tecla de mídia, chamada no celular); a de `stop` já zerou o estado
  el.addEventListener('pause', () => {
    if (state.url && !el.ended) setState(IDLE);
  });
  el.addEventListener('error', () => state.url && setState({ url: state.url, status: 'error' }));
  element = el;
  return el;
}

export function stopAssetAudio(url?: string): void {
  if (!state.url || (url && state.url !== url)) return;
  setState(IDLE);
  element?.pause();
}

function playAssetAudio(url: string): void {
  const el = getElement();
  setState({ url, status: 'loading' });
  el.src = url;
  el.play().catch((err: unknown) => {
    // Trocar de fita no meio do carregamento aborta a anterior
    if (err instanceof DOMException && err.name === 'AbortError') return;
    if (state.url === url) setState({ url, status: 'error' });
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const getSnapshot = () => state;

export interface AssetAudio {
  playing: boolean;
  loading: boolean;
  error: boolean;
  toggle: () => void;
}

export function useAssetAudio(url: string | undefined): AssetAudio {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const panelActive = useAdminPanelActive();
  const mine = Boolean(url) && current.url === url;

  useEffect(() => {
    if (!url || !panelActive) return;
    mounted.set(url, (mounted.get(url) ?? 0) + 1);
    return () => {
      const left = (mounted.get(url) ?? 1) - 1;
      if (left > 0) mounted.set(url, left);
      else mounted.delete(url);
      // Alternar lista e capa desmonta um controle e monta outro no mesmo commit
      window.setTimeout(() => {
        if (!mounted.has(url)) stopAssetAudio(url);
      }, 0);
    };
  }, [url, panelActive]);

  const toggle = useCallback(() => {
    if (!url) return;
    if (state.url === url && state.status !== 'error') stopAssetAudio(url);
    else playAssetAudio(url);
  }, [url]);

  return {
    playing: mine && current.status === 'playing',
    loading: mine && current.status === 'loading',
    error: mine && current.status === 'error',
    toggle,
  };
}
