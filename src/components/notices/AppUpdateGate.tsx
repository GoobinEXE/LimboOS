import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Download, X } from 'lucide-react';
import { getPlatform, isNative } from '../../lib/native/platform';
import { openExternalUrl } from '../../lib/native/externalLinks';
import { useOverlay } from '../../lib/overlayStack';
import { noticeService, type AppRelease } from '../../services/NoticeService';
import { OPEN_UPDATE_EVENT } from '../../services/PushService';

const SNOOZE_KEY = 'limboos.update.snooze';
const SNOOZE_MS = 3 * 86_400_000;

function snoozedFor(build: number): boolean {
  try {
    const raw = JSON.parse(localStorage.getItem(SNOOZE_KEY) || 'null') as { build: number; until: number } | null;
    return Boolean(raw && raw.build === build && raw.until > Date.now());
  } catch {
    return false;
  }
}

function snooze(build: number): void {
  try {
    localStorage.setItem(SNOOZE_KEY, JSON.stringify({ build, until: Date.now() + SNOOZE_MS }));
  } catch {
    // Sem storage: o aviso volta na próxima abertura.
  }
}

const formatSize = (bytes: number, locale: string) =>
  `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1048576)} MB`;

/**
 * Atualização do app Android distribuído por APK (fora das lojas). Compara o build
 * instalado com appConfig/android: abaixo de minSupportedBuild trava o app até
 * atualizar; abaixo do build publicado mostra a faixa, que dá para adiar 3 dias.
 * iOS e navegador não passam por aqui (o site atualiza sozinho com UpdateNotice).
 */
export default function AppUpdateGate() {
  const { t, i18n } = useTranslation('common');
  const [installed, setInstalled] = useState<number | null>(null);
  const [release, setRelease] = useState<AppRelease | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [details, setDetails] = useState(false);
  const enabled = isNative() && getPlatform() === 'android';

  useEffect(() => {
    if (!enabled) return;
    void import('@capacitor/app')
      .then(({ App }) => App.getInfo())
      .then((info) => setInstalled(Number.parseInt(info.build, 10) || null))
      .catch((err) => console.warn('[Update] build instalado:', err));
    return noticeService.subscribeRelease(setRelease);
  }, [enabled]);

  useEffect(() => {
    const open = () => {
      setDismissed(false);
      setDetails(true);
    };
    window.addEventListener(OPEN_UPDATE_EVENT, open);
    return () => window.removeEventListener(OPEN_UPDATE_EVENT, open);
  }, []);

  const outdated = Boolean(enabled && release && installed && installed < release.build);
  const required = Boolean(outdated && release && installed && installed < release.minSupportedBuild);
  const showBanner = outdated && !required && !dismissed && !details && release && !snoozedFor(release.build);

  useOverlay(details && !required, () => setDetails(false), { id: 'app-update' });

  if (!outdated || !release) return null;

  const locale = i18n.language?.startsWith('pt') ? 'pt-BR' : 'en-US';
  const notes = locale === 'pt-BR' ? release.notes.pt : release.notes.en;
  const download = () => void openExternalUrl(release.apkUrl).catch((err) => console.warn('[Update] download:', err));
  const howTo = () => void openExternalUrl(release.pageUrl).catch((err) => console.warn('[Update] página:', err));
  const later = () => {
    snooze(release.build);
    setDismissed(true);
    setDetails(false);
  };

  return (
    <AnimatePresence>
      {(required || details) && (
        <motion.div
          key="update-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-update-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[10002] flex items-end sm:items-center justify-center bg-black/80 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]"
        >
          <div className="w-full max-w-md rounded-card bg-surface-panel p-5 shadow-panel space-y-4">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="lmb-led text-accent mt-1.5" />
              <div className="min-w-0 flex-1">
                <h2 id="app-update-title" className="text-display text-lg uppercase text-white">
                  {required ? t('appUpdate.requiredTitle') : t('appUpdate.title')}
                </h2>
                <p className="text-mono-ui text-[11px] text-ash-400">
                  {t('appUpdate.meta', {
                    version: release.version,
                    build: release.build,
                    size: formatSize(release.sizeBytes, locale),
                  })}
                </p>
              </div>
              {!required && (
                <button type="button" onClick={() => setDetails(false)} aria-label={t('closeAria')} className="lmb-btn lmb-btn-ghost lmb-btn-icon min-h-11 w-11 text-ash-400">
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="text-[13px] leading-relaxed text-bone">
              {required ? t('appUpdate.requiredBody') : t('appUpdate.body')}
            </p>
            {notes.length > 0 && (
              <ul className="space-y-1.5 rounded-inset bg-surface-sunken p-3 text-[12px] leading-snug text-ash-300">
                {notes.map((note) => <li key={note}>· {note}</li>)}
              </ul>
            )}
            <p className="text-[12px] leading-relaxed text-ash-400">{t('appUpdate.overInstall')}</p>
            <div className="flex flex-col gap-2">
              <button type="button" onClick={download} className="lmb-btn lmb-btn-primary min-h-11 w-full justify-center gap-2">
                <Download size={16} aria-hidden="true" />
                {t('appUpdate.download')}
              </button>
              <button type="button" onClick={howTo} className="lmb-btn lmb-btn-ghost min-h-11 w-full justify-center">
                {t('appUpdate.howTo')}
              </button>
              {!required && (
                <button type="button" onClick={later} className="lmb-btn lmb-btn-ghost min-h-11 w-full justify-center text-ash-400">
                  {t('appUpdate.later')}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      )}
      {showBanner && (
        <motion.div
          key="update-banner"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[10001] flex items-center gap-3 rounded-inset bg-surface-panel py-2 pl-4 pr-2 shadow-panel"
        >
          <span aria-hidden="true" className="lmb-led text-accent" />
          <p className="min-w-0 flex-1 text-[13px] leading-snug text-bone">
            {t('appUpdate.banner', { version: release.version })}
          </p>
          <button type="button" onClick={() => setDetails(true)} className="lmb-btn lmb-btn-primary min-h-11 shrink-0">
            {t('appUpdate.see')}
          </button>
          <button type="button" onClick={later} aria-label={t('appUpdate.later')} className="lmb-btn lmb-btn-ghost lmb-btn-icon min-h-11 w-11 shrink-0 text-ash-400">
            <X size={16} aria-hidden="true" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
