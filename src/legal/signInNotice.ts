/**
 * Recado de uma tela para o login que vem depois dela (ex.: credenciais atualizadas,
 * entre com o e-mail novo). Fica em sessionStorage para sobreviver ao logout.
 */
const KEY = 'limboos.signInNotice';

export interface SignInNotice {
  /** credentialsUpdated: conta antiga confirmou o e-mail novo; accountsMerged: duas contas viraram uma. */
  kind: 'credentialsUpdated' | 'accountsMerged';
  email: string;
}

export function setSignInNotice(notice: SignInNotice): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(notice));
  } catch {
    // sem storage: o login abre sem o recado
  }
}

export function takeSignInNotice(): SignInNotice | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const parsed = JSON.parse(raw) as SignInNotice;
    return parsed?.kind === 'credentialsUpdated' || parsed?.kind === 'accountsMerged' ? parsed : null;
  } catch {
    return null;
  }
}
