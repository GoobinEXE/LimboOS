import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Cpu, Info, Sparkles } from 'lucide-react';
import AboutDialog from './AboutDialog';
import { loginWithProvider } from '../store/profile';
import type { MasterAccount } from '../types/player';
import { EASE_OUT, EXIT_FAST } from '../lib/motion';
import { LEGAL_PATHS } from '../legal/legal';
import SignInView from './auth/SignInView';
import SignUpView from './auth/SignUpView';
import RecoverView from './auth/RecoverView';
import { OrDivider, ProviderButtons } from './auth/authUi';

export type AuthView = 'signin' | 'signup' | 'recover';

interface LoginScreenProps {
  onLogin: (account: MasterAccount) => void;
  /** Convites abrem direto no cadastro: quem chega por link costuma não ter conta. */
  initialView?: AuthView;
}

const viewMotion = {
  initial: { opacity: 0, transform: 'translateX(8px)' },
  animate: { opacity: 1, transform: 'translateX(0px)', transition: { duration: 0.22, ease: EASE_OUT } },
  exit: { opacity: 0, transition: { duration: 0.1 } },
};

/**
 * Entrada de todas as superfícies (player, convite, Oráculo): entrar, criar conta e
 * recuperar senha. Contas só nascem pelo cadastro, com aceite dos termos; o login
 * nunca cria conta. Google e Apple passam pela porteira de aceite (LegalConsentGate).
 */
export default function LoginScreen({ onLogin, initialView = 'signin' }: LoginScreenProps) {
  const { t } = useTranslation('player');
  const { t: tCommon } = useTranslation('common');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [view, setView] = useState<AuthView>(initialView);
  const [busy, setBusy] = useState(false);
  const [providerError, setProviderError] = useState<string | null>(null);
  const [carryEmail, setCarryEmail] = useState('');

  const go = (next: AuthView, email = '') => {
    if (busy) return;
    setProviderError(null);
    setCarryEmail(email);
    setView(next);
  };

  const handleProviderLogin = async (provider: 'google' | 'apple') => {
    setProviderError(null);
    setBusy(true);
    const result = await loginWithProvider(provider);
    setBusy(false);
    if (!result.ok) {
      const fail = result as Extract<typeof result, { ok: false }>;
      setProviderError(fail.message);
      if (view === 'signup') setView('signin');
      return;
    }
    onLogin(result.account);
  };

  return (
    <div className="w-full h-full flex items-start sm:items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] overflow-y-auto relative min-h-0">
      <div className="noise-overlay" />
      <div className="scanlines" />
      <div className="vignette" />

      <motion.div
        key="login-panel"
        initial={{ opacity: 0, transform: 'translateY(12px) scale(0.98)' }}
        animate={{ opacity: 1, transform: 'translateY(0px) scale(1)' }}
        exit={{ opacity: 0, transition: EXIT_FAST }}
        transition={{ duration: 0.32, ease: EASE_OUT }}
        className="w-full max-w-md relative my-auto"
      >
        <div className="bg-surface-raised rounded-card shadow-panel relative overflow-hidden">
          <div className="p-6 sm:p-8">
            <h1 className="text-display text-4xl sm:text-5xl text-bone mb-6">
              {tCommon('brand.limbo')}<span className="text-accent">{tCommon('brand.os')}</span>
            </h1>

            {view !== 'recover' && (
              <div role="tablist" aria-label={t('auth.tabs.label')} className="grid grid-cols-2 gap-1 p-1 mb-7 rounded-control bg-surface-sunken shadow-pressed">
                {(['signin', 'signup'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={view === tab}
                    disabled={busy}
                    onClick={() => go(tab)}
                    className={`min-h-11 py-2.5 rounded-inset text-xs font-display font-bold uppercase tracking-[0.1em] transition-colors duration-(--duration-fast) ${
                      view === tab ? 'bg-surface-panel text-bone shadow-hairline' : 'text-ash-500 hover:text-ash-200'
                    }`}
                  >
                    {t(`auth.tabs.${tab}`)}
                  </button>
                ))}
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={view} {...viewMotion} role={view !== 'recover' ? 'tabpanel' : undefined}>
                {view === 'signin' && (
                  <SignInView
                    busy={busy}
                    setBusy={setBusy}
                    externalError={providerError}
                    onSuccess={onLogin}
                    onForgot={(email) => go('recover', email)}
                    initialIdentifier={carryEmail}
                  />
                )}
                {view === 'signup' && (
                  <SignUpView
                    busy={busy}
                    setBusy={setBusy}
                    onSuccess={(account) => onLogin(account)}
                    onGoToSignIn={(email) => go('signin', email)}
                  />
                )}
                {view === 'recover' && (
                  <RecoverView busy={busy} setBusy={setBusy} initialEmail={carryEmail} onBack={(email) => go('signin', email)} />
                )}
              </motion.div>
            </AnimatePresence>

            {view !== 'recover' && (
              <div className="mt-8 space-y-4">
                <OrDivider label={view === 'signup' ? t('auth.provider.signupVia') : t('login.orVia')} />
                <ProviderButtons disabled={busy} onSelect={handleProviderLogin} />
                {view === 'signup' && providerError && (
                  <p role="alert" className="text-sm text-error">{providerError}</p>
                )}
                <p className="text-xs leading-relaxed text-ash-500 text-center">
                  {t('auth.provider.legalNotice')}{' '}
                  <a href={LEGAL_PATHS.terms} target="_blank" rel="noreferrer" className="text-ash-300 underline underline-offset-2 hover:text-bone">
                    {t('auth.signup.termsLink')}
                  </a>{' '}
                  {t('auth.signup.acceptJoin')}{' '}
                  <a href={LEGAL_PATHS.privacy} target="_blank" rel="noreferrer" className="text-ash-300 underline underline-offset-2 hover:text-bone">
                    {t('auth.signup.privacyLink')}
                  </a>
                  .
                </p>
              </div>
            )}
          </div>
          <div className="bg-surface-panel h-10 flex items-center px-6 sm:px-8 justify-between border-t border-border">
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className={`w-1.5 h-3 rounded-inset ${busy ? 'animate-led bg-accent' : 'bg-border-strong'}`} style={{ animationDelay: `${i * 0.1}s` }} />
              ))}
            </div>
            <div className="flex items-center gap-3">
              <Link
                to="/oraculo"
                className="tap-target inline-flex items-center gap-1.5 text-[10px] font-display font-bold uppercase tracking-[0.12em] text-ash-400 hover:text-accent transition-colors"
              >
                <Sparkles size={12} />
                <span>{tCommon('oracle.entryLink')}</span>
              </Link>
              <button
                type="button"
                onClick={() => setAboutOpen(true)}
                aria-label={tCommon('about.openAria')}
                title={tCommon('about.title')}
                className="tap-target w-7 h-7 -mr-2 flex items-center justify-center rounded-control text-ash-500 hover:text-white hover:bg-white/[0.05] transition-colors"
              >
                <Info size={14} />
              </button>
            </div>
          </div>
        </div>
      </motion.div>

      <BootLogColumn lines={t('login.bootLog', { returnObjects: true }) as string[]} label={t('login.side.masterAccess')} />
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}

