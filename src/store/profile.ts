
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  updatePassword,
  verifyBeforeUpdateEmail,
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
import type { AppleRevocationToken } from '../lib/appleRevoke';

function masterIdToEmail(masterId: string): string {
  const slug = masterId.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
  return `${slug}@limboos.local`;
}

export type LoginResult =
  | { ok: true;  account: MasterAccount }
  | { ok: false; error: 'wrong_password' | 'email_in_use' | 'code_wrong' | 'code_expired' | 'invalid_email' | 'weak_password' | 'network' | 'rate_limited' | 'unknown'; message: string };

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

export const LEGACY_EMAIL_DOMAIN = '@limboos.local';

/** Conta criada pelo método antigo (ID de agente → e-mail interno). */
export function isLegacyAccountEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase().endsWith(LEGACY_EMAIL_DOMAIN));
}

const SOCIAL_PROVIDERS = new Set(['google.com', 'apple.com']);

/**
 * Conta que precisa da atualização de credenciais: toda conta com login por senha que
 * ainda usa o e-mail interno do login antigo (ID de agente), mesmo com Google ou Apple
 * ligados (por exemplo, depois de juntar contas). O e-mail real só entra pelo link de
 * confirmação enviado a ele.
 */
export function needsCredentialUpgrade(user: User | null): boolean {
  if (!user || !isLegacyAccountEmail(user.email)) return false;
  return user.providerData.some((p) => p.providerId === 'password');
}

/**
 * Primeiro login depois de trocar o e-mail interno por um real: o perfil ainda guarda
 * o e-mail antigo. A Function copia o novo e arquiva o antigo em legacyEmail.
 */
async function syncMigratedEmail(user: User, account: MasterAccount): Promise<MasterAccount> {
  if (!user.email || isLegacyAccountEmail(user.email) || !user.emailVerified) return account;
  const pending = (account as MasterAccount & { credentialUpgrade?: unknown }).credentialUpgrade;
  if (account.email === user.email.toLowerCase() && !pending) return account;
  try {
    const { callFunction } = await import('../lib/functions');
    await callFunction('upgradeLegacyCredentials', { action: 'complete' });
    return { ...account, email: user.email.toLowerCase() };
  } catch (err) {
    console.warn('[Auth] Falha ao sincronizar e-mail migrado:', err);
    return account;
  }
}

/** Conclui a migração quando a sessão já está com o e-mail novo (link aberto neste aparelho). */
export async function completeLegacyMigration(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.email || isLegacyAccountEmail(user.email)) return false;
  try {
    await user.getIdToken(true);
    const { callFunction } = await import('../lib/functions');
    await callFunction('upgradeLegacyCredentials', { action: 'complete' });
    return true;
  } catch (err) {
    console.warn('[Auth] Falha ao concluir migração da conta antiga:', err);
    return false;
  }
}

