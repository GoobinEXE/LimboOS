import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { AtSign, KeyRound, Lock, MailCheck, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import { logout, upgradeLegacyCredentials } from '../../store/profile';
import { EASE_OUT } from '../../lib/motion';
import { AuthAlert, AuthField, PasswordField, SubmitButton, useToggle } from './authUi';
import {
  countPasswordBreaches,
  evaluatePassword,
  looksLikeEmail,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './passwordPolicy';
import PasswordRequirements, { confirmProblem, passwordProblem } from './PasswordRequirements';

interface CredentialUpgradeDialogProps {
  user: User;
  displayName: string;
  /** E-mail já enviado numa tentativa anterior (users/{uid}.credentialUpgrade.pendingEmail). */
  pendingEmail: string | null;
}

/**
 * Atualização obrigatória das contas criadas pelo login antigo (ID de agente →
 * e-mail interno). A conta, os agentes e o progresso continuam os mesmos; só o e-mail
 * de acesso e a senha mudam. Enquanto o link não é confirmado, a tela fica no passo
 * de espera e a pessoa pode reenviar ou trocar o endereço.
 */
export default function CredentialUpgradeDialog({ user, displayName, pendingEmail }: CredentialUpgradeDialogProps) {
  const { t } = useTranslation('common');
  const { t: tPlayer } = useTranslation('player');
  const [mode, setMode] = useState<'form' | 'waiting'>(pendingEmail ? 'waiting' : 'form');
  const [sentTo, setSentTo] = useState<string | null>(pendingEmail);
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPasswords, toggleShowPasswords, setShowPasswords] = useToggle(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; current?: string; password?: string; confirm?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);

  const legacyId = (user.email ?? '').split('@')[0];
  const evaluation = useMemo(() => evaluatePassword(newPassword, [displayName, email, legacyId]), [newPassword, displayName, email, legacyId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!email.trim()) next.email = tPlayer('auth.field.emailRequired');
    else if (!looksLikeEmail(email) || email.trim().toLowerCase().endsWith('@limboos.local')) next.email = tPlayer('auth.field.emailInvalid');
    if (!currentPassword) next.current = tPlayer('auth.field.passwordRequired');
    if (!evaluation.ok) next.password = passwordProblem(tPlayer, newPassword, evaluation.checks) ?? tPlayer('auth.field.passwordWeak');
    const confirmError = confirmProblem(tPlayer, newPassword, confirm);
    if (confirmError) next.confirm = confirmError;
    if (newPassword && newPassword === currentPassword) next.password = t('auth.upgrade.error.samePassword');
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    setFormError(null);
    setShowPasswords(false);
    const breaches = await countPasswordBreaches(newPassword);
    if (breaches && breaches > 0) {
      setBusy(false);
      setErrors({ password: tPlayer('auth.field.passwordBreached', { count: breaches }) });
      return;
    }
    const result = await upgradeLegacyCredentials({ currentPassword, newEmail: email, newPassword });
    setBusy(false);
    if (!result.ok) {
      const fail = result as Extract<typeof result, { ok: false }>;
      if (fail.error === 'wrong_password') setErrors({ current: fail.message });
      else if (fail.error === 'email_in_use' || fail.error === 'invalid_email') setErrors({ email: fail.message });
      else if (fail.error === 'weak_password') setErrors({ password: fail.message });
      else setFormError(fail.message);
      return;
    }
    setSentTo(result.pendingEmail);
    setCurrentPassword('');
    setNewPassword('');
    setConfirm('');
    setMode('waiting');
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
        aria-labelledby="upgrade-title"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.26, ease: EASE_OUT }}
        className="relative w-full sm:max-w-md max-h-[94dvh] overflow-y-auto custom-scrollbar bg-surface-raised rounded-t-card sm:rounded-card shadow-panel p-6 sm:p-8 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        {mode === 'form' ? (
          <form onSubmit={submit} noValidate className="space-y-5">
            <div className="w-11 h-11 rounded-card bg-accent-20 flex items-center justify-center text-accent">
              <ShieldCheck size={20} aria-hidden />
            </div>
            <div className="space-y-2">
              <h2 id="upgrade-title" className="text-display text-xl text-bone">{t('auth.upgrade.title')}</h2>
              <p className="text-sm leading-relaxed text-ash-300">{t('auth.upgrade.body', { id: legacyId })}</p>
              <p className="text-xs leading-relaxed text-ash-500">{t('auth.upgrade.keepData')}</p>
            </div>

            {/* Gerenciadores de senha associam a nova senha ao e-mail novo. */}
            <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />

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
              }}
              fieldError={errors.email}
              hint={t('auth.upgrade.emailHint')}
            />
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
              hint={tPlayer('auth.field.passwordHint')}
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
              <button type="button" onClick={() => void logout()} className="text-sm text-ash-400 hover:text-bone">
                {t('auth.upgrade.signOut')}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-5" role="status">
            <div className="w-11 h-11 rounded-card bg-phosphor-500/10 flex items-center justify-center text-phosphor-300">
              <MailCheck size={20} aria-hidden />
            </div>
            <div className="space-y-2">
              <h2 id="upgrade-title" className="text-display text-xl text-bone">{t('auth.upgrade.waitingTitle')}</h2>
              <p className="text-sm leading-relaxed text-ash-300 break-words">{t('auth.upgrade.waitingBody', { email: sentTo })}</p>
              <p className="text-xs leading-relaxed text-ash-500">{t('auth.upgrade.waitingNext')}</p>
            </div>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setMode('form')}
                className="lmb-btn lmb-btn-primary w-full py-3 text-xs"
              >
                {t('auth.upgrade.resendOrChange')}
              </button>
              <button type="button" onClick={() => void logout()} className="lmb-btn lmb-btn-ghost w-full py-3 text-xs">
                {t('auth.upgrade.signOut')}
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
