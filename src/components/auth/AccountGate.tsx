import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { FileCheck2, MailWarning, X } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '../../lib/firebase';
import { completeLegacyMigration, isLegacyAccountEmail, needsCredentialUpgrade, needsPasswordSetup, logout, onAuthStateChanged, recordLegalAcceptance, resendVerificationEmail } from '../../store/profile';
import { setSignInNotice } from '../../legal/signInNotice';
import CredentialUpgradeDialog from './CredentialUpgradeDialog';
import PasswordSetupPrompt, { passwordPromptDismissed } from './PasswordSetupPrompt';
import { hasCurrentConsent, LEGAL_PATHS, type LegalAcceptance, type LegalDocKind } from '../../legal/legal';
import { ageBracket } from '../../legal/age';
import { setMinorAccount } from '../../lib/analyticsConsent';
import AgeFields, { ageError, EMPTY_AGE, type AgeValue } from './AgeFields';
import { isSignupInFlight, subscribeSignupConsent } from '../../legal/consentState';
import { EASE_OUT } from '../../lib/motion';
import LegalReaderDialog from './LegalReaderDialog';
import { AuthAlert, ConsentCheckbox } from './authUi';

/** Rotas que não pedem aceite: os próprios documentos e o retorno dos links de e-mail. */
const OPEN_PATHS = [LEGAL_PATHS.terms, LEGAL_PATHS.privacy, '/conta/acao'];

const LEGACY_DOMAIN = '@limboos.local';
const VERIFY_DISMISS_KEY = 'limboos.verifyNotice.dismissed';

interface ProfileState {
  uid: string;
  exists: boolean;
  suspended: boolean;
  legal: LegalAcceptance | null;
  displayName: string;
  pendingEmail: string | null;
  email: string;
}

/**
 * Camada global da conta logada, montada fora das rotas:
 * 1. porteira de aceite: conta sem a versão atual dos Termos e da Política (login com
 *    Google/Apple pela primeira vez, conta antiga ou termos atualizados) só segue depois
 *    de aceitar; recusar encerra a sessão;
 * 2. atualização obrigatória das contas antigas (ID de agente → e-mail);
 * 3. pedido de senha para contas só de Google/Apple (pode ser adiado);
 * 4. aviso de e-mail não confirmado para contas de e-mail e senha.
 */
