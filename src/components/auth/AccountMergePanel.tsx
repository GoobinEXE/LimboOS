import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AtSign, Lock, Users } from 'lucide-react';
import {
  confirmMerge,
  previewMerge,
  signInToOtherAccount,
  type MergePreview,
  type MergeResult,
  type OtherAccountMethod,
} from '../../lib/accountMerge';
import { confirmCurrentIdentity } from '../../store/profile';
import { AuthAlert, AuthField, OrDivider, PasswordField, ProviderButtons, SubmitButton, useToggle } from './authUi';

type Step = 'signin' | 'preview' | 'reauth' | 'done';

function errorCode(err: unknown): string {
  return (err as { code?: string })?.code ?? '';
}

function errorReason(err: unknown): string | undefined {
  return (err as { details?: { reason?: string } })?.details?.reason;
}

/**
 * Junta outra conta da mesma pessoa na conta atual. A pessoa entra na outra conta
 * (Google, Apple ou e-mail e senha) sem sair desta, vê o que vai ser trazido e confirma.
 * A outra conta é apagada depois que tudo foi movido.
 */
export default function AccountMergePanel({
  suggestedEmail,
  targetHasPassword,
  onDone,
  onCancel,
  busy,
  setBusy,
}: {
  suggestedEmail?: string;
  targetHasPassword: boolean;
  onDone: (result: MergeResult) => void;
  onCancel?: () => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const { t } = useTranslation('common');
  const [step, setStep] = useState<Step>('signin');
  const [email, setEmail] = useState(suggestedEmail ?? '');
  const [password, setPassword] = useState('');
  const [targetPassword, setTargetPassword] = useState('');
  const [visible, toggleVisible] = useToggle(false);
  const [sourceToken, setSourceToken] = useState<string | null>(null);
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const describeError = (err: unknown): string => {
    const code = errorCode(err);
    const reason = errorReason(err);
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') {
      return t('auth.error.cancelled');
    }
    if (code === 'auth/popup-blocked') return t('auth.error.popupBlocked');
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' || code === 'auth/invalid-login-credentials') {
      return t('auth.merge.error.otherLogin');
    }
    if (reason === 'same-account') return t('auth.merge.error.sameAccount');
    if (reason === 'source-owns-workspace') return t('auth.merge.error.ownsWorkspace');
    if (reason === 'source-email-unverified') return t('auth.merge.error.sourceUnverified');
    if (reason === 'target-email-unverified') return t('auth.merge.error.targetUnverified');
    if (reason === 'source-login-invalid') return t('auth.merge.error.otherLogin');
    if (code === 'auth/network-request-failed' || code === 'functions/unavailable') return t('auth.error.network');
    return t('auth.merge.error.generic');
  };

  const signIn = async (method: OtherAccountMethod) => {
    setBusy(true);
    setError(null);
    try {
      const token = await signInToOtherAccount(method);
      const info = await previewMerge(token);
      setSourceToken(token);
      setPreview(info);
      setPassword('');
      setStep('preview');
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const merge = async () => {
    if (!sourceToken) return;
    setBusy(true);
    setError(null);
    try {
      const result = await confirmMerge(sourceToken);
      setStep('done');
      onDone(result);
    } catch (err) {
      if (errorReason(err) === 'requires-recent-login') {
        // A sessão desta conta ficou velha: confirma a identidade e tenta de novo.
        setStep('reauth');
      } else {
        setError(describeError(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const reauthAndMerge = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    const result = await confirmCurrentIdentity(targetHasPassword ? targetPassword : undefined);
    setBusy(false);
    if (!result.ok) {
      setError((result as Extract<typeof result, { ok: false }>).message);
      return;
    }
    setTargetPassword('');
    await merge();
  };

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError(t('auth.merge.error.fillBoth'));
      return;
    }
    void signIn({ kind: 'password', email, password });
  };

  if (step === 'done') {
    return <AuthAlert tone="success" message={t('auth.merge.done')} />;
  }

  if (step === 'preview' && preview) {
    const characters = preview.characters.length > 0 ? preview.characters.join(', ') : t('auth.merge.noCharacters');
    return (
      <div className="space-y-4">
        <div className="rounded-card bg-surface-sunken/60 shadow-hairline px-4 py-3.5 space-y-2">
          <p className="text-protocol text-ash-400">{t('auth.merge.previewTitle')}</p>
          <p className="text-sm text-bone break-all">{preview.email ?? t('auth.merge.noEmail')}</p>
          <dl className="text-xs leading-relaxed text-ash-300 space-y-1">
            <div className="flex gap-2">
              <dt className="text-ash-500 shrink-0">{t('auth.merge.agents')}</dt>
              <dd className="min-w-0 break-words">{characters}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-ash-500 shrink-0">{t('auth.merge.tables')}</dt>
              <dd>{preview.tables}</dd>
            </div>
          </dl>
        </div>
        {preview.ownsWorkspace ? (
          <AuthAlert message={t('auth.merge.error.ownsWorkspace')} />
        ) : (
          <p className="text-sm leading-relaxed text-ash-300">{t('auth.merge.explain')}</p>
        )}
        <AuthAlert message={error} />
        {!preview.ownsWorkspace && (
          <button
            type="button"
            onClick={() => void merge()}
            disabled={busy}
            className="lmb-btn lmb-btn-primary w-full py-3 text-xs disabled:opacity-50"
          >
            {busy ? t('auth.merge.busy') : t('auth.merge.confirm')}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setStep('signin');
            setPreview(null);
            setSourceToken(null);
            setError(null);
          }}
          disabled={busy}
          className="lmb-btn lmb-btn-ghost w-full py-3 text-xs disabled:opacity-50"
        >
          {t('auth.merge.otherAccount')}
        </button>
      </div>
    );
  }

  if (step === 'reauth') {
    return (
      <form onSubmit={reauthAndMerge} noValidate className="space-y-4">
        <p className="text-sm leading-relaxed text-ash-300">{t('auth.merge.reauthBody')}</p>
        {targetHasPassword ? (
          <>
            <PasswordField
              id="merge-target-password"
              label={t('auth.merge.thisPassword')}
              icon={Lock}
              autoComplete="current-password"
              value={targetPassword}
              onChange={(e) => setTargetPassword(e.target.value)}
              visible={visible}
              onToggleVisible={toggleVisible}
            />
            <AuthAlert message={error} />
            <SubmitButton busy={busy} busyLabel={t('auth.merge.busy')}>
              {t('auth.merge.confirm')}
            </SubmitButton>
          </>
        ) : (
          <>
            <AuthAlert message={error} />
            <button
              type="button"
              onClick={() => void reauthAndMerge()}
              disabled={busy}
              className="lmb-btn lmb-btn-primary w-full py-3 text-xs disabled:opacity-50"
            >
              {busy ? t('auth.merge.busy') : t('auth.merge.confirm')}
            </button>
          </>
        )}
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="w-8 h-8 rounded-control bg-surface-sunken flex items-center justify-center shrink-0 text-primary">
          <Users size={14} aria-hidden />
        </span>
        <p className="text-sm leading-relaxed text-ash-300">{t('auth.merge.intro')}</p>
      </div>
      <ProviderButtons disabled={busy} onSelect={(provider) => void signIn({ kind: provider })} />
      <OrDivider label={t('auth.merge.orPassword')} />
      <form onSubmit={submitPassword} noValidate className="space-y-4">
        <AuthField
          id="merge-email"
          label={t('auth.merge.otherEmail')}
          icon={AtSign}
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <PasswordField
          id="merge-password"
          label={t('auth.merge.otherPassword')}
          icon={Lock}
          autoComplete="off"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          visible={visible}
          onToggleVisible={toggleVisible}
        />
        <AuthAlert message={error} />
        <SubmitButton busy={busy} busyLabel={t('auth.merge.checking')}>
          {t('auth.merge.signInOther')}
        </SubmitButton>
      </form>
      {onCancel && (
        <button type="button" onClick={onCancel} disabled={busy} className="text-sm text-ash-400 hover:text-bone disabled:opacity-50">
          {t('auth.merge.cancel')}
        </button>
      )}
    </div>
  );
}
