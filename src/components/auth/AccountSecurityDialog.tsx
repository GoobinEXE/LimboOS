import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { isTopOverlay, useOverlay } from '../../lib/overlayStack';
import { BarChart3, ChevronDown, Download, KeyRound, Lock, MessageSquareWarning, ShieldAlert, Trash2, Users, X } from 'lucide-react';
import { EASE_OUT } from '../../lib/motion';
import {
  changePassword,
  deleteOwnAccount,
  getAccountSecurityInfo,
  type AccountSecurityInfo,
} from '../../store/profile';
import RetroSpinner from '../player/RetroSpinner';
import {
  getAnalyticsConsent,
  isMinorAccount,
  setAnalyticsConsent,
  subscribeAnalyticsConsent,
} from '../../lib/analyticsConsent';
import { AuthAlert, ConsentCheckbox, PasswordField, SubmitButton, useToggle } from './authUi';
import { countPasswordBreaches, evaluatePassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './passwordPolicy';
import PasswordRequirements, { confirmProblem, passwordProblem } from './PasswordRequirements';
import CreatePasswordForm from './CreatePasswordForm';
import AccountMergePanel from './AccountMergePanel';
import TablesAndBlocks from '../safety/TablesAndBlocks';

interface AccountSecurityDialogProps {
  open: boolean;
  onClose: () => void;
  /** Nome de exibição da conta, para a regra "senha sem nome nem e-mail". */
  displayName?: string;
}

type SectionKey = 'password' | 'createPassword' | 'merge' | 'tables' | 'data' | 'metrics' | 'delete';

/**
 * Conta e segurança, aberta pelo perfil: trocar senha (ou criar uma, em conta só de
 * Google/Apple), juntar outra conta da mesma pessoa, baixar os dados da conta (LGPD,
 * art. 18), ligar ou desligar as métricas de uso e excluir a conta (App Store 5.1.1(v)). Toda ação confirma a identidade de novo antes de mexer na conta. Contas
 * antigas com ID de agente trocam o login pela CredentialUpgradeDialog (AccountGate).
 */
export default function AccountSecurityDialog({ open, onClose, displayName }: AccountSecurityDialogProps) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>{open && <SecurityPanel onClose={onClose} displayName={displayName} />}</AnimatePresence>,
    document.body,
  );
}

