import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MailCheck } from 'lucide-react';
import { requestPasswordReset } from '../../store/profile';
import { AuthAlert } from './authUi';

/** Intervalo mínimo entre dois envios do link. */
const RESEND_COOLDOWN_S = 30;

/**
 * Cria a senha de uma conta que só entra pelo Google ou pela Apple. A senha nunca é
 * digitada aqui: o link vai para o e-mail da conta, que prova a posse do endereço, e a
 * pessoa cria a senha na página do link (/conta/acao). Depois disso, o e-mail e essa
 * senha também abrem a mesma conta.
 */
export default function CreatePasswordForm({
  email,
  hideIntro,
  busy,
  setBusy,
}: {
  email: string;
  hideIntro?: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const { t } = useTranslation('player');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const send = async () => {
    setBusy(true);
    setError(null);
    const result = await requestPasswordReset(email);
    setBusy(false);
    if (!result.ok) {
      setError((result as Extract<typeof result, { ok: false }>).message);
      return;
    }
    setSent(true);
    setCooldown(RESEND_COOLDOWN_S);
  };

  return (
    <div className="space-y-4">
      {!hideIntro && (
        <p className="text-sm leading-relaxed text-ash-300 break-words">{t('accountSecurity.createPassword.body', { email })}</p>
      )}
      {sent && (
        <div role="status" className="rounded-control bg-phosphor-500/10 p-3 flex items-start gap-3">
          <MailCheck size={14} className="text-phosphor-300 shrink-0 mt-0.5" aria-hidden />
          <span className="text-sm leading-snug text-phosphor-300 break-words">{t('accountSecurity.createPassword.sent', { email })}</span>
        </div>
      )}
      <AuthAlert message={error} />
      <button
        type="button"
        onClick={() => void send()}
        disabled={busy || cooldown > 0}
        className="lmb-btn lmb-btn-primary w-full py-3 text-xs disabled:opacity-50"
      >
        {busy
          ? t('accountSecurity.saving')
          : cooldown > 0
            ? t('accountSecurity.createPassword.wait', { seconds: cooldown })
            : sent
              ? t('accountSecurity.createPassword.resend')
              : t('accountSecurity.createPassword.submit')}
      </button>
    </div>
  );
}
