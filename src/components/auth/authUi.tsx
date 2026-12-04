import React, { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, ChevronRight, Eye, EyeOff, type LucideIcon } from 'lucide-react';
import RetroSpinner from '../player/RetroSpinner';
import { EASE_OUT } from '../../lib/motion';
import { isNative } from '../../lib/native/platform';

/** No app nativo, mantém o campo focado visível acima do teclado (P11). */
export function revealOnFocus(e: React.FocusEvent<HTMLInputElement>) {
  if (!isNative()) return;
  const el = e.currentTarget;
  window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
}

interface AuthFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'> {
  label: string;
  icon: LucideIcon;
  /** Mensagem de erro do próprio campo (aparece embaixo, ligada por aria-describedby). */
  fieldError?: string | null;
  /** Texto de apoio fixo embaixo do campo. */
  hint?: React.ReactNode;
  trailing?: React.ReactNode;
}

export const AuthField = React.forwardRef<HTMLInputElement, AuthFieldProps>(function AuthField(
  { label, icon: Icon, fieldError, hint, trailing, id, onFocus, ...input },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-msg`;
  const hasMessage = Boolean(fieldError || hint);
  return (
    <div className="group">
      <label
        htmlFor={inputId}
        className="text-protocol text-ash-400 group-focus-within:text-accent transition-colors duration-(--duration-fast) mb-2 block"
      >
        {label}
      </label>
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-ash-500 group-focus-within:text-accent transition-colors duration-(--duration-fast)">
          <Icon size={16} aria-hidden />
        </div>
        <input
          ref={ref}
          id={inputId}
          onFocus={(e) => {
            revealOnFocus(e);
            onFocus?.(e);
          }}
          aria-invalid={Boolean(fieldError) || undefined}
          aria-describedby={hasMessage ? messageId : undefined}
          className={`focus-bare w-full bg-surface-sunken rounded-control py-3.5 pl-12 ${trailing ? 'pr-12' : 'pr-4'} text-bone shadow-pressed font-sans text-base tracking-wide focus:ring-0 placeholder:text-ash-500 outline-none transition-colors duration-(--duration-fast) ${fieldError ? 'bg-error-container/20' : ''}`}
          {...input}
        />
        {trailing}
        <div className="absolute bottom-0 left-4 right-4 h-px bg-accent scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
      </div>
      {hasMessage && (
        <p
          id={messageId}
          className={`mt-2 text-xs leading-relaxed ${fieldError ? 'text-error' : 'text-ash-500'}`}
        >
          {fieldError || hint}
        </p>
      )}
    </div>
  );
});

interface PasswordFieldProps extends Omit<AuthFieldProps, 'type' | 'trailing'> {
  visible: boolean;
  onToggleVisible: () => void;
}

export const PasswordField = React.forwardRef<HTMLInputElement, PasswordFieldProps>(function PasswordField(
  { visible, onToggleVisible, ...props },
  ref,
) {
  const { t } = useTranslation('player');
  return (
    <AuthField
      ref={ref}
      {...props}
      type={visible ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      trailing={
        <button
          type="button"
          onClick={onToggleVisible}
          aria-pressed={visible}
          aria-label={t('login.password.show')}
          title={visible ? t('login.password.hide') : t('login.password.show')}
          className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-ash-500 hover:text-bone transition-colors duration-(--duration-fast)"
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      }
    />
  );
});

export function AuthAlert({ id, message, tone = 'error' }: { id?: string; message: string | null; tone?: 'error' | 'success' }) {
  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.div
          id={id}
          role={tone === 'error' ? 'alert' : 'status'}
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="overflow-hidden"
        >
          <div
            className={`rounded-control p-3 flex items-start gap-3 ${tone === 'error' ? 'bg-error-container/30' : 'bg-phosphor-500/10'}`}
          >
            {tone === 'error' ? (
              <AlertTriangle size={14} className="text-error shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 size={14} className="text-phosphor-300 shrink-0 mt-0.5" />
            )}
            <span className={`text-sm leading-snug ${tone === 'error' ? 'text-error' : 'text-phosphor-300'}`}>{message}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SubmitButton({
  busy,
  busyLabel,
  children,
  disabled,
}: {
  busy: boolean;
  busyLabel: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      className="w-full bg-accent hover:bg-primary text-[#1a0d00] font-display font-bold text-xs uppercase tracking-[0.1em] py-4 px-8 rounded-control transition duration-(--duration-fast) flex items-center justify-center gap-3 group disabled:opacity-50 disabled:cursor-not-allowed active:translate-y-px"
    >
      {busy ? (
        <>
          <RetroSpinner size="sm" />
          {busyLabel}
        </>
      ) : (
        <>
          {children}
          <ChevronRight size={16} className="transition-transform group-hover:translate-x-0.5" />
        </>
      )}
    </button>
  );
}

/** Link de texto dentro do painel (trocar de tela, esqueci a senha). */
export function TextAction({
  onClick,
  children,
  className = '',
  disabled,
}: {
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`tap-target text-sm text-accent hover:text-primary underline-offset-4 hover:underline transition-colors disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function ProviderButtons({
  disabled,
  onSelect,
}: {
  disabled: boolean;
  onSelect: (provider: 'google' | 'apple') => void;
}) {
  const { t } = useTranslation('player');
  return (
    <div className="grid grid-cols-2 gap-3">
      <button
        type="button"
        onClick={() => onSelect('google')}
        disabled={disabled}
        className="group flex items-center justify-center gap-3 bg-surface-sunken hover:bg-white/5 rounded-control py-3 transition-colors duration-(--duration-fast) disabled:opacity-50 disabled:cursor-not-allowed active:translate-y-px"
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden xmlns="http://www.w3.org/2000/svg">
          <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
          <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
          <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
          <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
        </svg>
        <span className="text-protocol text-industrial-silver">{t('login.google')}</span>
      </button>
      <button
        type="button"
        onClick={() => onSelect('apple')}
        disabled={disabled}
        className="flex items-center justify-center gap-3 bg-surface-sunken hover:bg-white/5 rounded-control py-3 transition-colors duration-(--duration-fast) disabled:opacity-50 disabled:cursor-not-allowed active:translate-y-px"
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-industrial-silver" aria-hidden xmlns="http://www.w3.org/2000/svg">
          <path d="M16.365 1.43c-.004.015-.008.03-.013.045C16.143 2.115 15.534 3.02 14.618 3.7c-.895.663-1.956 1.077-3.04 1.184a2.95 2.95 0 0 1-.027-.373c-.015-.99.373-1.996 1.055-2.732.682-.736 1.63-1.185 2.57-1.312a3.81 3.81 0 0 1 .158-.02c.003-.005.006-.01.009-.015a.014.014 0 0 1 .01-.01.012.012 0 0 1 .01.006.012.012 0 0 1 .002.002h.001ZM18.96 19.866c-1.137 1.634-2.316 3.266-4.135 3.303-1.782.037-2.366-1.042-4.412-1.042-2.046 0-2.684 1.005-4.375 1.08-1.782.073-3.136-1.78-4.274-3.414C-.626 16.33-1.396 10.96 1.013 7.643c1.173-1.614 2.946-2.64 4.885-2.677 1.745-.037 3.376 1.168 4.45 1.168 1.074 0 3.053-1.458 5.176-1.238 2.197.23 3.992 1.256 5.105 2.875-4.486 2.65-3.753 8.91 1.033 10.87-1.026 2.553-2.684 5.34-3.87 7.054Z" />
        </svg>
        <span className="text-protocol text-industrial-silver">{t('login.apple')}</span>
      </button>
    </div>
  );
}

export function OrDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3" role="separator" aria-label={label}>
      <span className="flex-1 h-px bg-border-subtle" />
      <span className="text-[10px] font-display font-bold uppercase tracking-[0.1em] text-ash-500">{label}</span>
      <span className="flex-1 h-px bg-border-subtle" />
    </div>
  );
}

