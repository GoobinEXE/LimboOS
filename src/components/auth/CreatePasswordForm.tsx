import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound } from 'lucide-react';
import { addPasswordToAccount } from '../../store/profile';
import { AuthAlert, PasswordField, SubmitButton, useToggle } from './authUi';
import { countPasswordBreaches, evaluatePassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './passwordPolicy';
import PasswordRequirements, { confirmProblem, passwordProblem } from './PasswordRequirements';

/**
 * Cria a senha de uma conta que só entra pelo Google ou pela Apple. O login passa a
 * aceitar também o e-mail da conta com essa senha (mesma conta, mesmo progresso).
 */
export default function CreatePasswordForm({
  email,
  displayName,
  idPrefix,
  onDone,
  busy,
  setBusy,
  hideIntro,
}: {
  hideIntro?: boolean;
  email: string;
  displayName?: string;
  idPrefix: string;
  onDone?: () => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const { t } = useTranslation('player');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, toggleVisible, setVisible] = useToggle(false);
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const evaluation = useMemo(() => evaluatePassword(password, [displayName ?? '', email]), [password, displayName, email]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!evaluation.ok) next.password = passwordProblem(t, password, evaluation.checks) ?? t('auth.field.passwordWeak');
    const confirmError = confirmProblem(t, password, confirm);
    if (confirmError) next.confirm = confirmError;
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length > 0) {
      document.getElementById(`${idPrefix}-${next.password ? 'password' : 'confirm'}`)?.focus();
      return;
    }
    setVisible(false);
    setBusy(true);
    const breaches = await countPasswordBreaches(password);
    if (breaches && breaches > 0) {
      setBusy(false);
      setErrors({ password: t('auth.field.passwordBreached', { count: breaches }) });
      return;
    }
    const result = await addPasswordToAccount(password);
    setBusy(false);
    if (!result.ok) {
      const fail = result as Extract<typeof result, { ok: false }>;
      if (fail.error === 'weak_password') setErrors({ password: fail.message });
      else setFormError(fail.message);
      return;
    }
    setPassword('');
    setConfirm('');
    setDone(true);
    onDone?.();
  };

  if (done) {
    return <AuthAlert tone="success" message={t('accountSecurity.createPassword.done', { email })} />;
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {/* Gerenciadores de senha associam a senha nova ao e-mail da conta. */}
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      {!hideIntro && (
        <p className="text-sm leading-relaxed text-ash-300 break-words">{t('accountSecurity.createPassword.body', { email })}</p>
      )}
      <PasswordField
        id={`${idPrefix}-password`}
        label={t('auth.field.newPassword')}
        icon={KeyRound}
        autoComplete="new-password"
        maxLength={PASSWORD_MAX_LENGTH}
        placeholder={t('auth.placeholder.newPassword', { min: PASSWORD_MIN_LENGTH })}
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          setErrors((p) => ({ ...p, password: undefined }));
        }}
        visible={visible}
        onToggleVisible={toggleVisible}
        fieldError={errors.password}
      />
      <PasswordField
        id={`${idPrefix}-confirm`}
        label={t('auth.field.confirmPassword')}
        icon={KeyRound}
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => {
          setConfirm(e.target.value);
          setErrors((p) => ({ ...p, confirm: undefined }));
        }}
        visible={visible}
        onToggleVisible={toggleVisible}
        fieldError={errors.confirm}
      />
      <PasswordRequirements password={password} confirm={confirm} evaluation={evaluation} />
      <AuthAlert message={formError} />
      <SubmitButton busy={busy} busyLabel={t('accountSecurity.saving')}>
        {t('accountSecurity.createPassword.submit')}
      </SubmitButton>
    </form>
  );
}