export default function AccountGate() {
  const { pathname } = useLocation();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const signupInFlight = useSyncExternalStore(subscribeSignupConsent, isSignupInFlight, () => false);

  useEffect(() => onAuthStateChanged((next) => setUser(next)), []);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      return;
    }
    return onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        const data = snap.data();
        setProfile({
          uid: user.uid,
          exists: snap.exists(),
          suspended: data?.suspended === true,
          legal: (data?.legal as LegalAcceptance | undefined) ?? null,
          displayName: (data?.masterName as string | undefined) || (data?.displayName as string | undefined) || '',
          pendingEmail: (data?.credentialUpgrade?.pendingEmail as string | undefined) ?? null,
          email: (data?.email as string | undefined) ?? '',
        });
      },
      () => setProfile(null),
    );
  }, [user]);

  // Conta de adolescente: métricas de uso desligadas neste aparelho enquanto estiver logada.
  const teenAccount = Boolean(user && profile?.uid === user.uid && profile.legal?.ageBracket === 'teen');
  useEffect(() => {
    setMinorAccount(teenAccount);
  }, [teenAccount]);

  const onOpenPath = OPEN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  const needsConsent = Boolean(
    user
      && profile
      && profile.uid === user.uid
      && profile.exists
      && !profile.suspended
      && !hasCurrentConsent(profile.legal)
      && !signupInFlight
      && !onOpenPath,
  );

  // Só a conta criada automaticamente pelo login antigo (ID + senha, sem Google/Apple):
  // depois do aceite, precisa trocar para e-mail real e senha nova.
  const needsUpgrade = Boolean(
    user
      && !needsConsent
      && needsCredentialUpgrade(user)
      && profile
      && profile.uid === user.uid
      && profile.exists
      && !profile.suspended
      && hasCurrentConsent(profile.legal)
      && !onOpenPath,
  );

  // Ao confirmar o link do e-mail novo (neste ou em outro aparelho), o Firebase encerra
  // as sessões. Quem ficou com a tela aberta é levado ao login já com o e-mail novo.
  useEffect(() => {
    if (!needsUpgrade || !user) return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      void user.reload().then(
        () => {
          // Link confirmado neste aparelho: a sessão já tem o e-mail novo.
          if (!isLegacyAccountEmail(user.email)) void completeLegacyMigration();
        },
        (err: { code?: string }) => {
          if (err?.code === 'auth/user-token-expired' || err?.code === 'auth/user-disabled' || err?.code === 'auth/invalid-user-token') {
            void finishUpgradeSession(profile?.pendingEmail ?? null);
          }
        },
      );
    };
    const id = window.setInterval(check, 15000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [needsUpgrade, user, profile?.pendingEmail]);

  // Sessão com e-mail novo e perfil ainda com o antigo: conclui a migração no perfil.
  const migrationPending = Boolean(
    user
      && user.email
      && !isLegacyAccountEmail(user.email)
      && profile
      && profile.uid === user.uid
      && (profile.pendingEmail || isLegacyAccountEmail(profile.email)),
  );
  useEffect(() => {
    if (migrationPending) void completeLegacyMigration();
  }, [migrationPending]);

  // Conta só de Google/Apple: pede uma senha para o e-mail também servir de login.
  const [promptClosedFor, setPromptClosedFor] = useState<string | null>(null);
  const showPasswordPrompt = Boolean(
    user
      && !needsConsent
      && !needsUpgrade
      && !onOpenPath
      && !signupInFlight
      && profile
      && profile.uid === user.uid
      && profile.exists
      && !profile.suspended
      && hasCurrentConsent(profile.legal)
      && needsPasswordSetup(user)
      && promptClosedFor !== user.uid
      && !passwordPromptDismissed(user.uid),
  );

  if (typeof document === 'undefined') return null;
  return createPortal(
    <>
      <AnimatePresence>
        {needsUpgrade && user && profile && (
          <CredentialUpgradeDialog key="upgrade" user={user} displayName={profile.displayName} pendingEmail={profile.pendingEmail} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {needsConsent && user && (
          <ConsentDialog key="consent" isUpdate={Boolean(profile?.legal?.termsVersion)} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showPasswordPrompt && user && profile && (
          <PasswordSetupPrompt
            key="password-prompt"
            user={user}
            displayName={profile.displayName}
            onClose={() => setPromptClosedFor(user.uid)}
          />
        )}
      </AnimatePresence>
      {user && !needsConsent && !needsUpgrade && !onOpenPath && <VerifyEmailNotice user={user} />}
    </>,
    document.body,
  );
}

function ConsentDialog({ isUpdate }: { isUpdate: boolean }) {
  const { t } = useTranslation('common');
  const [read, setRead] = useState<Record<LegalDocKind, boolean>>({ terms: false, privacy: false });
  const [reader, setReader] = useState<LegalDocKind | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [age, setAge] = useState<AgeValue>(EMPTY_AGE);
  const [triedSubmit, setTriedSubmit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bothRead = read.terms && read.privacy;

  const request = (checked: boolean) => {
    if (!checked) return setAccepted(false);
    if (!read.terms) return setReader('terms');
    if (!read.privacy) return setReader('privacy');
    setAccepted(true);
  };

  const agree = (kind: LegalDocKind) => {
    const next = { ...read, [kind]: true };
    setRead(next);
    if (!next.terms) return setReader('terms');
    if (!next.privacy) return setReader('privacy');
    setReader(null);
    setAccepted(true);
  };

  const confirm = async () => {
    setTriedSubmit(true);
    if (!accepted || ageError(age)) return;
    const teen = ageBracket(age) === 'teen';
    setBusy(true);
    setError(null);
    try {
      await recordLegalAcceptance({ birthDay: age.day!, birthMonth: age.month!, birthYear: age.year!, guardianConsent: teen && age.guardianConsent });
    } catch (err) {
      console.warn('[Legal] Falha ao registrar aceite:', err);
      setError(t('legal.gate.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      className="fixed inset-0 z-[10040] flex items-end sm:items-center justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div className="absolute inset-0 bg-black/85" aria-hidden />
      <motion.div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="consent-title"
        aria-describedby="consent-body"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.26, ease: EASE_OUT }}
        className="relative w-full sm:max-w-md max-h-[92dvh] overflow-y-auto custom-scrollbar bg-surface-raised rounded-t-card sm:rounded-card shadow-panel p-6 sm:p-8 space-y-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="w-11 h-11 rounded-card bg-accent-20 flex items-center justify-center text-accent">
          <FileCheck2 size={20} aria-hidden />
        </div>
        <div className="space-y-2">
          <h2 id="consent-title" className="text-display text-xl text-bone">
            {isUpdate ? t('legal.gate.updatedTitle') : t('legal.gate.title')}
          </h2>
          <p id="consent-body" className="text-sm leading-relaxed text-ash-300">
            {isUpdate ? t('legal.gate.updatedBody') : t('legal.gate.body')}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(['terms', 'privacy'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => setReader(kind)}
              className="lmb-btn px-3 py-3 text-xs justify-between gap-2"
            >
              <span className="truncate">{t(`legal.${kind}.short`)}</span>
              <span className={`text-[10px] font-display uppercase tracking-wider ${read[kind] ? 'text-phosphor-300' : 'text-ash-500'}`}>
                {read[kind] ? t('legal.gate.read') : t('legal.gate.unread')}
              </span>
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <ConsentCheckbox id="consent-accept" checked={accepted} onChange={request}>
            {bothRead ? t('legal.gate.acceptLabel') : t('legal.gate.acceptLabelUnread')}
          </ConsentCheckbox>
          <AgeFields idPrefix="consent" value={age} onChange={setAge} showErrors={triedSubmit} />
        </div>

        <AuthAlert message={error} />

        <div className="flex flex-col-reverse sm:flex-row gap-3 pt-1">
          <button type="button" onClick={() => void logout()} disabled={busy} className="lmb-btn lmb-btn-ghost flex-1 py-3 text-xs">
            {t('legal.gate.decline')}
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={busy || !accepted || ageError(age) === 'underage'}
            className="lmb-btn lmb-btn-solid flex-1 py-3 text-xs font-display font-bold uppercase tracking-[0.1em]"
          >
            {busy ? t('legal.gate.saving') : t('legal.gate.confirm')}
          </button>
        </div>
      </motion.div>
      <LegalReaderDialog doc={reader} onClose={() => setReader(null)} onAgree={agree} />
    </motion.div>
  );
}

async function finishUpgradeSession(email: string | null): Promise<void> {
  setSignInNotice({ kind: 'credentialsUpdated', email: email ?? '' });
  await logout().catch(() => undefined);
}

function readDismissed(uid: string): boolean {
  try {
    return sessionStorage.getItem(VERIFY_DISMISS_KEY) === uid;
  } catch {
    return false;
  }
}

function VerifyEmailNotice({ user }: { user: User }) {
  const { t } = useTranslation('common');
  const [verified, setVerified] = useState(user.emailVerified);
  const [dismissed, setDismissed] = useState(() => readDismissed(user.uid));
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const isPasswordAccount = user.providerData.some((p) => p.providerId === 'password');
  const isLegacy = (user.email ?? '').endsWith(LEGACY_DOMAIN);
  const applies = isPasswordAccount && !isLegacy && Boolean(user.email);

  // Volta à aba depois de clicar no link do e-mail: recarrega o estado da conta.
  useEffect(() => {
    if (!applies || verified) return;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      void user.reload().then(() => setVerified(user.emailVerified)).catch(() => undefined);
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [applies, verified, user]);

  if (!applies || verified || dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(VERIFY_DISMISS_KEY, user.uid);
    } catch {
      // sem storage: some só nesta montagem
    }
  };

  const resend = async () => {
    setState('sending');
    const result = await resendVerificationEmail();
    setState(result.ok ? 'sent' : 'error');
  };

  return (
    <div
      role="status"
      className="fixed z-[9990] left-1/2 -translate-x-1/2 top-[max(0.75rem,env(safe-area-inset-top))] w-[calc(100%-2rem)] max-w-md rounded-card bg-surface-panel shadow-panel px-4 py-3 flex items-start gap-3"
    >
      <MailWarning size={16} className="text-accent shrink-0 mt-0.5" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm text-bone leading-snug">{t('auth.verify.title')}</p>
        <p className="text-xs text-ash-400 leading-snug break-words">
          {state === 'sent'
            ? t('auth.verify.sent', { email: user.email })
            : state === 'error'
              ? t('auth.error.verificationFailed')
              : t('auth.verify.body', { email: user.email })}
        </p>
        {state !== 'sent' && (
          <button
            type="button"
            onClick={() => void resend()}
            disabled={state === 'sending'}
            className="text-xs text-accent hover:text-primary hover:underline underline-offset-4 disabled:opacity-50"
          >
            {state === 'sending' ? t('auth.verify.sending') : t('auth.verify.resend')}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('auth.verify.dismiss')}
        className="w-8 h-8 -mr-1 -mt-1 shrink-0 rounded-control flex items-center justify-center text-ash-500 hover:text-white"
      >
        <X size={14} />
      </button>
    </div>
  );
}