/** Coluna de CRT com o log de boot do hero (só em telas largas, onde há espaço lateral). */
function BootLogColumn({ lines, label }: { lines: string[]; label: string }) {
  return (
    <div className="hidden xl:block absolute left-10 2xl:left-16 top-1/2 -translate-y-1/2 w-72" aria-hidden>
      <div className="rounded-card bg-surface-sunken p-1.5 shadow-panel">
        <div className="relative overflow-hidden rounded-inset bg-[#07110a] px-5 py-5 shadow-pressed">
          <div className="scanline animate-scanline opacity-60" />
          <motion.ul
            initial="hidden"
            animate="visible"
            variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.11, delayChildren: 0.35 } } }}
            className="space-y-1 font-mono text-[11px] leading-relaxed text-phosphor-300 [text-shadow:0_0_6px_rgba(118,212,104,0.45)]"
          >
            {lines.map((line, i) => (
              <motion.li
                key={i}
                variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { duration: 0.01 } } }}
                className={i === 2 ? 'pt-2' : i === 4 ? 'pt-2 border-t border-phosphor-500/20 mt-2' : undefined}
              >
                {line}
              </motion.li>
            ))}
            <motion.li
              variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { duration: 0.01 } } }}
              className="pt-1"
            >
              ? <span className="inline-block w-2 h-3 align-middle bg-phosphor-300 animate-blink" />
            </motion.li>
          </motion.ul>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3 px-1">
        <Cpu size={13} className="text-accent" />
        <span className="text-protocol text-ash-400">{label}</span>
        <span className="flex-1 h-px bg-border-subtle" />
        <span className="lmb-led text-accent animate-led" />
      </div>
    </div>
  );
}
