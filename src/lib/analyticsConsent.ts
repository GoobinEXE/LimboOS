/**
 * Consentimento das métricas de uso (Google Analytics), guardado por aparelho.
 *
 * Sem resposta, o GA não carrega: nenhum cookie `_ga`, nenhum evento. Conta marcada
 * como menor de idade (ano de nascimento no cadastro) nunca liga as métricas, mesmo
 * com aceite anterior no mesmo aparelho. A escolha muda em Perfil → Conta e segurança.
 */
export type AnalyticsConsent = 'granted' | 'denied';

const KEY = 'limboos.analyticsConsent';
const listeners = new Set<() => void>();
let minorAccount = false;

function read(): AnalyticsConsent | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null;
  }
}

let current: AnalyticsConsent | null = typeof window === 'undefined' ? null : read();

function emit() {
  listeners.forEach((fn) => fn());
}

/** Resposta salva neste aparelho (null = ainda não respondeu). */
export function getAnalyticsConsent(): AnalyticsConsent | null {
  return current;
}

export function setAnalyticsConsent(value: AnalyticsConsent): void {
  current = value;
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // sem storage: a escolha vale só nesta sessão
  }
  emit();
}

/** A conta logada é de menor de 18 anos: métricas desligadas e aviso escondido. */
export function setMinorAccount(value: boolean): void {
  if (minorAccount === value) return;
  minorAccount = value;
  emit();
}

export function isMinorAccount(): boolean {
  return minorAccount;
}

/** O GA pode carregar e registrar eventos agora. */
export function analyticsAllowed(): boolean {
  return current === 'granted' && !minorAccount;
}

export function subscribeAnalyticsConsent(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
