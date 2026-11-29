import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { FileCheck2, MailWarning, X } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '../../lib/firebase';
import { logout, onAuthStateChanged, recordLegalAcceptance, resendVerificationEmail } from '../../store/profile';
import { hasCurrentConsent, LEGAL_PATHS, MINIMUM_AGE, type LegalAcceptance, type LegalDocKind } from '../../legal/legal';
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
}

/**
 * Camada global da conta logada, montada fora das rotas:
 * 1. porteira de aceite: conta sem a versão atual dos Termos e da Política (login com
 *    Google/Apple pela primeira vez, conta antiga ou termos atualizados) só segue depois
 *    de aceitar; recusar encerra a sessão;
 * 2. aviso de e-mail não confirmado para contas de e-mail e senha.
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
        });
      },
      () => setProfile(null),
    );
  }, [user]);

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

  if (typeof document === 'undefined') return null;
  return createPortal(
    <>
      <AnimatePresence>
        {needsConsent && user && (
          <ConsentDialog key="consent" isUpdate={Boolean(profile?.legal?.termsVersion)} />
        )}
      </AnimatePresence>
      {user && !needsConsent && !onOpenPath && <VerifyEmailNotice user={user} />}
    </>,
    document.body,
  );
}

function ConsentDialog({ isUpdate }: { isUpdate: boolean }) {
  const { t } = useTranslation('common');
  const [read, setRead] = useState<Record<LegalDocKind, boolean>>({ terms: false, privacy: false });
  const [reader, setReader] = useState<LegalDocKind | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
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
    if (!accepted || !ageConfirmed) return;
    setBusy(true);
    setError(null);
    try {
      await recordLegalAcceptance({ ageConfirmed: true });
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
        className="relative w-full sm:max-w-md bg-surface-raised rounded-t-card sm:rounded-card shadow-panel p-6 sm:p-8 space-y-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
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
          <ConsentCheckbox id="consent-age" checked={ageConfirmed} onChange={setAgeConfirmed}>
            {t('legal.gate.ageLabel', { age: MINIMUM_AGE })}
          </ConsentCheckbox>
        </div>

        <AuthAlert message={error} />

        <div className="flex flex-col-reverse sm:flex-row gap-3 pt-1">
          <button type="button" onClick={() => void logout()} disabled={busy} className="lmb-btn lmb-btn-ghost flex-1 py-3 text-xs">
            {t('legal.gate.decline')}
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={busy || !accepted || !ageConfirmed}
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
