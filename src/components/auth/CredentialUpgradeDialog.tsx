import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { AtSign, KeyRound, Lock, MailCheck, ShieldCheck, Users } from 'lucide-react';
import type { User } from 'firebase/auth';
import { logout, resendUpgradeLink, upgradeLegacyCredentials, type CredentialUpgradeResult } from '../../store/profile';
import type { MergeResult } from '../../lib/accountMerge';
import { EASE_OUT } from '../../lib/motion';
import { AuthAlert, AuthField, ConsentCheckbox, PasswordField, SubmitButton, useToggle } from './authUi';
import {
  countPasswordBreaches,
  evaluatePassword,
  looksLikeEmail,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './passwordPolicy';
import PasswordRequirements, { confirmProblem, passwordProblem } from './PasswordRequirements';
import AccountMergePanel from './AccountMergePanel';

interface CredentialUpgradeDialogProps {
  user: User;
  displayName: string;
  /** E-mail já enviado numa tentativa anterior (users/{uid}.credentialUpgrade.pendingEmail). */
  pendingEmail: string | null;
}

type Mode = 'form' | 'waiting' | 'change' | 'merge' | 'merged';
type Fail = Extract<CredentialUpgradeResult, { ok: false }>;

/** Intervalo mínimo entre dois envios do link, para não esbarrar no limite do Firebase. */
const RESEND_COOLDOWN_S = 30;

/**
 * Atualização obrigatória das contas criadas pelo login antigo (ID de agente →
 * e-mail interno). A conta, os agentes e o progresso continuam os mesmos; muda o e-mail
 * de acesso e, se a pessoa quiser, a senha. Enquanto o link não é confirmado, a tela fica
 * no passo de espera, onde dá para enviar o link de novo ou trocar o endereço sem
 * refazer o formulário. Se o e-mail já é login de outra conta da pessoa, ela junta as duas.
 */
export default function CredentialUpgradeDialog({ user, displayName, pendingEmail }: CredentialUpgradeDialogProps) {
  const { t } = useTranslation('common');
  const { t: tPlayer } = useTranslation('player');
  const [mode, setMode] = useState<Mode>(pendingEmail ? 'waiting' : 'form');
  const [sentTo, setSentTo] = useState<string | null>(pendingEmail);
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [wantsNewPassword, setWantsNewPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPasswords, toggleShowPasswords, setShowPasswords] = useToggle(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; current?: string; password?: string; confirm?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [emailInUse, setEmailInUse] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [merged, setMerged] = useState<MergeResult | null>(null);

  const legacyId = (user.email ?? '').split('@')[0];
  const evaluation = useMemo(() => evaluatePassword(newPassword, [displayName, email, legacyId]), [newPassword, displayName, email, legacyId]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const validEmail = (value: string): string | undefined => {
    if (!value.trim()) return tPlayer('auth.field.emailRequired');
    if (!looksLikeEmail(value) || value.trim().toLowerCase().endsWith('@limboos.local')) return tPlayer('auth.field.emailInvalid');
    return undefined;
  };

  const handleFailure = (fail: Fail, target: string) => {
    if (fail.error === 'wrong_password') setErrors({ current: fail.message });
    else if (fail.error === 'email_in_use') {
      setErrors({ email: fail.message });
      setEmailInUse(target);
    } else if (fail.error === 'invalid_email') setErrors({ email: fail.message });
    else if (fail.error === 'weak_password') setErrors({ password: fail.message });
    else if (fail.error === 'requires_recent_login') {
      setNeedsPassword(true);
      setFormError(t('auth.upgrade.passwordNeeded'));
    } else setFormError(fail.message);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    const emailError = validEmail(email);
    if (emailError) next.email = emailError;
    if (!currentPassword) next.current = tPlayer('auth.field.passwordRequired');
    if (wantsNewPassword) {
      if (!evaluation.ok) next.password = passwordProblem(tPlayer, newPassword, evaluation.checks) ?? tPlayer('auth.field.passwordWeak');
      const confirmError = confirmProblem(tPlayer, newPassword, confirm);
      if (confirmError) next.confirm = confirmError;
      if (newPassword && newPassword === currentPassword) next.password = t('auth.upgrade.error.samePassword');
    }
    setErrors(next);
    setEmailInUse(null);
    if (Object.keys(next).length) return;

    setBusy(true);
    setFormError(null);
    setShowPasswords(false);
    if (wantsNewPassword) {
      const breaches = await countPasswordBreaches(newPassword);
      if (breaches && breaches > 0) {
        setBusy(false);
        setErrors({ password: tPlayer('auth.field.passwordBreached', { count: breaches }) });
        return;
      }
    }
    const target = email.trim().toLowerCase();
    const result = await upgradeLegacyCredentials({
      currentPassword,
      newEmail: email,
      newPassword: wantsNewPassword ? newPassword : undefined,
    });
    setBusy(false);
    if (!result.ok) return handleFailure(result as Fail, target);
    setSentTo(result.pendingEmail);
    setNewPassword('');
    setConfirm('');
    setCooldown(RESEND_COOLDOWN_S);
    setNotice(null);
    setMode('waiting');
  };

  /** Reenvio (mesmo e-mail) ou troca de endereço, sem mexer na senha. */
  const send = async (target: string) => {
    setBusy(true);
    setFormError(null);
    setNotice(null);
    const result = await resendUpgradeLink(target, needsPassword ? currentPassword : undefined);
    setBusy(false);
    if (!result.ok) return handleFailure(result as Fail, target.trim().toLowerCase());
    setSentTo(result.pendingEmail);
    setNeedsPassword(false);
    setCurrentPassword('');
    setCooldown(RESEND_COOLDOWN_S);
    setNotice(t('auth.upgrade.resent', { email: result.pendingEmail }));
    setMode('waiting');
  };

  const submitChange = (e: React.FormEvent) => {
    e.preventDefault();
    const emailError = validEmail(email);
    const next: typeof errors = {};
    if (emailError) next.email = emailError;
    if (needsPassword && !currentPassword) next.current = tPlayer('auth.field.passwordRequired');
    setErrors(next);
    setEmailInUse(null);
    if (Object.keys(next).length) return;
    void send(email);
  };

  const submitResendWithPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      setErrors({ current: tPlayer('auth.field.passwordRequired') });
      return;
    }
    if (sentTo) void send(sentTo);
  };

  const currentPasswordField = (
    <PasswordField
      id="upgrade-current"
      label={t('auth.upgrade.currentPassword')}
      icon={Lock}
      autoComplete="current-password"
      value={currentPassword}
      onChange={(e) => {
        setCurrentPassword(e.target.value);
        setErrors((p) => ({ ...p, current: undefined }));
      }}
      visible={showPasswords}
      onToggleVisible={toggleShowPasswords}
      fieldError={errors.current}
    />
  );

  const emailField = (
    <AuthField
      id="upgrade-email"
      label={t('auth.upgrade.emailLabel')}
      icon={AtSign}
      type="email"
      inputMode="email"
      autoComplete="email"
      autoCapitalize="none"
      spellCheck={false}
      placeholder={tPlayer('auth.placeholder.email')}
      value={email}
      onChange={(e) => {
        setEmail(e.target.value);
        setErrors((p) => ({ ...p, email: undefined }));
        setEmailInUse(null);
      }}
      fieldError={errors.email}
      hint={t('auth.upgrade.emailHint')}
    />
  );

  const mergeOffer = emailInUse && (
    <button
      type="button"
      onClick={() => {
        setFormError(null);
        setMode('merge');
      }}
      className="w-full flex items-center gap-3 rounded-control bg-surface-sunken hover:bg-white/5 px-4 py-3 text-left transition-colors"
    >
      <Users size={16} className="shrink-0 text-accent" aria-hidden />
      <span className="text-sm text-ash-200">{t('auth.upgrade.mergeOffer')}</span>
    </button>
  );

  const signOutButton = (
    <button type="button" onClick={() => void logout()} className="text-sm text-ash-400 hover:text-bone">
      {t('auth.upgrade.signOut')}
    </button>
  );

  const header = (Icon: typeof ShieldCheck, title: string, tone: 'accent' | 'ok' = 'accent') => (
    <>
      <div
        className={`w-11 h-11 rounded-card flex items-center justify-center ${tone === 'ok' ? 'bg-phosphor-500/10 text-phosphor-300' : 'bg-accent-20 text-accent'}`}
      >
        <Icon size={20} aria-hidden />
      </div>
      <h2 id="upgrade-title" className="text-display text-xl text-bone">{title}</h2>
    </>
  );

  let content: React.ReactNode;
  if (mode === 'merged') {
    content = (
      <div className="space-y-5" role="status">
        {header(MailCheck, t('auth.upgrade.mergedTitle'), 'ok')}
        <p className="text-sm leading-relaxed text-ash-300 break-words">
          {merged?.email ? t('auth.upgrade.mergedBody', { email: merged.email }) : t('auth.upgrade.mergedBodyNoEmail')}
        </p>
        <button type="button" onClick={() => window.location.reload()} className="lmb-btn lmb-btn-primary w-full py-3 text-xs">
          {t('auth.upgrade.mergedContinue')}
        </button>
      </div>
    );
  } else if (mode === 'merge') {
    content = (
      <div className="space-y-5">
        {header(Users, t('auth.upgrade.mergeTitle'))}
        <AccountMergePanel
          suggestedEmail={emailInUse ?? email}
          targetHasPassword
          busy={busy}
          setBusy={setBusy}
          onCancel={() => setMode('form')}
          onDone={(result) => {
            setMerged(result);
            setMode('merged');
          }}
        />
      </div>
    );
  } else if (mode === 'waiting') {
    content = (
      <div className="space-y-5">
        {header(MailCheck, t('auth.upgrade.waitingTitle'), 'ok')}
        <div className="space-y-2" role="status">
          <p className="text-sm leading-relaxed text-ash-300 break-words">{t('auth.upgrade.waitingBody', { email: sentTo })}</p>
          <p className="text-xs leading-relaxed text-ash-500">{t('auth.upgrade.waitingNext')}</p>
        </div>
        <AuthAlert tone="success" message={notice} />
        {needsPassword ? (
          <form onSubmit={submitResendWithPassword} noValidate className="space-y-4">
            {currentPasswordField}
            <AuthAlert message={formError} />
            <SubmitButton busy={busy} busyLabel={t('auth.upgrade.busy')}>
              {t('auth.upgrade.resend')}
            </SubmitButton>
          </form>
        ) : (
          <>
            <AuthAlert message={formError} />
            <button
              type="button"
              onClick={() => sentTo && void send(sentTo)}
              disabled={busy || cooldown > 0 || !sentTo}
              className="lmb-btn lmb-btn-primary w-full py-3 text-xs disabled:opacity-50"
            >
              {busy ? t('auth.upgrade.busy') : cooldown > 0 ? t('auth.upgrade.resendWait', { seconds: cooldown }) : t('auth.upgrade.resend')}
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            setEmail('');
            setErrors({});
            setFormError(null);
            setNotice(null);
            setMode('change');
          }}
          disabled={busy}
          className="lmb-btn lmb-btn-ghost w-full py-3 text-xs disabled:opacity-50"
        >
          {t('auth.upgrade.changeEmail')}
        </button>
        <div className="flex justify-end">{signOutButton}</div>
      </div>
    );
  } else if (mode === 'change') {
    content = (
      <form onSubmit={submitChange} noValidate className="space-y-5">
        {header(AtSign, t('auth.upgrade.changeTitle'))}
        <p className="text-sm leading-relaxed text-ash-300">{t('auth.upgrade.changeBody')}</p>
        {emailField}
        {mergeOffer}
        {needsPassword && currentPasswordField}
        <AuthAlert message={formError} />
        <SubmitButton busy={busy} busyLabel={t('auth.upgrade.busy')}>
          {t('auth.upgrade.changeSubmit')}
        </SubmitButton>
        <div className="flex justify-between gap-3">
          <button type="button" onClick={() => setMode('waiting')} className="text-sm text-ash-400 hover:text-bone">
            {t('auth.upgrade.backToWaiting')}
          </button>
          {signOutButton}
        </div>
      </form>
    );
  } else {
    content = (
      <form onSubmit={submit} noValidate className="space-y-5">
        {header(ShieldCheck, t('auth.upgrade.title'))}
        <div className="space-y-2">
          <p className="text-sm leading-relaxed text-ash-300">{t('auth.upgrade.body', { id: legacyId })}</p>
          <p className="text-xs leading-relaxed text-ash-500">{t('auth.upgrade.keepData')}</p>
        </div>

        {/* Gerenciadores de senha associam a senha ao e-mail novo. */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />

        {emailField}
        {mergeOffer}
        {currentPasswordField}

        <div className="space-y-2">
          <ConsentCheckbox id="upgrade-wants-password" checked={wantsNewPassword} onChange={setWantsNewPassword}>
            {t('auth.upgrade.newPasswordToggle')}
          </ConsentCheckbox>
          {!wantsNewPassword && <p className="pl-8 text-xs leading-relaxed text-ash-500">{t('auth.upgrade.newPasswordOptional')}</p>}
        </div>

        {wantsNewPassword && (
          <>
            <PasswordField
              id="upgrade-new"
              label={tPlayer('auth.field.newPassword')}
              icon={KeyRound}
              autoComplete="new-password"
              maxLength={PASSWORD_MAX_LENGTH}
              placeholder={tPlayer('auth.placeholder.newPassword', { min: PASSWORD_MIN_LENGTH })}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                setErrors((p) => ({ ...p, password: undefined }));
              }}
              visible={showPasswords}
              onToggleVisible={toggleShowPasswords}
              fieldError={errors.password}
            />
            <PasswordField
              id="upgrade-confirm"
              label={tPlayer('auth.field.confirmPassword')}
              icon={KeyRound}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
                setErrors((p) => ({ ...p, confirm: undefined }));
              }}
              visible={showPasswords}
              onToggleVisible={toggleShowPasswords}
              fieldError={errors.confirm}
            />
            <PasswordRequirements password={newPassword} confirm={confirm} evaluation={evaluation} />
          </>
        )}
        <AuthAlert message={formError} />
        <SubmitButton busy={busy} busyLabel={t('auth.upgrade.busy')}>
          {t('auth.upgrade.submit')}
        </SubmitButton>
        <div className="flex justify-between gap-3">
          {sentTo ? (
            <button type="button" onClick={() => setMode('waiting')} className="text-sm text-ash-400 hover:text-bone">
              {t('auth.upgrade.backToWaiting')}
            </button>
          ) : (
            <span />
          )}
          {signOutButton}
        </div>
      </form>
    );
  }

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
        aria-labelledby="upgrade-title"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.26, ease: EASE_OUT }}
        className="relative w-full sm:max-w-md max-h-[94dvh] overflow-y-auto custom-scrollbar bg-surface-raised rounded-t-card sm:rounded-card shadow-panel p-6 sm:p-8 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        {content}
      </motion.div>
    </motion.div>
  );
}