function SecurityPanel({ onClose, displayName }: { onClose: () => void; displayName?: string }) {
  const { t } = useTranslation('player');
  const [info] = useState<AccountSecurityInfo | null>(() => getAccountSecurityInfo());
  const [openSection, setOpenSection] = useState<SectionKey | null>(null);
  const [busy, setBusy] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  useOverlay(true, () => !busy && onClose(), { id: 'account-security' });

  useEffect(() => {
    previousFocus.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy && isTopOverlay('account-security')) {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      previousFocus.current?.focus?.();
    };
  }, [onClose, busy]);

  const toggle = (key: SectionKey) => setOpenSection((current) => (current === key ? null : key));
  const accountLabel = info?.legacy ? info.email.replace('@limboos.local', '').toUpperCase() : info?.email;

  return (
    <motion.div
      className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <button
        type="button"
        aria-label={t('accountSecurity.close')}
        tabIndex={-1}
        onClick={() => !busy && onClose()}
        className="absolute inset-0 bg-black/70 cursor-default"
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-security-title"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.26, ease: EASE_OUT }}
        className="relative w-full sm:max-w-md max-h-[92dvh] sm:max-h-[86dvh] flex flex-col bg-surface rounded-t-card sm:rounded-card shadow-panel overflow-hidden pb-[env(safe-area-inset-bottom)]"
      >
        <header className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-border-subtle shrink-0">
          <h2 id="account-security-title" className="text-protocol text-ash-400">
            {t('accountSecurity.title')}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={t('accountSecurity.close')}
            className="tap-target w-9 h-9 rounded-control bg-surface-panel flex items-center justify-center text-ash-400 hover:text-white transition-colors disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 py-5 space-y-3">
          {!info ? (
            <p className="text-sm text-ash-400">{t('accountSecurity.signedOut')}</p>
          ) : (
            <>
              <dl className="rounded-card bg-surface-raised px-4 py-3">
                <dt className="text-xs text-ash-500">
                  {info.legacy ? t('accountSecurity.legacyId') : t('accountSecurity.email')}
                </dt>
                <dd className="mt-0.5 text-mono-ui text-[12px] text-ash-200 break-all">{accountLabel}</dd>
                {info.legacy && (
                  <p className="mt-2 text-xs leading-relaxed text-ash-400">{t('accountSecurity.legacyNotice')}</p>
                )}
              </dl>

              {info.hasPassword && (
                <Section
                  id="password"
                  title={t('accountSecurity.password.title')}
                  Icon={KeyRound}
                  open={openSection === 'password'}
                  onToggle={() => toggle('password')}
                >
                  <ChangePasswordForm info={info} displayName={displayName} busy={busy} setBusy={setBusy} />
                </Section>
              )}

              {!info.hasPassword && !info.legacy && info.email && (
                <Section
                  id="createPassword"
                  title={t('accountSecurity.createPassword.title')}
                  Icon={KeyRound}
                  open={openSection === 'createPassword'}
                  onToggle={() => toggle('createPassword')}
                >
                  <CreatePasswordForm email={info.email} busy={busy} setBusy={setBusy} />
                </Section>
              )}

              {!info.legacy && (
                <Section
                  id="merge"
                  title={t('accountSecurity.merge.title')}
                  Icon={Users}
                  open={openSection === 'merge'}
                  onToggle={() => toggle('merge')}
                >
                  <AccountMergePanel
                    targetHasPassword={info.hasPassword}
                    busy={busy}
                    setBusy={setBusy}
                    onDone={() => undefined}
                  />
                </Section>
              )}

              <Section
                id="tables"
                title={t('safety.manage.title')}
                Icon={MessageSquareWarning}
                open={openSection === 'tables'}
                onToggle={() => toggle('tables')}
              >
                <TablesAndBlocks />
              </Section>

              <Section
                id="data"
                title={t('accountSecurity.data.title')}
                Icon={Download}
                open={openSection === 'data'}
                onToggle={() => toggle('data')}
              >
                <DataExportForm busy={busy} setBusy={setBusy} />
              </Section>

              <Section
                id="metrics"
                title={t('accountSecurity.metrics.title')}
                Icon={BarChart3}
                open={openSection === 'metrics'}
                onToggle={() => toggle('metrics')}
              >
                <MetricsForm />
              </Section>

              <Section
                id="delete"
                title={t('accountSecurity.delete.title')}
                Icon={Trash2}
                danger
                open={openSection === 'delete'}
                onToggle={() => toggle('delete')}
              >
                <DeleteAccountForm info={info} busy={busy} setBusy={setBusy} />
              </Section>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

function Section({
  id,
  title,
  Icon,
  open,
  onToggle,
  danger,
  children,
}: {
  id: SectionKey;
  title: string;
  Icon: React.FC<{ size?: number; className?: string }>;
  open: boolean;
  onToggle: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  const panelId = `account-security-${id}`;
  return (
    <section className="rounded-card bg-surface-raised overflow-hidden">
      <h3>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.03] transition-colors"
        >
          <span
            className={`w-8 h-8 rounded-control bg-surface-sunken flex items-center justify-center shrink-0 ${danger ? 'text-error' : 'text-primary'}`}
          >
            <Icon size={14} />
          </span>
          <span className={`flex-1 text-sm ${danger ? 'text-error' : 'text-ash-200'}`}>{title}</span>
          <ChevronDown size={16} className={`shrink-0 text-ash-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      {open && (
        <div id={panelId} className="px-4 pb-4 pt-1">
          {children}
        </div>
      )}
    </section>
  );
}

interface FormProps {
  busy: boolean;
  setBusy: (busy: boolean) => void;
}

function ChangePasswordForm({ info, displayName, busy, setBusy }: FormProps & { info: AccountSecurityInfo; displayName?: string }) {
  const { t } = useTranslation('player');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, toggleVisible, setVisible] = useToggle(false);
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const personal = useMemo(() => [displayName ?? '', info.legacy ? '' : info.email], [displayName, info]);
  const evaluation = useMemo(() => evaluatePassword(next, personal), [next, personal]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: typeof errors = {};
    if (!current) nextErrors.current = t('auth.field.passwordRequired');
    if (!evaluation.ok) nextErrors.next = passwordProblem(t, next, evaluation.checks) ?? t('auth.field.passwordWeak');
    else if (next === current) nextErrors.next = t('accountSecurity.password.same');
    const confirmError = confirmProblem(t, next, confirm);
    if (confirmError) nextErrors.confirm = confirmError;
    setErrors(nextErrors);
    setFormError(null);
    setDone(false);
    if (Object.keys(nextErrors).length > 0) {
      const first = (['current', 'next', 'confirm'] as const).find((key) => nextErrors[key]);
      document.getElementById(`security-${first}`)?.focus();
      return;
    }
    setVisible(false);
    setBusy(true);
    const breaches = await countPasswordBreaches(next);
    if (breaches && breaches > 0) {
      setBusy(false);
      setErrors({ next: t('auth.field.passwordBreached', { count: breaches }) });
      document.getElementById('security-next')?.focus();
      return;
    }
    const result = await changePassword(current, next);
    setBusy(false);
    if (!result.ok) {
      const fail = result as Extract<typeof result, { ok: false }>;
      if (fail.error === 'wrong_password') {
        setErrors({ current: fail.message });
        document.getElementById('security-current')?.focus();
      } else if (fail.error === 'weak_password') {
        setErrors({ next: fail.message });
      } else {
        setFormError(fail.message);
      }
      return;
    }
    setCurrent('');
    setNext('');
    setConfirm('');
    setDone(true);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <PasswordField
        id="security-current"
        label={t('accountSecurity.currentPassword')}
        icon={Lock}
        autoComplete="current-password"
        value={current}
        onChange={(e) => {
          setCurrent(e.target.value);
          setErrors((prev) => ({ ...prev, current: undefined }));
        }}
        visible={visible}
        onToggleVisible={toggleVisible}
        fieldError={errors.current}
      />
      <PasswordField
        id="security-next"
        label={t('auth.field.newPassword')}
        icon={KeyRound}
        autoComplete="new-password"
        maxLength={PASSWORD_MAX_LENGTH}
        placeholder={t('auth.placeholder.newPassword', { min: PASSWORD_MIN_LENGTH })}
        hint={t('auth.field.passwordHint')}
        value={next}
        onChange={(e) => {
          setNext(e.target.value);
          setErrors((prev) => ({ ...prev, next: undefined }));
        }}
        visible={visible}
        onToggleVisible={toggleVisible}
        fieldError={errors.next}
      />
      <PasswordField
        id="security-confirm"
        label={t('auth.field.confirmPassword')}
        icon={KeyRound}
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => {
          setConfirm(e.target.value);
          setErrors((prev) => ({ ...prev, confirm: undefined }));
        }}
        visible={visible}
        onToggleVisible={toggleVisible}
        fieldError={errors.confirm}
      />
      <PasswordRequirements password={next} confirm={confirm} evaluation={evaluation} />
      <AuthAlert message={formError} />
      <AuthAlert tone="success" message={done ? t('accountSecurity.password.done') : null} />
      <SubmitButton busy={busy} busyLabel={t('accountSecurity.saving')} disabled={busy}>
        {t('accountSecurity.password.submit')}
      </SubmitButton>
    </form>
  );
}

function DeleteAccountForm({ info, busy, setBusy }: FormProps & { info: AccountSecurityInfo }) {
  const { t } = useTranslation('player');
  const [password, setPassword] = useState('');
  const [visible, toggleVisible] = useToggle(false);
  const [understood, setUnderstood] = useState(false);
  const [errors, setErrors] = useState<{ password?: string; understood?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const needsPassword = info.reauthProvider === 'password';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: typeof errors = {};
    if (needsPassword && !password) nextErrors.password = t('auth.field.passwordRequired');
    if (!understood) nextErrors.understood = t('accountSecurity.delete.confirmRequired');
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) {
      document.getElementById(nextErrors.password ? 'security-delete-password' : 'security-delete-confirm')?.focus();
      return;
    }
    setBusy(true);
    const result = await deleteOwnAccount(needsPassword ? password : undefined);
    if (!result.ok) {
      setBusy(false);
      const fail = result as Extract<typeof result, { ok: false }>;
      if (fail.error === 'wrong_password' && needsPassword) setErrors({ password: fail.message });
      else setFormError(fail.message);
      return;
    }
    // A sessão já foi encerrada: o app volta à tela de entrada sozinho.
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="rounded-control bg-error-container/20 p-3 flex items-start gap-3">
        <ShieldAlert size={16} className="text-error shrink-0 mt-0.5" aria-hidden />
        <div className="space-y-2 text-xs leading-relaxed text-ash-300">
          <p>{t('accountSecurity.delete.body')}</p>
          <p>{t('accountSecurity.delete.owner')}</p>
          <p>{t('accountSecurity.delete.kept')}</p>
        </div>
      </div>
      {needsPassword ? (
        <PasswordField
          id="security-delete-password"
          label={t('accountSecurity.currentPassword')}
          icon={Lock}
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setErrors((prev) => ({ ...prev, password: undefined }));
          }}
          visible={visible}
          onToggleVisible={toggleVisible}
          fieldError={errors.password}
        />
      ) : (
        <p className="text-xs leading-relaxed text-ash-400">
          {t('accountSecurity.delete.providerReauth', { provider: info.reauthProvider === 'apple' ? 'Apple' : 'Google' })}
        </p>
      )}
      <div>
        <ConsentCheckbox
          id="security-delete-confirm"
          checked={understood}
          onChange={(value) => {
            setUnderstood(value);
            if (value) setErrors((prev) => ({ ...prev, understood: undefined }));
          }}
          invalid={Boolean(errors.understood)}
        >
          {t('accountSecurity.delete.confirmLabel')}
        </ConsentCheckbox>
        {errors.understood && <p className="mt-2 text-xs text-error pl-8">{errors.understood}</p>}
      </div>
      <AuthAlert message={formError} />
      <button
        type="submit"
        disabled={busy}
        aria-busy={busy || undefined}
        className="w-full bg-error-container hover:bg-[#a8000c] text-on-error-container font-display font-bold text-xs uppercase tracking-[0.1em] py-4 px-8 rounded-control transition duration-(--duration-fast) flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed active:translate-y-px"
      >
        {busy ? (
          <>
            <RetroSpinner size="sm" />
            {t('accountSecurity.delete.busy')}
          </>
        ) : (
          <>
            <Trash2 size={14} aria-hidden />
            {t('accountSecurity.delete.submit')}
          </>
        )}
      </button>
    </form>
  );
}

function DataExportForm({ busy, setBusy }: FormProps) {
  const { t } = useTranslation('player');
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'cooldown' | 'unsupported' | 'error'>('idle');

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setState('working');
    const { downloadMyData } = await import('../../lib/dataExport');
    const result = await downloadMyData();
    setBusy(false);
    if (result.ok) return setState('done');
    const fail = result as Extract<typeof result, { ok: false }>;
    if (fail.error === 'cancelled') return setState('idle');
    setState(fail.error === 'cooldown' ? 'cooldown' : fail.error === 'unsupported' ? 'unsupported' : 'error');
  };

  const message =
    state === 'cooldown' ? t('accountSecurity.data.cooldown')
      : state === 'unsupported' ? t('accountSecurity.data.unsupported')
        : state === 'error' ? t('accountSecurity.data.error')
          : null;

  return (
    <form onSubmit={(e) => void run(e)} noValidate className="space-y-4">
      <p className="text-xs leading-relaxed text-ash-300">{t('accountSecurity.data.body')}</p>
      <AuthAlert message={message} />
      <AuthAlert tone="success" message={state === 'done' ? t('accountSecurity.data.done') : null} />
      <SubmitButton busy={state === 'working'} busyLabel={t('accountSecurity.data.busy')} disabled={busy}>
        {t('accountSecurity.data.submit')}
      </SubmitButton>
    </form>
  );
}

function consentSnapshot(): string {
  return `${getAnalyticsConsent() ?? 'unset'}:${isMinorAccount() ? 'minor' : 'adult'}`;
}

function MetricsForm() {
  const { t } = useTranslation('player');
  useSyncExternalStore(subscribeAnalyticsConsent, consentSnapshot, consentSnapshot);
  const minor = isMinorAccount();
  const granted = getAnalyticsConsent() === 'granted' && !minor;

  return (
    <div className="space-y-4">
      <p className="text-xs leading-relaxed text-ash-300">{minor ? t('accountSecurity.metrics.minor') : t('accountSecurity.metrics.body')}</p>
      {!minor && (
        <ConsentCheckbox
          id="security-metrics"
          checked={granted}
          onChange={(value) => setAnalyticsConsent(value ? 'granted' : 'denied')}
        >
          {t('accountSecurity.metrics.label')}
        </ConsentCheckbox>
      )}
    </div>
  );
}
