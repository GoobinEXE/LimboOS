import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, AtSign, Check, KeyRound, Lock, MailCheck, User } from 'lucide-react';
import { requestSignupCode, signUpWithEmail } from '../../store/profile';
import RecaptchaBox, { type RecaptchaHandle } from './RecaptchaBox';
import type { MasterAccount } from '../../types/player';
import type { LegalDocKind } from '../../legal/legal';
import { setMinorAccount } from '../../lib/analyticsConsent';
import { ageBracket } from '../../legal/age';
import AgeFields, { ageError, EMPTY_AGE, firstMissingBirthField, type AgeValue } from './AgeFields';
import LegalReaderDialog from './LegalReaderDialog';
import { AuthAlert, AuthField, ConsentCheckbox, PasswordField, SubmitButton, useToggle } from './authUi';
import { countPasswordBreaches, evaluatePassword, looksLikeEmail, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './passwordPolicy';
import PasswordRequirements, { confirmProblem, passwordProblem } from './PasswordRequirements';

interface SignUpViewProps {
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onSuccess: (account: MasterAccount, email: string) => void;
  onGoToSignIn: (email: string) => void;
}

type FieldKey = 'name' | 'email' | 'password' | 'confirm' | 'terms' | 'age' | 'captcha';

const NAME_MAX = 40;

export default function SignUpView({ busy, setBusy, onSuccess, onGoToSignIn }: SignUpViewProps) {
  const { t } = useTranslation('player');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, toggleShowPassword, setShowPassword] = useToggle(false);
  const [read, setRead] = useState<Record<LegalDocKind, boolean>>({ terms: false, privacy: false });
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [age, setAge] = useState<AgeValue>(EMPTY_AGE);
  const [triedSubmit, setTriedSubmit] = useState(false);
  const [reader, setReader] = useState<LegalDocKind | null>(null);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);
  const firstInvalid = useRef<HTMLInputElement>(null);
  const captcha = useRef<RecaptchaHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  /** Depois do formulário, o passo do código enviado ao e-mail. */
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [sentTo, setSentTo] = useState('');
  /** Horário em que outro código pode ser pedido; em horário, a contagem sobrevive ao app em segundo plano. */
  const [resendAt, setResendAt] = useState(0);

  const evaluation = useMemo(() => evaluatePassword(password, [name, email]), [password, name, email]);

  /** Marcar o aceite abre o que falta ler; o leitor devolve o aceite no fim. */
  const requestAcceptance = (checked: boolean) => {
    if (!checked) {
      setTermsAccepted(false);
      return;
    }
    if (!read.terms) return setReader('terms');
    if (!read.privacy) return setReader('privacy');
    setTermsAccepted(true);
    setErrors((prev) => ({ ...prev, terms: undefined }));
  };

  const handleAgree = (doc: LegalDocKind) => {
    const next = { ...read, [doc]: true };
    setRead(next);
    if (!next.terms) return setReader('terms');
    if (!next.privacy) return setReader('privacy');
    setReader(null);
    setTermsAccepted(true);
    setErrors((prev) => ({ ...prev, terms: undefined }));
  };

  const validate = (): Partial<Record<FieldKey, string>> => {
    const next: Partial<Record<FieldKey, string>> = {};
    const trimmedName = name.trim();
    if (trimmedName.length < 2) next.name = t('auth.field.nameShort');
    else if (/[<>{}"`=]/.test(trimmedName)) next.name = t('auth.field.nameChars');
    if (!email.trim()) next.email = t('auth.field.emailRequired');
    else if (!looksLikeEmail(email)) next.email = t('auth.field.emailInvalid');
    if (!evaluation.ok) next.password = passwordProblem(t, password, evaluation.checks) ?? t('auth.field.passwordWeak');
    const confirmError = confirmProblem(t, password, confirm);
    if (confirmError) next.confirm = confirmError;
    if (!termsAccepted) next.terms = t('auth.signup.termsRequired');
    if (ageError(age)) next.age = 'age';
    if (!captchaToken) next.captcha = t('auth.captcha.required');
    return next;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = validate();
    setTriedSubmit(true);
    setErrors(next);
    setEmailTaken(false);
    if (Object.keys(next).length > 0) {
      const order: FieldKey[] = ['name', 'email', 'password', 'confirm', 'terms', 'age', 'captcha'];
      const first = order.find((key) => next[key]);
      const target = first === 'age'
        ? ageError(age) === 'guardian' ? 'signup-guardian' : `signup-birth-${firstMissingBirthField(age)}`
        : `signup-${first}`;
      document.getElementById(target)?.focus();
      return;
    }
    setFormError(null);
    setShowPassword(false);
    setBusy(true);
    const breaches = await countPasswordBreaches(password);
    if (breaches && breaches > 0) {
      setBusy(false);
      setErrors({ password: t('auth.field.passwordBreached', { count: breaches }) });
      document.getElementById('signup-password')?.focus();
      return;
    }
    const sent = await requestSignupCode(email, captchaToken!);
    // O token do reCAPTCHA vale uma vez: o próximo envio pede a caixa de novo.
    captcha.current?.reset();
    setBusy(false);
    if (!sent.ok) {
      const fail = sent as Extract<typeof sent, { ok: false }>;
      if (fail.error === 'invalid_email') setErrors({ email: fail.message });
      else if (fail.error === 'captcha') setErrors({ captcha: fail.message });
      else setFormError(fail.message);
      return;
    }
    setSentTo(email.trim().toLowerCase());
    setResendAt(Date.now() + sent.cooldownSeconds * 1000);
    setStep('code');
  };

  /** Segundo passo: o código confirma o e-mail e só então a conta é criada. */
  const createWithCode = async (code: string): Promise<string | null> => {
    const teen = ageBracket(age) === 'teen';
    setMinorAccount(teen);
    setBusy(true);
    const result = await signUpWithEmail({
      name,
      email: sentTo,
      code,
      password,
      birthDay: age.day!,
      birthMonth: age.month!,
      birthYear: age.year!,
      guardianConsent: teen && age.guardianConsent,
    });
    setBusy(false);
    if (result.ok) {
      onSuccess(result.account, sentTo);
      return null;
    }
    const fail = result as Extract<typeof result, { ok: false }>;
    if (fail.error === 'email_in_use') {
      setStep('form');
      setEmailTaken(true);
      setErrors({ email: fail.message });
      return null;
    }
    if (fail.error === 'weak_password') {
      setStep('form');
      setErrors({ password: fail.message });
      return null;
    }
    return fail.message;
  };

  const resend = async (token: string): Promise<string | null> => {
    setBusy(true);
    const sent = await requestSignupCode(sentTo, token);
    setBusy(false);
    if (!sent.ok) {
      const fail = sent as Extract<typeof sent, { ok: false }>;
      if (fail.error === 'cooldown') setResendAt(Date.now() + (fail.retryAfterSeconds ?? 60) * 1000);
      return fail.error === 'send_failed' ? t('auth.signupCode.resendFailed') : fail.message;
    }
    setResendAt(Date.now() + sent.cooldownSeconds * 1000);
    return null;
  };

  const clear = (key: FieldKey) => setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));

  if (step === 'code') {
    return (
      <SignupCodeStep
        email={sentTo}
        busy={busy}
        resendAt={resendAt}
        onSubmit={createWithCode}
        onResend={resend}
        onBack={() => setStep('form')}
      />
    );
  }

  return (
    <>
      <form onSubmit={submit} noValidate className="space-y-5">
        <h2 className="text-display text-xl text-bone">{t('auth.signup.title')}</h2>

        <AuthField
          ref={firstInvalid}
          id="signup-name"
          label={t('auth.field.name')}
          icon={User}
          autoComplete="nickname"
          maxLength={NAME_MAX}
          placeholder={t('auth.placeholder.name')}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            clear('name');
          }}
          fieldError={errors.name}
          hint={t('auth.field.nameHint')}
        />

        <div className="space-y-2">
          <AuthField
            id="signup-email"
            label={t('auth.field.email')}
            icon={AtSign}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t('auth.placeholder.email')}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clear('email');
              setEmailTaken(false);
            }}
            fieldError={errors.email}
          />
          {emailTaken && (
            <button
              type="button"
              onClick={() => onGoToSignIn(email.trim())}
              className="text-sm text-accent hover:text-primary hover:underline underline-offset-4"
            >
              {t('auth.signup.goToSignIn')}
            </button>
          )}
        </div>

        <PasswordField
          id="signup-password"
          label={t('auth.field.newPassword')}
          icon={Lock}
          autoComplete="new-password"
          maxLength={PASSWORD_MAX_LENGTH}
          placeholder={t('auth.placeholder.newPassword', { min: PASSWORD_MIN_LENGTH })}
          hint={t('auth.field.passwordHint')}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            clear('password');
          }}
          visible={showPassword}
          onToggleVisible={toggleShowPassword}
          fieldError={errors.password}
        />

        <PasswordField
          id="signup-confirm"
          label={t('auth.field.confirmPassword')}
          icon={KeyRound}
          autoComplete="new-password"
          placeholder="••••••••"
          value={confirm}
          onChange={(e) => {
            setConfirm(e.target.value);
            clear('confirm');
          }}
          visible={showPassword}
          onToggleVisible={toggleShowPassword}
          fieldError={errors.confirm}
        />

        <PasswordRequirements password={password} confirm={confirm} evaluation={evaluation} />

        <fieldset className="space-y-3 pt-1">
          <legend className="sr-only">{t('auth.signup.consentLegend')}</legend>
          <ConsentCheckbox
            id="signup-terms"
            checked={termsAccepted}
            onChange={requestAcceptance}
            invalid={Boolean(errors.terms)}
            ariaLabel={`${t('auth.signup.acceptPrefix')} ${t('auth.signup.termsLink')} ${t('auth.signup.acceptJoin')} ${t('auth.signup.privacyLink')}`}
          >
            {t('auth.signup.acceptPrefix')}{' '}
            <DocLink onClick={() => setReader('terms')} read={read.terms}>{t('auth.signup.termsLink')}</DocLink>{' '}
            {t('auth.signup.acceptJoin')}{' '}
            <DocLink onClick={() => setReader('privacy')} read={read.privacy}>{t('auth.signup.privacyLink')}</DocLink>
            {t('auth.signup.acceptSuffix')}
          </ConsentCheckbox>
          {errors.terms && <p className="text-xs text-error pl-8">{errors.terms}</p>}
        </fieldset>

        <AgeFields
          idPrefix="signup"
          value={age}
          onChange={(value) => {
            setAge(value);
            clear('age');
          }}
          showErrors={triedSubmit}
        />

        <div id="signup-captcha" tabIndex={-1} className="space-y-2 outline-none">
          <RecaptchaBox
            ref={captcha}
            onToken={(token) => {
              setCaptchaToken(token);
              if (token) clear('captcha');
            }}
          />
          {errors.captcha && <p className="text-xs text-error">{errors.captcha}</p>}
        </div>

        <AuthAlert message={formError} />

        <SubmitButton busy={busy} busyLabel={t('auth.signupCode.sending')}>
          {t('auth.signupCode.sendCode')}
        </SubmitButton>
      </form>

      <LegalReaderDialog doc={reader} onClose={() => setReader(null)} onAgree={handleAgree} />
    </>
  );
}

