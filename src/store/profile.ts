
import {
  createUserWithEmailAndPassword,
  deleteUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
  type ActionCodeSettings,
  signOut as firebaseSignOut,
  onAuthStateChanged as firebaseOnAuthStateChanged,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { doc, getDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import i18n from '../i18n';
import { updateLastLogin, waitForUserDoc } from './firestore';
import type { MasterAccount } from '../types/player';
import { isNative } from '../lib/native/platform';
import { firebaseAnalytics } from '../services/FirebaseAnalyticsService';
import { isNetworkError } from '../lib/connectivity';
import { WEBSITE_URL } from '../lib/appInfo';
import { PRIVACY_VERSION, TERMS_VERSION } from '../legal/legal';
import { beginSignupConsent, endSignupConsent } from '../legal/consentState';

function masterIdToEmail(masterId: string): string {
  const slug = masterId.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
  return `${slug}@limboos.local`;
}

export type LoginResult =
  | { ok: true;  account: MasterAccount }
  | { ok: false; error: 'wrong_password' | 'email_in_use' | 'invalid_email' | 'weak_password' | 'network' | 'rate_limited' | 'unknown'; message: string };

const PROFILE_NOT_FOUND_CODE = 'PROFILE_NOT_FOUND';
const PROFILE_TIMEOUT_CODE = 'PROFILE_TIMEOUT';

function isProfileProvisioningError(message: string): boolean {
  return message === PROFILE_NOT_FOUND_CODE
    || message === PROFILE_TIMEOUT_CODE
    || message.includes('Timeout aguardando criação do perfil')
    || message.includes('Perfil não encontrado')
    || message === 'Account not found';
}

async function callProvisionUserProfile(): Promise<void> {
  const { callFunction } = await import('../lib/functions');
  await callFunction('provisionUserProfile');
}

/**
 * Monta MasterAccount a partir de um snapshot já carregado (evita 2º getDoc).
 */
function masterAccountFromData(uid: string, data: Record<string, unknown>): MasterAccount {
  return {
    uid,
    email: (data?.email as string) || '',
    masterName: (data?.masterName as string) || (data?.displayName as string) || 'Agente',
    role: (data?.role as MasterAccount['role']) || 'player',
    createdAt: data?.createdAt || null,
    ...data,
  } as MasterAccount;
}

let _ensureInflight: Promise<MasterAccount> | null = null;
let _ensureInflightUid: string | null = null;

/**
 * Garante users/{uid} para a sessão Auth atual.
 * 1. Fast path se o perfil já existe
 * 2. Aguarda onAuthUserCreated em contas novas
 * 3. Fallback via Cloud Function para contas Auth órfãs (login sem doc Firestore)
 */
async function ensureUserProfileOnce(user: User): Promise<MasterAccount> {
  // Token da sessão Auth já basta para Firestore — force-refresh só atrasa o login.
  await user.getIdToken();

  const userRef = doc(db, 'users', user.uid);
  let snap = await getDoc(userRef);
  if (snap.exists()) {
    // Persiste lastLogin em background; o objeto em memória reflete o acesso atual.
    void updateLastLogin(user.uid);
    return {
      ...masterAccountFromData(user.uid, snap.data() as Record<string, unknown>),
      lastLogin: Timestamp.now(),
    };
  }

  try {
    await waitForUserDoc(user.uid);
  } catch {
    try {
      await callProvisionUserProfile();
    } catch (provisionErr) {
      console.warn('[Auth] Falha ao provisionar perfil via callable:', provisionErr);
    }
  }

  snap = await getDoc(userRef);
  if (!snap.exists()) {
    throw new Error(PROFILE_NOT_FOUND_CODE);
  }

  void updateLastLogin(user.uid);
  return {
    ...masterAccountFromData(user.uid, snap.data() as Record<string, unknown>),
    lastLogin: Timestamp.now(),
  };
}

export async function ensureUserProfile(user: User): Promise<MasterAccount> {
  if (_ensureInflight && _ensureInflightUid === user.uid) {
    return _ensureInflight;
  }
  _ensureInflightUid = user.uid;
  _ensureInflight = ensureUserProfileOnce(user).finally(() => {
    _ensureInflight = null;
    _ensureInflightUid = null;
  });
  return _ensureInflight;
}

async function rollbackAuthOnProfileFailure(user: User | null): Promise<void> {
  if (user) {
    try {
      await firebaseSignOut(auth);
    } catch {
      // Ignora falha de signOut durante rollback.
    }
  }
}

function profileErrorMessage(err: unknown): string | null {
  const message = (err as Error).message ?? '';
  if (message === PROFILE_TIMEOUT_CODE || message.includes('Timeout aguardando criação do perfil')) {
    return i18n.t('auth.error.profileTimeout', { ns: 'common' });
  }
  if (
    message === PROFILE_NOT_FOUND_CODE
    || message.includes('Perfil não encontrado')
    || message === 'Account not found'
  ) {
    return i18n.t('auth.error.profileNotFound', { ns: 'common' });
  }
  return null;
}

/** Erros de Auth que valem em qualquer caminho (login, criação, provedor). */
function mapAuthError(err: unknown): Extract<LoginResult, { ok: false }> | null {
  const code = (err as { code?: string }).code ?? '';
  if (code === 'auth/too-many-requests') {
    return { ok: false, error: 'rate_limited', message: i18n.t('auth.error.tooManyRequests', { ns: 'common' }) };
  }
  if (code === 'auth/user-disabled') {
    return { ok: false, error: 'unknown', message: i18n.t('auth.error.suspended', { ns: 'common' }) };
  }
  if (code.startsWith('auth/network') || isNetworkError(err)) {
    return { ok: false, error: 'network', message: i18n.t('auth.error.noConnection', { ns: 'common' }) };
  }
  return null;
}

/** Contas antigas entravam com um "ID de agente" mapeado para um e-mail interno. */
function isLegacyIdentifier(identifier: string): boolean {
  return !identifier.includes('@');
}

async function finishSignIn(user: User, method: 'password' | 'google' | 'apple'): Promise<LoginResult> {
  const account = await ensureUserProfile(user);
  if (account.suspended) {
    await firebaseSignOut(auth);
    return { ok: false, error: 'unknown', message: i18n.t('auth.error.suspended', { ns: 'common' }) };
  }
  firebaseAnalytics.logLogin(method);
  return { ok: true, account };
}

function failureFor(err: unknown, fallbackKey: string): Extract<LoginResult, { ok: false }> {
  const code = (err as { code?: string }).code ?? '';
  const mapped = mapAuthError(err);
  if (mapped) return mapped;
  const profileMsg = profileErrorMessage(err);
  if (profileMsg) return { ok: false, error: 'unknown', message: profileMsg };
  return { ok: false, error: 'unknown', message: i18n.t(fallbackKey, { ns: 'common', code }) };
}

/**
 * Login por e-mail e senha. Um identificador sem "@" é um ID de agente de conta
 * antiga. Nunca cria conta: o cadastro tem tela própria (signUpWithEmail).
 */
export async function signInWithEmail(identifier: string, password: string): Promise<LoginResult> {
  const trimmed = identifier.trim();
  const email = isLegacyIdentifier(trimmed) ? masterIdToEmail(trimmed) : trimmed.toLowerCase();
  try {
    const { user } = await signInWithEmailAndPassword(auth, email, password);
    return await finishSignIn(user, 'password');
  } catch (err: unknown) {
    const code = (err as { code?: string }).code ?? '';
    if (
      code === 'auth/invalid-credential'
      || code === 'auth/wrong-password'
      || code === 'auth/user-not-found'
      || code === 'auth/invalid-email'
    ) {
      // Mensagem única para não revelar se o e-mail tem conta.
      return { ok: false, error: 'wrong_password', message: i18n.t('auth.error.invalidCredentials', { ns: 'common' }) };
    }
    if (profileErrorMessage(err)) await rollbackAuthOnProfileFailure(auth.currentUser);
    return failureFor(err, 'auth.error.unexpected');
  }
}

export interface SignUpInput {
  name: string;
  email: string;
  password: string;
  ageConfirmed: boolean;
}

/** Link de volta ao app nos e-mails de verificação e de redefinição de senha. */
function actionCodeSettings(path = '/'): ActionCodeSettings {
  const origin = !isNative() && typeof window !== 'undefined' ? window.location.origin : WEBSITE_URL;
  return { url: `${origin}${path}`, handleCodeInApp: false };
}

function applyAuthLanguage(): void {
  auth.languageCode = (i18n.resolvedLanguage ?? i18n.language)?.startsWith('en') ? 'en' : 'pt-BR';
}

/**
 * Cadastro por e-mail: cria a conta Auth, grava nome e aceite dos termos e envia o
 * e-mail de verificação. Se o perfil não puder ser criado, a conta Auth é desfeita
 * para o e-mail ficar livre numa nova tentativa.
 */
export async function signUpWithEmail(input: SignUpInput): Promise<LoginResult> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  let user: User | null = null;
  beginSignupConsent();
  try {
    ({ user } = await createUserWithEmailAndPassword(auth, email, input.password));
    await updateProfile(user, { displayName: name });
    await recordLegalAcceptance({ ageConfirmed: input.ageConfirmed, displayName: name });
    const account = await ensureUserProfile(user);
    if (account.masterName !== name) {
      await updateDoc(doc(db, 'users', user.uid), { masterName: name, displayName: name }).catch(() => undefined);
    }
    applyAuthLanguage();
    void sendEmailVerification(user, actionCodeSettings()).catch((err) => {
      console.warn('[Auth] Falha ao enviar verificação de e-mail:', err);
    });
    firebaseAnalytics.logSignUp('password');
    return { ok: true, account: { ...account, masterName: name, displayName: name } };
  } catch (err: unknown) {
    const code = (err as { code?: string }).code ?? '';
    if (user) {
      try {
        await deleteUser(user);
      } catch {
        await rollbackAuthOnProfileFailure(user);
      }
    }
    if (code === 'auth/email-already-in-use') {
      return { ok: false, error: 'email_in_use', message: i18n.t('auth.error.emailAlreadyRegistered', { ns: 'common' }) };
    }
    if (code === 'auth/invalid-email') {
      return { ok: false, error: 'invalid_email', message: i18n.t('auth.error.invalidEmail', { ns: 'common' }) };
    }
    if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') {
      return { ok: false, error: 'weak_password', message: i18n.t('auth.error.weakPassword', { ns: 'common' }) };
    }
    return failureFor(err, 'auth.error.createProfile');
  } finally {
    endSignupConsent();
  }
}

