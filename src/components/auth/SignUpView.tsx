import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AtSign, Check, KeyRound, Lock, User } from 'lucide-react';
import { signUpWithEmail } from '../../store/profile';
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

type FieldKey = 'name' | 'email' | 'password' | 'confirm' | 'terms' | 'age';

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
    return next;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = validate();
    setTriedSubmit(true);
    setErrors(next);
    setEmailTaken(false);
    if (Object.keys(next).length > 0) {
      const order: FieldKey[] = ['name', 'email', 'password', 'confirm', 'terms', 'age'];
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
    const teen = ageBracket(age) === 'teen';
    setMinorAccount(teen);
    const result = await signUpWithEmail({ name, email, password, birthDay: age.day!, birthMonth: age.month!, birthYear: age.year!, guardianConsent: teen && age.guardianConsent });
    setBusy(false);
    if (!result.ok) {
      const fail = result as Extract<typeof result, { ok: false }>;
      if (fail.error === 'email_in_use') {
        setEmailTaken(true);
        setErrors({ email: fail.message });
        document.getElementById('signup-email')?.focus();
        return;
      }
      if (fail.error === 'invalid_email') {
        setErrors({ email: fail.message });
        return;
      }
      if (fail.error === 'weak_password') {
        setErrors({ password: fail.message });
        return;
      }
      setFormError(fail.message);
      return;
    }
    onSuccess(result.account, email.trim().toLowerCase());
  };

  const clear = (key: FieldKey) => setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));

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

        <AuthAlert message={formError} />

        <SubmitButton busy={busy} busyLabel={t('auth.signup.busy')}>
          {t('auth.signup.submit')}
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
