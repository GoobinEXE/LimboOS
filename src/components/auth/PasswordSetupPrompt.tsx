import { useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { KeyRound } from 'lucide-react';
import type { User } from 'firebase/auth';
import { EASE_OUT } from '../../lib/motion';
import CreatePasswordForm from './CreatePasswordForm';

const DISMISS_KEY = 'limboos.passwordPrompt.dismissed';

/** "Agora não" vale até o fim da sessão do navegador: o pedido volta no próximo login. */
export function passwordPromptDismissed(uid: string): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === uid;
  } catch {
    return false;
  }
}

/**
 * Conta que só entra pelo Google ou pela Apple: pede para criar uma senha, para que o
 * e-mail da conta também sirva de login. Pode ser adiado.
 */
export default function PasswordSetupPrompt({ user, displayName, onClose }: { user: User; displayName: string; onClose: () => void }) {
  const { t } = useTranslation('common');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const email = user.email ?? '';

  const later = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, user.uid);
    } catch {
      // Sem sessionStorage o pedido só volta a aparecer ao recarregar.
    }
    onClose();
  };

  return (
    <motion.div
      className="fixed inset-0 z-[10030] flex items-end sm:items-center justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div className="absolute inset-0 bg-black/80" aria-hidden />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-prompt-title"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.26, ease: EASE_OUT }}
        className="relative w-full sm:max-w-md max-h-[94dvh] overflow-y-auto custom-scrollbar bg-surface-raised rounded-t-card sm:rounded-card shadow-panel p-6 sm:p-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5"
      >
        <div className="w-11 h-11 rounded-card bg-accent-20 flex items-center justify-center text-accent">
          <KeyRound size={20} aria-hidden />
        </div>
        <div className="space-y-2">
          <h2 id="password-prompt-title" className="text-display text-xl text-bone">{t('auth.passwordPrompt.title')}</h2>
          <p className="text-sm leading-relaxed text-ash-300 break-words">{t('auth.passwordPrompt.body', { email })}</p>
        </div>
        <CreatePasswordForm
          email={email}
          displayName={displayName}
          idPrefix="password-prompt"
          hideIntro
          busy={busy}
          setBusy={setBusy}
          onDone={() => setDone(true)}
        />
        <button
          type="button"
          onClick={done ? onClose : later}
          disabled={busy}
          className="lmb-btn lmb-btn-ghost w-full py-3 text-xs disabled:opacity-50"
        >
          {done ? t('auth.upgrade.mergedContinue') : t('auth.passwordPrompt.later')}
        </button>
      </motion.div>
    </motion.div>
  );
}