export type PasswordResetResult =
  | { ok: true }
  | { ok: false; error: 'legacy' | 'invalid_email' | 'network' | 'rate_limited' | 'unknown'; message: string };

/**
 * Envia o link de redefinição. Responde ok mesmo para e-mail sem conta, para a tela
 * não revelar quem é cadastrado. ID de agente antigo não tem e-mail para receber o link.
 */
export async function requestPasswordReset(identifier: string): Promise<PasswordResetResult> {
  const trimmed = identifier.trim();
  if (isLegacyIdentifier(trimmed)) {
    return { ok: false, error: 'legacy', message: i18n.t('auth.error.legacyRecovery', { ns: 'common' }) };
  }
  try {
    applyAuthLanguage();
    await sendPasswordResetEmail(auth, trimmed.toLowerCase(), actionCodeSettings());
    return { ok: true };
  } catch (err: unknown) {
    const code = (err as { code?: string }).code ?? '';
    if (code === 'auth/user-not-found') return { ok: true };
    if (code === 'auth/invalid-email' || code === 'auth/missing-email') {
      return { ok: false, error: 'invalid_email', message: i18n.t('auth.error.invalidEmail', { ns: 'common' }) };
    }
    const mapped = mapAuthError(err);
    if (mapped) return { ok: false, error: mapped.error === 'rate_limited' ? 'rate_limited' : mapped.error === 'network' ? 'network' : 'unknown', message: mapped.message };
    return { ok: false, error: 'unknown', message: i18n.t('auth.error.unexpected', { ns: 'common', code }) };
  }
}

