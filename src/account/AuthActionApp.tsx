import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AtSign, CheckCircle2, KeyRound, Lock, XCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { EASE_OUT } from '../lib/motion';
import {
  applyActionCode,
  checkActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import RetroSpinner from '../components/player/RetroSpinner';
import { AuthAlert, PasswordField, SubmitButton, useToggle } from '../components/auth/authUi';
import {
  countPasswordBreaches,
  evaluatePassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../components/auth/passwordPolicy';
import PasswordRequirements, { confirmProblem, passwordProblem } from '../components/auth/PasswordRequirements';
import { requestPasswordReset } from '../store/profile';

type Phase =
  | { kind: 'loading' }
  | { kind: 'reset'; email: string }
  | { kind: 'done'; titleKey: string; bodyKey: string; email?: string }
  | { kind: 'error'; messageKey: string };

function codeErrorKey(err: unknown): string {
  const code = (err as { code?: string }).code ?? '';
  if (code === 'auth/expired-action-code') return 'account.action.error.expired';
  if (code === 'auth/invalid-action-code') return 'account.action.error.used';
  if (code === 'auth/user-disabled') return 'account.action.error.disabled';
  if (code === 'auth/user-not-found') return 'account.action.error.notFound';
  if (code.startsWith('auth/network')) return 'account.action.error.network';
  return 'account.action.error.generic';
}

/**
 * Destino dos links enviados pelo Firebase Auth (configure a URL de ação personalizada
 * do console para https://limboos.web.app/conta/acao). Trata redefinição de senha,
 * confirmação de e-mail, troca de e-mail e reversão de troca de e-mail, sempre dentro do app.
 */
export default function AuthActionApp() {
  const { t } = useTranslation('common');
  const [params] = useSearchParams();
  const mode = params.get('mode');
  const oobCode = params.get('oobCode') ?? '';
  const continueUrl = useMemo(() => safeContinueUrl(params.get('continueUrl')), [params]);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    // Não deixa o código vazar por Referer nem ficar no histórico.
    window.history.replaceState(null, '', '/conta/acao');
    if (!oobCode) {
      setPhase({ kind: 'error', messageKey: 'account.action.error.missing' });
      return;
    }
    void (async () => {
      try {
        if (mode === 'resetPassword') {
          const email = await verifyPasswordResetCode(auth, oobCode);
          setPhase({ kind: 'reset', email });
        } else if (mode === 'verifyEmail') {
          await applyActionCode(auth, oobCode);
          await auth.currentUser?.reload().catch(() => undefined);
          setPhase({ kind: 'done', titleKey: 'account.action.verified.title', bodyKey: 'account.action.verified.body' });
        } else if (mode === 'verifyAndChangeEmail') {
          // Link de verifyBeforeUpdateEmail (conta antiga trocando o e-mail interno). A troca encerra a sessão.
          const info = await checkActionCode(auth, oobCode);
          await applyActionCode(auth, oobCode);
          const email = info.data.email ?? '';
          setPhase({ kind: 'done', titleKey: 'account.action.emailChanged.title', bodyKey: 'account.action.emailChanged.body', email });
        } else if (mode === 'recoverEmail') {
          const info = await checkActionCode(auth, oobCode);
          await applyActionCode(auth, oobCode);
          const email = info.data.email ?? '';
          setPhase({ kind: 'done', titleKey: 'account.action.recovered.title', bodyKey: 'account.action.recovered.body', email });
          if (email) void requestPasswordReset(email);
        } else {
          setPhase({ kind: 'error', messageKey: 'account.action.error.unknownMode' });
        }
      } catch (err) {
        setPhase({ kind: 'error', messageKey: codeErrorKey(err) });
      }
    })();
  }, [mode, oobCode]);

  return (
    <div className="min-h-dvh w-full flex items-start sm:items-center justify-center bg-surface relative overflow-y-auto pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] px-4">
      <div className="noise-overlay" />
      <div className="scanlines" />
      <div className="vignette" />
      <motion.main
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: EASE_OUT }}
        className="relative w-full max-w-md my-auto"
      >
        <div className="bg-surface-raised rounded-card shadow-panel overflow-hidden">
          <header className="px-6 sm:px-8 pt-6 pb-4 border-b border-border-subtle">
            <span className="text-display text-2xl text-bone">
              {t('brand.limbo')}
              <span className="text-accent">{t('brand.os')}</span>
            </span>
          </header>

          <div className="px-6 sm:px-8 py-6 sm:py-7">
            {phase.kind === 'loading' && (
              <div className="flex items-center gap-3 text-ash-400 py-6" role="status">
                <RetroSpinner size="sm" />
                <span className="text-sm">{t('account.action.checking')}</span>
              </div>
            )}

            {phase.kind === 'reset' && (
              <ResetPasswordForm
                email={phase.email}
                oobCode={oobCode}
                onDone={() => setPhase({ kind: 'done', titleKey: 'account.action.reset.doneTitle', bodyKey: 'account.action.reset.doneBody' })}
                onError={(messageKey) => setPhase({ kind: 'error', messageKey })}
              />
            )}

            {phase.kind === 'done' && (
              <div className="space-y-5" role="status">
                <StateIcon tone="ok" />
                <div className="space-y-2">
                  <h1 className="text-display text-xl text-bone">{t(phase.titleKey)}</h1>
                  <p className="text-sm leading-relaxed text-ash-300 break-words">{t(phase.bodyKey, { email: phase.email })}</p>
                </div>
                <ContinueLink href={continueUrl} />
              </div>
            )}

            {phase.kind === 'error' && (
              <div className="space-y-5" role="alert">
                <StateIcon tone="error" />
                <div className="space-y-2">
                  <h1 className="text-display text-xl text-bone">{t('account.action.error.title')}</h1>
                  <p className="text-sm leading-relaxed text-ash-300">{t(phase.messageKey)}</p>
                </div>
                <ContinueLink href="/" />
              </div>
            )}
          </div>
        </div>
      </motion.main>
    </div>
  );
}

