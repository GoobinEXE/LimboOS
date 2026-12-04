import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEmulators } from '../../lib/firebase';

/**
 * Caixa "Não sou um robô" do Google reCAPTCHA v2. O token vai para a Function
 * requestSignupCode, que o confere no servidor. Chave do site em VITE_RECAPTCHA_SITE_KEY;
 * em desenvolvimento e no emulador, sem a variável, usa a chave de teste do Google (aprova sempre).
 */
const TEST_SITE_KEY = '6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI';
const SITE_KEY = (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined)
  || (import.meta.env.DEV || useEmulators ? TEST_SITE_KEY : '');

interface Grecaptcha {
  render: (el: HTMLElement, opts: Record<string, unknown>) => number;
  reset: (id?: number) => void;
}
declare global {
  interface Window {
    grecaptcha?: Grecaptcha;
    __limboRecaptchaReady?: () => void;
  }
}

let loading: Promise<Grecaptcha> | null = null;

function loadRecaptcha(lang: string): Promise<Grecaptcha> {
  if (window.grecaptcha?.render) return Promise.resolve(window.grecaptcha);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    window.__limboRecaptchaReady = () => resolve(window.grecaptcha!);
    const script = document.createElement('script');
    script.src = `https://www.google.com/recaptcha/api.js?onload=__limboRecaptchaReady&render=explicit&hl=${encodeURIComponent(lang)}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      loading = null;
      reject(new Error('recaptcha-load-failed'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export interface RecaptchaHandle {
  reset: () => void;
}

export const recaptchaConfigured = Boolean(SITE_KEY);

const RecaptchaBox = forwardRef<RecaptchaHandle, { onToken: (token: string | null) => void }>(function RecaptchaBox(
  { onToken },
  ref,
) {
  const { t, i18n } = useTranslation('player');
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<number | null>(null);
  const [failed, setFailed] = useState(false);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useImperativeHandle(ref, () => ({
    reset: () => {
      if (widget.current !== null) window.grecaptcha?.reset(widget.current);
      onTokenRef.current(null);
    },
  }));

  useEffect(() => {
    if (!SITE_KEY || !box.current) return;
    let cancelled = false;
    const lang = (i18n.resolvedLanguage ?? 'pt-BR').startsWith('en') ? 'en' : 'pt-BR';
    loadRecaptcha(lang)
      .then((g) => {
        if (cancelled || !box.current || widget.current !== null) return;
        widget.current = g.render(box.current, {
          sitekey: SITE_KEY,
          theme: 'dark',
          // A caixa normal tem 304 px fixos e vazaria do cartão em telas estreitas.
          size: box.current.clientWidth < 304 ? 'compact' : 'normal',
          callback: (token: string) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [i18n.resolvedLanguage]);

  if (!SITE_KEY) {
    return <p className="text-xs text-error">{t('auth.captcha.notConfigured')}</p>;
  }
  return (
    <div className="space-y-2">
      <div
        // O iframe do Google é claro: herdar o color-scheme escuro da página pinta uma borda branca nele.
        className="min-h-[78px] [color-scheme:light]"
        ref={box}
        aria-label={t('auth.captcha.label')}
      />
      {failed && <p className="text-xs text-error">{t('auth.captcha.loadFailed')}</p>}
    </div>
  );
});

export default RecaptchaBox;