/** Reenvia a verificação para a conta logada. */
export async function resendVerificationEmail(): Promise<{ ok: boolean; message?: string }> {
  const user = auth.currentUser;
  if (!user || !user.email) return { ok: false };
  try {
    applyAuthLanguage();
    await sendEmailVerification(user, actionCodeSettings());
    return { ok: true };
  } catch (err: unknown) {
    const mapped = mapAuthError(err);
    return { ok: false, message: mapped?.message ?? i18n.t('auth.error.verificationFailed', { ns: 'common' }) };
  }
}

/** Registra o aceite das versões atuais dos termos e da política (Function acceptLegalTerms). */
export async function recordLegalAcceptance(opts: { ageConfirmed: boolean; displayName?: string }): Promise<void> {
  const { callFunction } = await import('../lib/functions');
  await callFunction('acceptLegalTerms', {
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
    ageConfirmed: opts.ageConfirmed,
    displayName: opts.displayName,
  });
}

export async function loginWithProvider(providerName: 'google' | 'apple'): Promise<LoginResult> {
  try {
    let user: User;
    if (isNative()) {
      // WebView não abre popup OAuth: credencial vem da folha nativa do provedor.
      const { signInWithNativeProvider } = await import('../lib/native/nativeAuth');
      user = await signInWithNativeProvider(providerName);
    } else {
      const provider = providerName === 'google'
        ? new GoogleAuthProvider()
        : new OAuthProvider('apple.com');
      ({ user } = await signInWithPopup(auth, provider));
    }
    return await finishSignIn(user, providerName);
  } catch (err: unknown) {
    await rollbackAuthOnProfileFailure(auth.currentUser);
    const code = (err as { code?: string }).code ?? '';
    const message = (err as Error).message ?? '';
    
    if (code === 'auth/popup-blocked') {
      return { ok: false, error: 'unknown', message: i18n.t('auth.error.popupBlocked', { ns: 'common' }) };
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') {
      return { ok: false, error: 'unknown', message: i18n.t('auth.error.cancelled', { ns: 'common' }) };
    }
    const mapped = mapAuthError(err);
    if (mapped) return mapped;
    if (code === 'auth/account-exists-with-different-credential') {
      return { ok: false, error: 'unknown', message: i18n.t('auth.error.emailInUse', { ns: 'common' }) };
    }
    const profileMsg = profileErrorMessage(err);
    if (profileMsg) {
      return { ok: false, error: 'unknown', message: profileMsg };
    }
    
    return { ok: false, error: 'unknown', message: i18n.t('auth.error.provider', { ns: 'common', code }) };
  }
}

export async function logout(): Promise<void> {
  await firebaseSignOut(auth);
  if (isNative()) {
    const { signOutNativeProviders } = await import('../lib/native/nativeAuth');
    await signOutNativeProviders();
  }
}

export function onAuthStateChanged(
  callback: (user: User | null) => void,
): () => void {
  return firebaseOnAuthStateChanged(auth, callback);
}

export function getCurrentFirebaseUser(): User | null {
  return auth.currentUser;
}
