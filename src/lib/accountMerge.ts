import { deleteApp, getApp, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  OAuthProvider,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  inMemoryPersistence,
  initializeAuth,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  type Auth,
} from 'firebase/auth';
import { auth, emulatorHost, emulatorPorts, useEmulators } from './firebase';
import { isNative } from './native/platform';

/**
 * Login na OUTRA conta da pessoa, sem mexer na sessão atual: uma instância separada do
 * Firebase, só em memória, entra na conta, devolve o ID token (prova de posse para a
 * Function mergeAccounts) e é descartada.
 */
export type OtherAccountMethod =
  | { kind: 'google' }
  | { kind: 'apple' }
  | { kind: 'password'; email: string; password: string };

let counter = 0;

function createIsolatedAuth(): { auth: Auth; dispose: () => Promise<void> } {
  counter += 1;
  const app = initializeApp(getApp().options, `account-merge-${counter}`);
  const isolated = initializeAuth(app, {
    persistence: inMemoryPersistence,
    ...(isNative() ? {} : { popupRedirectResolver: browserPopupRedirectResolver }),
  });
  if (useEmulators) {
    connectAuthEmulator(isolated, `http://${emulatorHost}:${emulatorPorts.auth}`, { disableWarnings: true });
  }
  isolated.languageCode = auth.languageCode;
  return { auth: isolated, dispose: () => deleteApp(app) };
}

/** Entra na outra conta e devolve o ID token dela (válido por 1 hora). */
export async function signInToOtherAccount(method: OtherAccountMethod): Promise<string> {
  const { auth: isolated, dispose } = createIsolatedAuth();
  try {
    if (method.kind === 'password') {
      const { user } = await signInWithEmailAndPassword(isolated, method.email.trim().toLowerCase(), method.password);
      return await user.getIdToken();
    }
    if (isNative()) {
      const { getNativeProviderCredential } = await import('./native/nativeAuth');
      const credential = await getNativeProviderCredential(method.kind);
      const { user } = await signInWithCredential(isolated, credential);
      return await user.getIdToken();
    }
    const provider = method.kind === 'google' ? new GoogleAuthProvider() : new OAuthProvider('apple.com');
    if (method.kind === 'google') (provider as GoogleAuthProvider).setCustomParameters({ prompt: 'select_account' });
    const { user } = await signInWithPopup(isolated, provider);
    return await user.getIdToken();
  } finally {
    await dispose().catch(() => undefined);
  }
}

export interface MergePreview {
  email: string | null;
  providers: string[];
  characters: string[];
  tables: number;
  ownsWorkspace: boolean;
}

export interface MergeResult {
  characters: number;
  tables: number;
  email: string | null;
  linked: string[];
  warnings: string[];
}

export async function previewMerge(sourceIdToken: string): Promise<MergePreview> {
  const { callFunction } = await import('./functions');
  return callFunction<{ sourceIdToken: string }, MergePreview>('mergeAccounts', { sourceIdToken });
}

/**
 * Junta a outra conta nesta. Quando o e-mail de login muda (conta antiga que herdou o
 * e-mail da outra), o Firebase encerra as sessões: o login abre com o e-mail novo e um
 * recado. Sem troca de e-mail, a sessão atual só recarrega os provedores.
 */
export async function confirmMerge(sourceIdToken: string): Promise<MergeResult> {
  const { callFunction } = await import('./functions');
  const result = await callFunction<{ sourceIdToken: string; confirm: true }, MergeResult>('mergeAccounts', {
    sourceIdToken,
    confirm: true,
  });
  if (result.email) {
    const [{ setSignInNotice }, { logout }] = await Promise.all([import('../legal/signInNotice'), import('../store/profile')]);
    setSignInNotice({ kind: 'accountsMerged', email: result.email });
    await logout().catch(() => undefined);
    return result;
  }
  const user = auth.currentUser;
  if (user) {
    await user.reload().catch(() => undefined);
    await user.getIdToken(true).catch(() => undefined);
  }
  return result;
}
