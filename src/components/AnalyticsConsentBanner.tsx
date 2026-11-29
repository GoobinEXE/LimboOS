import { useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  getAnalyticsConsent,
  isMinorAccount,
  setAnalyticsConsent,
  subscribeAnalyticsConsent,
} from '../lib/analyticsConsent';
import { LEGAL_PATHS } from '../legal/legal';
import { EASE_OUT } from '../lib/motion';

function snapshot(): string {
  return `${getAnalyticsConsent() ?? 'unset'}:${isMinorAccount() ? 'minor' : 'adult'}`;
}

/**
 * Aviso de métricas de uso, na primeira abertura em cada aparelho. Até a resposta o
 * Google Analytics não carrega. Recusar e aceitar têm o mesmo peso visual.
 */
export default function AnalyticsConsentBanner() {
  const { t } = useTranslation('common');
  useSyncExternalStore(subscribeAnalyticsConsent, snapshot, snapshot);
  const visible = getAnalyticsConsent() === null && !isMinorAccount();

  return (
    <AnimatePresence>
      {visible && (
        <motion.section
          key="analytics-consent"
          role="region"
          aria-labelledby="analytics-consent-text"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.22, ease: EASE_OUT }}
          className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[10002] rounded-inset bg-surface-panel p-4 shadow-panel sm:inset-x-auto sm:right-6 sm:max-w-sm"
        >
          <p id="analytics-consent-text" className="text-[13px] leading-snug text-bone">
            {t('analyticsConsent.text')}{' '}
            <a
              href={LEGAL_PATHS.privacy}
              target="_blank"
              rel="noreferrer"
              className="text-ash-300 underline underline-offset-2 hover:text-bone"
            >
              {t('analyticsConsent.policy')}
            </a>
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setAnalyticsConsent('denied')}
              className="lmb-btn lmb-btn-ghost min-h-11 flex-1"
            >
              {t('analyticsConsent.decline')}
            </button>
            <button
              type="button"
              onClick={() => setAnalyticsConsent('granted')}
              className="lmb-btn lmb-btn-primary min-h-11 flex-1"
            >
              {t('analyticsConsent.accept')}
            </button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
