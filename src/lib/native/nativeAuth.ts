import {
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  type AuthCredential,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase';

/**
 * Login Google/Apple dentro do app nativo.
 *
 * signInWithPopup não funciona no WebView. O plugin abre a folha nativa do provedor
 * (com skipNativeAuth no capacitor.config.ts), devolve o idToken, e a sessão é criada
 * no SDK web com signInWithCredential. Assim onAuthStateChanged continua sendo a
 * fonte única da sessão (usePlayerAuth).
 */
export type NativeProvider = 'google' | 'apple';

/** Erro com `code` no formato do SDK web, para reaproveitar o mapeamento de profile.ts. */
function authError(code: string, message: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

function isCancellation(err: unknown): boolean {
  const message = (err as Error)?.message ?? '';
  const code = String((err as { code?: unknown })?.code ?? '');
  return /cancel/i.test(message) || /cancel/i.test(code) || code === '1001' || code === '12501';
}

/** Credencial do provedor e, no login com Apple, o token que permite revogar o acesso. */
export interface NativeProviderResult {
  credential: AuthCredential;
  /** Código de autorização da Apple (só no iOS). */
  appleAuthorizationCode?: string;
  /** Token de acesso da Apple (fluxo web do plugin, no Android). */
  appleAccessToken?: string;
}

/** Abre a folha nativa do provedor e devolve a credencial, sem criar sessão. */
export async function getNativeProviderResult(provider: NativeProvider): Promise<NativeProviderResult> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');

  try {
    if (provider === 'google') {
      const result = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
      const idToken = result.credential?.idToken;
      const accessToken = result.credential?.accessToken;
      if (!idToken && !accessToken) {
        throw authError('auth/missing-credential', 'Google não retornou credencial.');
      }
      return { credential: GoogleAuthProvider.credential(idToken ?? null, accessToken ?? null) };
    }

    const result = await FirebaseAuthentication.signInWithApple({ skipNativeAuth: true });
    const idToken = result.credential?.idToken;
    if (!idToken) {
      throw authError('auth/missing-credential', 'Apple não retornou credencial.');
    }
    return {
      credential: new OAuthProvider('apple.com').credential({
        idToken,
        rawNonce: result.credential?.nonce,
      }),
      appleAuthorizationCode: result.credential?.authorizationCode || undefined,
      appleAccessToken: result.credential?.accessToken || undefined,
    };
  } catch (err) {
    if (isCancellation(err)) {
      throw authError('auth/popup-closed-by-user', 'Login cancelado.');
    }
    throw err;
  }
}

export async function getNativeProviderCredential(provider: NativeProvider): Promise<AuthCredential> {
  return (await getNativeProviderResult(provider)).credential;
}

export async function signInWithNativeProvider(provider: NativeProvider): Promise<User> {
  const credential = await getNativeProviderCredential(provider);
  return (await signInWithCredential(auth, credential)).user;
}

/** Limpa a conta Google/Apple lembrada pelo SDK nativo. Falha silenciosa. */
export async function signOutNativeProviders(): Promise<void> {
  try {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    await FirebaseAuthentication.signOut();
  } catch {
    // Sem sessão nativa ativa (login por email/senha).
  }
}
