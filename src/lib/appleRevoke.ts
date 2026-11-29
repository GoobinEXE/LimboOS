import { revokeAccessToken, type User } from 'firebase/auth';
import { auth, useEmulators } from './firebase';

/** Token da Apple obtido na reautenticação, usado para revogar o acesso na exclusão. */
export type AppleRevocationToken =
  | { type: 'ACCESS_TOKEN'; token: string }
  | { type: 'CODE'; token: string };

/**
 * Revoga o vínculo do Sign in with Apple antes de apagar a conta (exigência da Apple
 * para apps com login Apple e exclusão de conta). O Firebase troca o token com a Apple
 * usando a chave configurada no provedor Apple do console. Falha não impede a exclusão.
 */
export async function revokeAppleToken(user: User, revocation: AppleRevocationToken | null): Promise<boolean> {
  if (!revocation || useEmulators) return false;
  try {
    if (revocation.type === 'ACCESS_TOKEN') {
      await revokeAccessToken(auth, revocation.token);
      return true;
    }
    // O SDK web só revoga access token; o código de autorização do iOS vai pela API REST.
    const idToken = await user.getIdToken();
    const apiKey = auth.app.options.apiKey;
    const res = await fetch(`https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${encodeURIComponent(apiKey ?? '')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providerId: 'apple.com', tokenType: 'CODE', token: revocation.token, idToken }),
    });
    if (!res.ok) throw new Error(`revokeToken ${res.status}`);
    return true;
  } catch (err) {
    console.warn('[Auth] Revogação do login Apple falhou:', err);
    return false;
  }
}