function StateIcon({ tone }: { tone: 'ok' | 'error' | 'accent' }) {
  const Icon = tone === 'ok' ? CheckCircle2 : tone === 'error' ? XCircle : KeyRound;
  const cls = tone === 'ok'
    ? 'bg-phosphor-500/10 text-phosphor-300'
    : tone === 'error'
      ? 'bg-error-container/30 text-error'
      : 'bg-accent-20 text-accent';
  return (
    <div className={`w-11 h-11 rounded-card flex items-center justify-center ${cls}`}>
      <Icon size={20} aria-hidden />
    </div>
  );
}

function ContinueLink({ href }: { href: string }) {
  const { t } = useTranslation('common');
  const internal = href.startsWith('/');
  const cls = 'lmb-btn lmb-btn-solid w-full py-4 text-xs font-display font-bold uppercase tracking-[0.1em]';
  return internal ? (
    <Link to={href} className={cls}>{t('account.action.continue')}</Link>
  ) : (
    <a href={href} className={cls}>{t('account.action.continue')}</a>
  );
}

/** Aceita só voltar para a própria origem, para o link não virar redirecionamento aberto. */
function safeContinueUrl(raw: string | null): string {
  if (!raw) return '/';
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return '/';
    return `${url.pathname}${url.search}${url.hash}` || '/';
  } catch {
    return '/';
  }
}

function ResetPasswordForm({
  email,
  oobCode,
  onDone,
  onError,
}: {
  email: string;
  oobCode: string;
  onDone: () => void;
  onError: (messageKey: string) => void;
}) {
  const { t } = useTranslation('common');
  const { t: tPlayer } = useTranslation('player');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, toggleVisible] = useToggle(false);
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<{ password?: string; confirm?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const evaluation = useMemo(() => evaluatePassword(password, [email]), [password, email]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof fieldError = {};
    if (!evaluation.ok) next.password = passwordProblem(tPlayer, password, evaluation.checks) ?? tPlayer('auth.field.passwordWeak');
    const confirmError = confirmProblem(tPlayer, password, confirm);
    if (confirmError) next.confirm = confirmError;
    setFieldError(next);
    if (next.password || next.confirm) return;
    setBusy(true);
    setError(null);
    const breaches = await countPasswordBreaches(password);
    if (breaches && breaches > 0) {
      setBusy(false);
      setFieldError({ password: tPlayer('auth.field.passwordBreached', { count: breaches }) });
      return;
    }
    try {
      await confirmPasswordReset(auth, oobCode, password);
      onDone();
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') {
        setFieldError({ password: t('auth.error.weakPassword') });
      } else if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
        onError(codeErrorKey(err));
      } else {
        setError(t('auth.error.unexpected', { code }));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="space-y-4">
        <StateIcon tone="accent" />
        <div className="space-y-2">
          <h1 className="text-display text-xl text-bone">{t('account.action.reset.title')}</h1>
          <p className="text-sm leading-relaxed text-ash-300">{t('account.action.reset.body')}</p>
        </div>
        <div className="flex items-center gap-2.5 rounded-control bg-surface-sunken px-3 py-2.5">
          <AtSign size={14} className="shrink-0 text-ash-500" aria-hidden />
          <span className="text-mono-ui text-[12px] text-ash-200 break-all">{email}</span>
        </div>
      </div>
      {/* Campo oculto para o gerenciador de senhas associar a nova senha à conta certa. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      <PasswordField
        id="reset-password"
        label={tPlayer('auth.field.newPassword')}
        icon={Lock}
        autoComplete="new-password"
        maxLength={PASSWORD_MAX_LENGTH}
        autoFocus
        placeholder={tPlayer('auth.placeholder.newPassword', { min: PASSWORD_MIN_LENGTH })}
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          setFieldError((p) => ({ ...p, password: undefined }));
        }}
        visible={visible}
        onToggleVisible={toggleVisible}
        fieldError={fieldError.password}
      />
      <PasswordField
        id="reset-confirm"
        label={tPlayer('auth.field.confirmPassword')}
        icon={KeyRound}
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => {
          setConfirm(e.target.value);
          setFieldError((p) => ({ ...p, confirm: undefined }));
        }}
        visible={visible}
        onToggleVisible={toggleVisible}
        fieldError={fieldError.confirm}
      />
      <PasswordRequirements password={password} confirm={confirm} evaluation={evaluation} />
      <AuthAlert message={error} />
      <SubmitButton busy={busy} busyLabel={t('account.action.reset.busy')}>
        {t('account.action.reset.submit')}
      </SubmitButton>
    </form>
  );
}
