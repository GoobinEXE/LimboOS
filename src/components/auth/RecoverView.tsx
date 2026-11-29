import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AtSign, MailCheck } from 'lucide-react';
import { requestPasswordReset } from '../../store/profile';
import { AuthAlert, AuthField, SubmitButton, TextAction } from './authUi';
import { looksLikeEmail } from './passwordPolicy';

const RESEND_COOLDOWN_S = 60;

interface RecoverViewProps {
  busy: boolean;
  setBusy: (busy: boolean) => void;
  initialEmail?: string;
  onBack: (email: string) => void;
}

/** Recuperação de senha por link no e-mail. A resposta é a mesma para e-mail com ou sem conta. */
export default function RecoverView({ busy, setBusy, initialEmail = '', onBack }: RecoverViewProps) {
  const { t } = useTranslation('player');
  const [email, setEmail] = useState(initialEmail);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const send = async (target: string) => {
    setError(null);
    setBusy(true);
    const result = await requestPasswordReset(target);
    setBusy(false);
    if (!result.ok) {
      const fail = result as Extract<typeof result, { ok: false }>;
      if (fail.error === 'invalid_email' || fail.error === 'legacy') setFieldError(fail.message);
      else setError(fail.message);
      return;
    }
    setSentTo(target.trim().toLowerCase());
    setCooldown(RESEND_COOLDOWN_S);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!value) return setFieldError(t('auth.field.emailRequired'));
    if (!value.includes('@')) return setFieldError(t('auth.recover.legacyNote'));
    if (!looksLikeEmail(value)) return setFieldError(t('auth.field.emailInvalid'));
    setFieldError(null);
    await send(value);
  };

  if (sentTo) {
    return (
      <div className="space-y-6" role="status">
        <div className="w-12 h-12 rounded-card bg-phosphor-500/10 flex items-center justify-center text-phosphor-300">
          <MailCheck size={22} aria-hidden />
        </div>
        <div className="space-y-3">
          <h2 className="text-display text-xl text-bone">{t('auth.recover.sentTitle')}</h2>
          <p className="text-sm leading-relaxed text-ash-300">
            {t('auth.recover.sentBody', { email: sentTo })}
          </p>
          <p className="text-xs leading-relaxed text-ash-500">{t('auth.recover.sentSpam')}</p>
        </div>
        <AuthAlert message={error} />
        <div className="flex flex-col gap-3">
          <button type="button" onClick={() => onBack(sentTo)} className="lmb-btn lmb-btn-solid w-full py-4 text-xs font-display font-bold uppercase tracking-[0.1em]">
            {t('auth.recover.backToSignIn')}
          </button>
          <button
            type="button"
            disabled={busy || cooldown > 0}
            onClick={() => void send(sentTo)}
            className="lmb-btn lmb-btn-ghost w-full py-3 text-xs tabular-nums"
          >
            {cooldown > 0 ? t('auth.recover.resendIn', { seconds: cooldown }) : t('auth.recover.resend')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <div className="space-y-2">
        <h2 className="text-display text-xl text-bone">{t('auth.recover.title')}</h2>
        <p className="text-sm leading-relaxed text-ash-400">{t('auth.recover.body')}</p>
      </div>
      <AuthField
        id="recover-email"
        label={t('auth.field.email')}
        icon={AtSign}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
        placeholder={t('auth.placeholder.email')}
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setFieldError(null);
        }}
        fieldError={fieldError}
      />
      <AuthAlert message={error} />
      <SubmitButton busy={busy} busyLabel={t('auth.recover.busy')}>
        {t('auth.recover.submit')}
      </SubmitButton>
      <p className="text-xs leading-relaxed text-ash-500">{t('auth.recover.legacyHelp')}</p>
      <div className="text-center">
        <TextAction onClick={() => onBack(email.trim())}>{t('auth.recover.backToSignIn')}</TextAction>
      </div>
    </form>
  );
}