function DocLink({ onClick, read, children }: { onClick: () => void; read: boolean; children: React.ReactNode }) {
  const { t } = useTranslation('player');
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
      className="inline text-accent hover:text-primary underline underline-offset-2 decoration-accent/40"
    >
      {children}
      {read && <Check size={12} className="inline ml-0.5 -mt-0.5 text-phosphor-300" aria-label={t('auth.signup.docRead')} />}
    </button>
  );
}

/** Segundos até o horário dado, atualizados na tela. */
function useSecondsUntil(deadline: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (deadline <= Date.now()) return;
    const id = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= deadline) window.clearInterval(id);
    }, 500);
    return () => window.clearInterval(id);
  }, [deadline]);
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/**
 * Passo do código de 6 dígitos enviado ao e-mail. O reCAPTCHA aqui só libera o botão
 * de reenvio: marcar a caixa não envia e-mail nem cria a conta.
 */
function SignupCodeStep({
  email,
  busy,
  resendAt,
  onSubmit,
  onResend,
  onBack,
}: {
  email: string;
  busy: boolean;
  resendAt: number;
  onSubmit: (code: string) => Promise<string | null>;
  onResend: (captchaToken: string) => Promise<string | null>;
  onBack: () => void;
}) {
  const { t } = useTranslation('player');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendToken, setResendToken] = useState<string | null>(null);
  const cooldown = useSecondsUntil(resendAt);
  const captcha = useRef<RecaptchaHandle>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  const resend = async () => {
    if (!resendToken || busy || cooldown > 0) return;
    setResending(true);
    setError(null);
    setNotice(null);
    const problem = await onResend(resendToken);
    setResending(false);
    // O token vale uma vez só: o próximo reenvio pede a caixa de novo.
    captcha.current?.reset();
    setResendToken(null);
    if (problem) {
      setError(problem);
      return;
    }
    setCode('');
    setNotice(t('auth.signupCode.resent', { email }));
    input.current?.focus();
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (code.length !== 6) {
      setError(t('auth.signupCode.needSix'));
      input.current?.focus();
      return;
    }
    setError(null);
    setNotice(null);
    const problem = await onSubmit(code);
    if (problem) {
      setError(problem);
      setCode('');
      input.current?.focus();
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="w-11 h-11 rounded-card bg-phosphor-500/10 flex items-center justify-center text-phosphor-300">
        <MailCheck size={20} aria-hidden />
      </div>
      <div className="space-y-2">
        <h2 className="text-display text-xl text-bone">{t('auth.signupCode.title')}</h2>
        <p className="text-sm leading-relaxed text-ash-300 break-words">{t('auth.signupCode.body', { email })}</p>
        <p className="text-xs leading-relaxed text-ash-500">{t('auth.signupCode.hint')}</p>
      </div>

      <div className="space-y-2">
        <label htmlFor="signup-code" className="text-protocol text-ash-300">{t('auth.signupCode.label')}</label>
        <input
          ref={input}
          id="signup-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          value={code}
          onChange={(e) => {
            const next = e.target.value.replace(/\D/g, '').slice(0, 6);
            setCode(next);
            setError(null);
          }}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? 'signup-code-error' : undefined}
          className="lmb-field w-full py-4 text-center text-mono-ui text-3xl tracking-[0.5em] pl-[0.5em] text-bone placeholder:text-ash-600"
          placeholder="······"
        />
      </div>

      <AuthAlert id="signup-code-error" message={error} />
      <AuthAlert tone="success" message={notice} />

      <SubmitButton busy={busy && !resending} busyLabel={t('auth.signup.busy')} disabled={code.length !== 6}>
        {t('auth.signupCode.create')}
      </SubmitButton>

      <div className="space-y-3 pt-1">
        <p className="text-sm leading-relaxed text-ash-400">
          {t(cooldown > 0 ? 'auth.signupCode.resendWaitHint' : 'auth.signupCode.resendHint')}
        </p>
        {cooldown === 0 && <RecaptchaBox ref={captcha} onToken={setResendToken} />}
        <button
          type="button"
          onClick={resend}
          disabled={busy || cooldown > 0 || !resendToken}
          className="w-full min-h-12 rounded-card bg-surface-sunken shadow-hairline px-4 text-sm font-semibold tabular-nums text-bone active:bg-surface-sunken/60 disabled:text-ash-500"
        >
          {resending
            ? t('auth.signupCode.sending')
            : cooldown > 0
              ? t('auth.signupCode.resendIn', { time: `${Math.floor(cooldown / 60)}:${String(cooldown % 60).padStart(2, '0')}` })
              : t('auth.signupCode.resend')}
        </button>
      </div>

      <button type="button" onClick={onBack} disabled={busy} className="inline-flex items-center gap-2 text-sm text-ash-400 hover:text-bone disabled:opacity-50">
        <ArrowLeft size={14} aria-hidden />
        {t('auth.signupCode.back')}
      </button>
    </form>
  );
}