/** Caixa de seleção grande o bastante para toque (44 px de alvo), com texto rico ao lado. */
export function ConsentCheckbox({
  id,
  checked,
  onChange,
  children,
  invalid,
  ariaLabel,
}: {
  id: string;
  /** Nome acessível quando o texto ao lado tem links (botões dentro do label não entram no nome). */
  ariaLabel?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  children: React.ReactNode;
  invalid?: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="relative mt-0.5 shrink-0 w-5 h-5">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          className={`peer appearance-none w-5 h-5 rounded-inset bg-surface-sunken shadow-pressed checked:bg-accent cursor-pointer transition-colors before:absolute before:-inset-3 before:content-[''] ${invalid ? 'bg-error-container/40' : ''}`}
        />
        <svg
          viewBox="0 0 16 16"
          aria-hidden
          className="pointer-events-none absolute inset-0 m-auto w-3.5 h-3.5 opacity-0 peer-checked:opacity-100 text-[#1a0d00]"
        >
          <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <label htmlFor={id} className="text-sm leading-snug text-ash-300 cursor-pointer select-none">
        {children}
      </label>
    </div>
  );
}

export function useToggle(initial = false): [boolean, () => void, (v: boolean) => void] {
  const [value, setValue] = useState(initial);
  return [value, () => setValue((v) => !v), setValue];
}