async function finishSignIn(user: User, method: 'password' | 'google' | 'apple'): Promise<LoginResult> {
  let account = await ensureUserProfile(user);
  if (account.suspended) {
    await firebaseSignOut(auth);
    return { ok: false, error: 'unknown', message: i18n.t('auth.error.suspended', { ns: 'common' }) };
  }
  account = await syncMigratedEmail(user, account);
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

function isBadCredential(err: unknown): boolean {
  const code = (err as { code?: string }).code ?? '';
  return code === 'auth/invalid-credential'
    || code === 'auth/wrong-password'
    || code === 'auth/user-not-found'
    || code === 'auth/invalid-email'
    || code === 'auth/invalid-login-credentials';
}

/**
 * Login por e-mail e senha. Nunca cria conta: o cadastro tem tela própria.
 * Aceita todos os formatos de conta antiga, para ninguém perder acesso:
 * - ID de agente (sem "@"), mapeado para o e-mail interno;
 * - e-mail digitado no campo de ID do login antigo, que também virou e-mail interno
 *   (ex.: "ana@gmail.com" → "ana_gmail.com@limboos.local"): tentado se o e-mail real falhar.
 * Essas contas passam pela atualização de credenciais logo depois (AccountGate).
 */
export async function signInWithEmail(identifier: string, password: string): Promise<LoginResult> {
  const trimmed = identifier.trim();
  const candidates = isLegacyIdentifier(trimmed)
    ? [masterIdToEmail(trimmed)]
    : [trimmed.toLowerCase(), masterIdToEmail(trimmed)];

  let lastErr: unknown = null;
  for (const email of candidates) {
    try {
      const { user } = await signInWithEmailAndPassword(auth, email, password);
      return await finishSignIn(user, 'password');
    } catch (err: unknown) {
      lastErr = err;
      if (!isBadCredential(err)) break;
    }
  }
  if (isBadCredential(lastErr)) {
    // Mensagem única para não revelar se o e-mail tem conta.
    return { ok: false, error: 'wrong_password', message: i18n.t('auth.error.invalidCredentials', { ns: 'common' }) };
  }
  if (profileErrorMessage(lastErr)) await rollbackAuthOnProfileFailure(auth.currentUser);
  return failureFor(lastErr, 'auth.error.unexpected');
}

export type SignupCodeResult =
  | { ok: true; cooldownSeconds: number }
  | { ok: false; error: 'captcha' | 'cooldown' | 'too_many' | 'invalid_email' | 'not_configured' | 'send_failed' | 'network' | 'unknown'; message: string; retryAfterSeconds?: number };

/**
 * Primeiro passo do cadastro: confere o reCAPTCHA no servidor e manda o código de 6
 * dígitos ao e-mail. Se o e-mail já tem conta, chega um aviso no lugar do código; a
 * resposta é a mesma, para a tela não revelar quem é cadastrado.
 */
export async function requestSignupCode(email: string, captchaToken: string): Promise<SignupCodeResult> {
  const t = (key: string, opts: Record<string, unknown> = {}) => i18n.t(key, { ns: 'common', ...opts });
  try {
    const { callFunction } = await import('../lib/functions');
    const res = await callFunction<{ email: string; captchaToken: string }, { cooldownSeconds: number }>('requestSignupCode', {
      email: email.trim().toLowerCase(),
      captchaToken,
    });
    return { ok: true, cooldownSeconds: res.cooldownSeconds };
  } catch (err) {
    const details = (err as { details?: { reason?: string; retryAfterSeconds?: number } }).details;
    const reason = details?.reason;
    if (reason === 'captcha-required' || reason === 'captcha-failed') return { ok: false, error: 'captcha', message: t('auth.signupCode.error.captcha') };
    if (reason === 'cooldown') {
      return { ok: false, error: 'cooldown', message: t('auth.signupCode.error.cooldown', { seconds: details?.retryAfterSeconds ?? 60 }), retryAfterSeconds: details?.retryAfterSeconds };
    }
    if (reason === 'too-many-codes') return { ok: false, error: 'too_many', message: t('auth.signupCode.error.tooMany') };
    if (reason === 'invalid-email') return { ok: false, error: 'invalid_email', message: t('auth.error.invalidEmail') };
    if (reason === 'email-not-configured' || reason === 'captcha-not-configured') {
      return { ok: false, error: 'not_configured', message: t('auth.signupCode.error.notConfigured') };
    }
    if (reason === 'email-send-failed') return { ok: false, error: 'send_failed', message: t('auth.signupCode.error.sendFailed') };
    const mapped = mapAuthError(err);
    if (mapped?.error === 'network') return { ok: false, error: 'network', message: mapped.message };
    return { ok: false, error: 'unknown', message: t('auth.error.unexpected', { code: (err as { code?: string }).code ?? 'signup-code' }) };
  }
}

export interface SignUpInput {
  name: string;
  email: string;
  /** Código de 6 dígitos recebido no e-mail (requestSignupCode). */
  code: string;
  password: string;
  birthDay: number;
  birthMonth: number;
  birthYear: number;
  guardianConsent: boolean;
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
  let created = false;
  beginSignupConsent();
  try {
    // A conta nasce no servidor, já com o e-mail confirmado pelo código.
    const { callFunction } = await import('../lib/functions');
    ({ created } = await callFunction<Record<string, string>, { created: boolean }>('completeSignup', {
      email,
      code: input.code,
      password: input.password,
      displayName: name,
    }));
    ({ user } = await signInWithEmailAndPassword(auth, email, input.password));
    await recordLegalAcceptance({ birthDay: input.birthDay, birthMonth: input.birthMonth, birthYear: input.birthYear, guardianConsent: input.guardianConsent, displayName: name });
    const account = await ensureUserProfile(user);
    if (account.masterName !== name) {
      await updateDoc(doc(db, 'users', user.uid), { masterName: name, displayName: name }).catch(() => undefined);
    }
    firebaseAnalytics.logSignUp('password');
    return { ok: true, account: { ...account, masterName: name, displayName: name } };
  } catch (err: unknown) {
    const code = (err as { code?: string }).code ?? '';
    const details = (err as { details?: { reason?: string; attemptsLeft?: number } }).details;
    if (user) {
      // Só desfaz a conta criada agora; uma conta antiga reaproveitada fica.
      try {
        if (created) await deleteUser(user);
        else await firebaseSignOut(auth);
      } catch {
        await rollbackAuthOnProfileFailure(user);
      }
    }
    const t = (key: string, opts: Record<string, unknown> = {}) => i18n.t(key, { ns: 'common', ...opts });
    if (details?.reason === 'code-wrong') {
      return { ok: false, error: 'code_wrong', message: t('auth.signupCode.error.wrong', { count: details.attemptsLeft ?? 0 }) };
    }
    if (details?.reason === 'code-expired' || details?.reason === 'code-missing' || details?.reason === 'code-locked' || details?.reason === 'code-format') {
      return { ok: false, error: 'code_expired', message: t(`auth.signupCode.error.${details.reason === 'code-format' ? 'format' : details.reason === 'code-locked' ? 'locked' : 'expired'}`) };
    }
    if (code === 'auth/email-already-in-use' || code === 'functions/already-exists') {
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

/**
 * Registra o aceite das versões atuais dos termos e da política (Function acceptLegalTerms).
 * Sem a data, vale a faixa já gravada, e o servidor só aceita isso de quem consta como adulto.
 */
export async function recordLegalAcceptance(opts: {
  birthDay?: number;
  birthMonth?: number;
  birthYear?: number;
  guardianConsent?: boolean;
  displayName?: string;
}): Promise<void> {
  const { callFunction } = await import('../lib/functions');
  // A data só serve para o servidor calcular a faixa etária; não é gravada.
  await callFunction('acceptLegalTerms', {
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
    birthDay: opts.birthDay,
    birthMonth: opts.birthMonth,
    birthYear: opts.birthYear,
    guardianConsent: opts.guardianConsent,
    displayName: opts.displayName,
  });
}

export interface CredentialUpgradeInput {
  currentPassword: string;
  newEmail: string;
  /** Opcional: vazio mantém a senha atual. */
  newPassword?: string;
}

export type CredentialUpgradeError =
  | 'wrong_password' | 'email_in_use' | 'invalid_email' | 'weak_password' | 'not_legacy'
  | 'requires_recent_login' | 'network' | 'rate_limited' | 'unknown';

export type CredentialUpgradeResult =
  | { ok: true; pendingEmail: string }
  | { ok: false; error: CredentialUpgradeError; message: string };

function upgradeFailure(err: unknown, step: string): Extract<CredentialUpgradeResult, { ok: false }> {
  const code = (err as { code?: string }).code ?? '';
  const t = (key: string) => i18n.t(key, { ns: 'common' });
  if (step === 'reauth' && isBadCredential(err)) {
    return { ok: false, error: 'wrong_password', message: t('auth.upgrade.error.currentPassword') };
  }
  if (code === 'auth/requires-recent-login') {
    return { ok: false, error: 'requires_recent_login', message: t('auth.upgrade.error.recentLogin') };
  }
  if (code === 'auth/email-already-in-use' || code === 'functions/already-exists') {
    return { ok: false, error: 'email_in_use', message: t('auth.upgrade.error.emailInUse') };
  }
  if (code === 'auth/invalid-email' || code === 'auth/invalid-new-email' || code === 'auth/missing-new-email' || code === 'functions/invalid-argument') {
    return { ok: false, error: 'invalid_email', message: t('auth.error.invalidEmail') };
  }
  if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') {
    return { ok: false, error: 'weak_password', message: t('auth.error.weakPassword') };
  }
  const mapped = mapAuthError(err);
  if (mapped) return { ok: false, error: mapped.error === 'network' || mapped.error === 'rate_limited' ? mapped.error : 'unknown', message: mapped.message };
  return { ok: false, error: 'unknown', message: i18n.t('auth.error.unexpected', { ns: 'common', code }) };
}

/**
 * Confere no servidor se o e-mail está livre, envia o link de confirmação e registra o
 * pendente. Com a proteção contra enumeração do Firebase, verifyBeforeUpdateEmail não
 * acusa e-mail em uso: só deixa de enviar o link, por isso a checagem vem antes.
 */
async function sendUpgradeLink(user: User, newEmail: string): Promise<void> {
  const { callFunction } = await import('../lib/functions');
  await callFunction('upgradeLegacyCredentials', { action: 'check', pendingEmail: newEmail });
  applyAuthLanguage();
  await verifyBeforeUpdateEmail(user, newEmail, actionCodeSettings());
  try {
    await callFunction('upgradeLegacyCredentials', { action: 'start', pendingEmail: newEmail });
  } catch (err) {
    // Link já enviado: só o registro do pendente falhou. A tela segue no passo de espera.
    console.warn('[Auth] Falha ao registrar e-mail pendente:', err);
  }
}

/**
 * Conta antiga → e-mail real, no mesmo uid (nada do progresso muda):
 * 1. reautentica com a senha atual (operações sensíveis exigem login recente);
 * 2. confere o e-mail, envia o link e registra o pendente (sendUpgradeLink). O e-mail só
 *    troca quando a pessoa clica, então um endereço errado não tranca a conta;
 * 3. troca a senha, só se a pessoa escolheu uma nova.
 * Ao clicar no link, o Firebase encerra as sessões; o próximo login já é pelo e-mail
 * novo e syncMigratedEmail conclui a migração no perfil.
 */
export async function upgradeLegacyCredentials(input: CredentialUpgradeInput): Promise<CredentialUpgradeResult> {
  const user = auth.currentUser;
  if (!needsCredentialUpgrade(user)) {
    return { ok: false, error: 'not_legacy', message: i18n.t('auth.upgrade.error.notLegacy', { ns: 'common' }) };
  }
  const newEmail = input.newEmail.trim().toLowerCase();
  if (isLegacyAccountEmail(newEmail)) {
    return { ok: false, error: 'invalid_email', message: i18n.t('auth.error.invalidEmail', { ns: 'common' }) };
  }
  let step: 'reauth' | 'email' | 'password' = 'reauth';
  try {
    await reauthenticateWithCredential(user!, EmailAuthProvider.credential(user!.email!, input.currentPassword));
    step = 'email';
    await sendUpgradeLink(user!, newEmail);
    if (input.newPassword) {
      step = 'password';
      await updatePassword(user!, input.newPassword);
    }
    return { ok: true, pendingEmail: newEmail };
  } catch (err: unknown) {
    if (step === 'password') {
      // Link enviado; a senha nova não entrou. A pessoa troca depois em Conta e segurança.
      console.warn('[Auth] Link enviado, mas a senha nova falhou:', err);
      return { ok: true, pendingEmail: newEmail };
    }
    return upgradeFailure(err, step);
  }
}

/**
 * Passo de espera: reenviar o link (mesmo e-mail) ou mandar para outro endereço, sem
 * refazer a senha. O Firebase pede login recente para isso; quando pede, a tela mostra
 * só o campo da senha atual e chama de novo com ela.
 */
export async function resendUpgradeLink(newEmail: string, currentPassword?: string): Promise<CredentialUpgradeResult> {
  const user = auth.currentUser;
  if (!needsCredentialUpgrade(user)) {
    return { ok: false, error: 'not_legacy', message: i18n.t('auth.upgrade.error.notLegacy', { ns: 'common' }) };
  }
  const email = newEmail.trim().toLowerCase();
  if (isLegacyAccountEmail(email)) {
    return { ok: false, error: 'invalid_email', message: i18n.t('auth.error.invalidEmail', { ns: 'common' }) };
  }
  let step: 'reauth' | 'email' = 'email';
  try {
    if (currentPassword) {
      step = 'reauth';
      await reauthenticateWithCredential(user!, EmailAuthProvider.credential(user!.email!, currentPassword));
      step = 'email';
    }
    await sendUpgradeLink(user!, email);
    return { ok: true, pendingEmail: email };
  } catch (err) {
    return upgradeFailure(err, step);
  }
}

/**
 * Google/Apple sem senha: pode criar uma para entrar também com o e-mail. A senha é
 * criada pelo link enviado ao e-mail da conta (requestPasswordReset), que prova a posse.
 */
export function needsPasswordSetup(user: User | null): boolean {
  if (!user || !user.email || isLegacyAccountEmail(user.email)) return false;
  const providers = user.providerData.map((p) => p.providerId);
  return !providers.includes('password') && providers.some((id) => SOCIAL_PROVIDERS.has(id));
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

// ---------------------------------------------------------------------------
// Conta e segurança (ProfileScreen → AccountSecurityDialog)
// ---------------------------------------------------------------------------

export type ReauthProvider = 'password' | 'google' | 'apple';

export interface AccountSecurityInfo {
  email: string;
  /** Conta antiga com ID de agente: e-mail interno, sem recuperação de senha. */
  legacy: boolean;
  /** Provedor usado para confirmar a identidade antes de ações sensíveis. */
  reauthProvider: ReauthProvider;
  hasPassword: boolean;
}

export function getAccountSecurityInfo(): AccountSecurityInfo | null {
  const user = auth.currentUser;
  if (!user) return null;
  const providers = user.providerData.map((p) => p.providerId);
  const hasPassword = providers.includes('password');
  const email = user.email ?? '';
  const reauthProvider: ReauthProvider = hasPassword
    ? 'password'
    : providers.includes('apple.com') ? 'apple' : 'google';
  return { email, legacy: needsCredentialUpgrade(user), reauthProvider, hasPassword };
}

export type AccountActionResult =
  | { ok: true; email?: string }
  | {
      ok: false;
      error: 'wrong_password' | 'cancelled' | 'email_in_use' | 'invalid_email' | 'weak_password'
        | 'requires_recent_login' | 'workspace_has_members' | 'network' | 'rate_limited' | 'unknown';
      message: string;
      details?: { players?: number; coGms?: number };
    };

function accountFailure(err: unknown): Extract<AccountActionResult, { ok: false }> {
  const code = (err as { code?: string }).code ?? '';
  const t = (key: string, opts: Record<string, unknown> = {}) => i18n.t(key, { ns: 'common', ...opts });
  if (code === 'auth/user-mismatch') {
    return { ok: false, error: 'wrong_password', message: t('auth.error.reauthMismatch') };
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return { ok: false, error: 'wrong_password', message: t('auth.error.currentPasswordWrong') };
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') {
    return { ok: false, error: 'cancelled', message: t('auth.error.cancelled') };
  }
  if (code === 'auth/popup-blocked') {
    return { ok: false, error: 'cancelled', message: t('auth.error.popupBlocked') };
  }
  if (code === 'auth/email-already-in-use') {
    return { ok: false, error: 'email_in_use', message: t('auth.error.emailAlreadyRegistered') };
  }
  if (code === 'auth/invalid-email' || code === 'auth/invalid-new-email') {
    return { ok: false, error: 'invalid_email', message: t('auth.error.invalidEmail') };
  }
  if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') {
    return { ok: false, error: 'weak_password', message: t('auth.error.weakPassword') };
  }
  if (code === 'auth/requires-recent-login') {
    return { ok: false, error: 'requires_recent_login', message: t('auth.error.recentLogin') };
  }
  // Erros da Function deleteMyAccount chegam como functions/<código> com details.reason.
  const details = (err as { details?: { reason?: string; players?: number; coGms?: number } }).details;
  if (details?.reason === 'workspace-has-members') {
    return {
      ok: false,
      error: 'workspace_has_members',
      message: t('auth.error.workspaceHasMembers', { players: details.players ?? 0, coGms: details.coGms ?? 0 }),
      details: { players: details.players, coGms: details.coGms },
    };
  }
  if (details?.reason === 'requires-recent-login') {
    return { ok: false, error: 'requires_recent_login', message: t('auth.error.recentLogin') };
  }
  const mapped = mapAuthError(err);
  if (mapped) {
    return { ok: false, error: mapped.error === 'network' || mapped.error === 'rate_limited' ? mapped.error : 'unknown', message: mapped.message };
  }
  return { ok: false, error: 'unknown', message: t('auth.error.unexpected', { code: code || 'account' }) };
}

/** Confirma a identidade de novo: senha, ou a janela do Google/Apple. */
async function reauthenticate(password?: string): Promise<User> {
  return (await reauthenticateDetailed(password)).user;
}

/** Como reauthenticate, guardando o token da Apple que permite revogar o login. */
async function reauthenticateDetailed(password?: string): Promise<{ user: User; apple: AppleRevocationToken | null }> {
  const user = auth.currentUser;
  const info = getAccountSecurityInfo();
  if (!user || !info) throw Object.assign(new Error('no-user'), { code: 'auth/no-current-user' });
  if (info.reauthProvider === 'password') {
    if (!user.email || !password) throw Object.assign(new Error('no-password'), { code: 'auth/invalid-credential' });
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    return { user, apple: null };
  }
  if (isNative()) {
    const { getNativeProviderResult } = await import('../lib/native/nativeAuth');
    const result = await getNativeProviderResult(info.reauthProvider);
    await reauthenticateWithCredential(user, result.credential);
    const apple: AppleRevocationToken | null = result.appleAuthorizationCode
      ? { type: 'CODE', token: result.appleAuthorizationCode }
      : result.appleAccessToken
        ? { type: 'ACCESS_TOKEN', token: result.appleAccessToken }
        : null;
    return { user, apple };
  }
  const provider = info.reauthProvider === 'apple' ? new OAuthProvider('apple.com') : new GoogleAuthProvider();
  const result = await reauthenticateWithPopup(user, provider);
  const accessToken = info.reauthProvider === 'apple' ? OAuthProvider.credentialFromResult(result)?.accessToken : undefined;
  return { user, apple: accessToken ? { type: 'ACCESS_TOKEN', token: accessToken } : null };
}

/** Confirma a identidade da sessão atual (senha ou janela do provedor) antes de uma ação sensível. */
export async function confirmCurrentIdentity(password?: string): Promise<AccountActionResult> {
  try {
    const user = await reauthenticate(password);
    await user.getIdToken(true);
    return { ok: true };
  } catch (err) {
    return accountFailure(err);
  }
}

/** Troca a senha depois de confirmar a atual. A política de senha é checada na tela. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<AccountActionResult> {
  try {
    const user = await reauthenticate(currentPassword);
    await updatePassword(user, newPassword);
    return { ok: true };
  } catch (err) {
    return accountFailure(err);
  }
}

/**
 * Exclui a conta pela Function deleteMyAccount, que exige login recente: a identidade
 * é confirmada aqui logo antes. Sem erro, a sessão local é encerrada.
 */
export async function deleteOwnAccount(currentPassword?: string): Promise<AccountActionResult> {
  try {
    const { user, apple } = await reauthenticateDetailed(currentPassword);
    await user.getIdToken(true);
    // Revoga o Sign in with Apple enquanto a conta ainda existe (precisa do idToken).
    if (apple) {
      const { revokeAppleToken } = await import('../lib/appleRevoke');
      await revokeAppleToken(user, apple);
    }
    const { callFunction } = await import('../lib/functions');
    await callFunction('deleteMyAccount', { confirm: true });
  } catch (err) {
    return accountFailure(err);
  }
  try {
    await logout();
  } catch {
    // A conta do Auth já não existe; o SDK limpa a sessão no próximo refresh.
  }
  return { ok: true };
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
