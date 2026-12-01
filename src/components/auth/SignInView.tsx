import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AtSign, Lock, Terminal } from 'lucide-react';
import { signInWithEmail } from '../../store/profile';
import type { MasterAccount } from '../../types/player';
import { AuthAlert, AuthField, PasswordField, SubmitButton, TextAction, useToggle } from './authUi';
import { looksLikeEmail } from './passwordPolicy';
import { takeSignInNotice } from '../../legal/signInNotice';

interface SignInViewProps {
  busy: boolean;
  setBusy: (busy: boolean) => void;
  externalError: string | null;
  onSuccess: (account: MasterAccount) => void;
  onForgot: (identifier: string) => void;
  initialIdentifier?: string;
}

export default function SignInView({ busy, setBusy, externalError, onSuccess, onForgot, initialIdentifier = '' }: SignInViewProps) {
  const { t } = useTranslation('player');
  // Depois de migrar uma conta antiga, o login abre com o e-mail novo e um recado.
  const [notice] = useState(() => takeSignInNotice());
  const startIdentifier = initialIdentifier || notice?.email || '';
  const [legacy, toggleLegacy] = useToggle(Boolean(startIdentifier && !startIdentifier.includes('@')));
  const [identifier, setIdentifier] = useState(startIdentifier);
  const [password, setPassword] = useState('');
  const [showPassword, toggleShowPassword, setShowPassword] = useToggle(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ identifier?: string; password?: string }>({});
  const identifierRef = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = identifier.trim();
    const next: typeof fieldError = {};
    if (!value) next.identifier = legacy ? t('auth.field.legacyRequired') : t('auth.field.emailRequired');
    else if (!legacy && !looksLikeEmail(value)) next.identifier = t('auth.field.emailInvalid');
    if (!password) next.password = t('auth.field.passwordRequired');
    setFieldError(next);
    if (next.identifier || next.password) {
      identifierRef.current?.focus();
      return;
    }

    setError(null);
    setShowPassword(false);
    setBusy(true);
    const result = await signInWithEmail(value, password);
    setBusy(false);
    if (!result.ok) {
      const fail = result as Extract<typeof result, { ok: false }>;
      setError(fail.message);
      return;
    }
    onSuccess(result.account);
  };

  const shownError = error ?? externalError;

  return (
    <form onSubmit={submit} noValidate className="space-y-6" aria-describedby={shownError ? 'signin-error' : undefined}>
      <h2 className="text-display text-xl text-bone">{t('auth.signin.title')}</h2>

      <AuthField
        ref={identifierRef}
        key={legacy ? 'legacy' : 'email'}
        id="signin-identifier"
        label={legacy ? t('auth.field.legacyId') : t('auth.field.email')}
        icon={legacy ? Terminal : AtSign}
        type={legacy ? 'text' : 'email'}
        inputMode={legacy ? 'text' : 'email'}
        autoComplete={legacy ? 'username' : 'email'}
        autoCapitalize="none"
        spellCheck={false}
        placeholder={legacy ? t('auth.placeholder.legacyId') : t('auth.placeholder.email')}
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
        fieldError={fieldError.identifier}
      />

      <div className="space-y-2">
        <PasswordField
          id="signin-password"
          label={t('auth.field.password')}
          icon={Lock}
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          visible={showPassword}
          onToggleVisible={toggleShowPassword}
          fieldError={fieldError.password}
        />
        <div className="flex justify-end">
          <TextAction onClick={() => onForgot(legacy ? '' : identifier.trim())} disabled={busy}>
            {t('auth.signin.forgot')}
          </TextAction>
        </div>
      </div>

      {notice && !shownError && (
        <AuthAlert
          tone="success"
          message={t(notice.kind === 'accountsMerged' ? 'auth.signin.accountsMerged' : 'auth.signin.credentialsUpdated', { email: notice.email })}
        />
      )}
      <AuthAlert id="signin-error" message={shownError} />

      <SubmitButton busy={busy} busyLabel={t('auth.signin.busy')}>
        {t('auth.signin.submit')}
      </SubmitButton>

      <div className="text-center">
        <TextAction
          className="text-xs text-ash-400 hover:text-bone"
          onClick={() => {
            toggleLegacy();
            setIdentifier('');
            setFieldError({});
          }}
        >
          {legacy ? t('auth.signin.useEmail') : t('auth.signin.useLegacy')}
        </TextAction>
      </div>
    </form>
  );
}
