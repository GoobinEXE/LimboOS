import { useCallback, useEffect, useRef, useState } from 'react';
import { setUnsavedChanges } from '../lib/unsavedChanges';

export type AutosaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

interface AutosaveOptions {
  /** Identifica o rascunho no registro de alterações não salvas. */
  id: string;
  /** Valor gravado, vindo da assinatura. */
  value: string;
  save: (text: string) => Promise<void>;
  /** Pausa na digitação até gravar; null grava só ao sair do campo ou da tela. */
  delayMs?: number | null;
  /** Texto que não pode ser gravado (nome vazio) volta ao valor anterior. */
  isValid?: (text: string) => boolean;
}

/**
 * Campo de texto com gravação automática. Enquanto há rascunho, o valor remoto
 * não sobrescreve o que está sendo digitado, e sair da tela grava o que faltar.
 */
export function useAutosaveText({ id, value, save, delayMs = 900, isValid }: AutosaveOptions) {
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const draftRef = useRef<string | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const mountedRef = useRef(true);
  const latest = useRef({ value, save, isValid });
  latest.current = { value, save, isValid };
  const unsavedKey = `autosave:${id}`;

  const update = useCallback((next: string | null) => {
    draftRef.current = next;
    setDraft(next);
  }, []);

  const flush = useCallback(async () => {
    window.clearTimeout(timerRef.current);
    const text = draftRef.current;
    if (text === null) return;
    const { value: stored, save: persist, isValid: valid } = latest.current;
    if (text === stored || (valid && !valid(text))) {
      update(null);
      setStatus('idle');
      setUnsavedChanges(unsavedKey, false);
      return;
    }
    setStatus('saving');
    try {
      await persist(text);
      // Continuou digitando durante a gravação: o novo rascunho segue pendente.
      if (draftRef.current !== text) return;
      update(null);
      setStatus('saved');
      setUnsavedChanges(unsavedKey, false);
    } catch (err) {
      console.error('[useAutosaveText]', id, err);
      setStatus('error');
      // Sem a tela, não há mais rascunho para proteger.
      if (!mountedRef.current) setUnsavedChanges(unsavedKey, false);
    }
  }, [id, unsavedKey, update]);

  const onChange = useCallback(
    (text: string) => {
      update(text);
      setStatus('dirty');
      setUnsavedChanges(unsavedKey, true);
      window.clearTimeout(timerRef.current);
      if (delayMs !== null) timerRef.current = window.setTimeout(() => void flush(), delayMs);
    },
    [delayMs, flush, unsavedKey, update],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void flush();
    };
  }, [flush]);

  return { text: draft ?? value, status, onChange, flush };
}
