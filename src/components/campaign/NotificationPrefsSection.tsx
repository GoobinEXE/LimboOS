import { useTranslation } from 'react-i18next';
import { useNotificationPrefs } from '../../player/hooks/useNotificationPrefs';

/** Canais de notificação da conta. Só existe no app nativo. */
export default function NotificationPrefsSection() {
  const { t } = useTranslation('player');
  const { available, permission, channels, toggle, enable } = useNotificationPrefs();

  if (!available) return null;

  return (
    <section className="space-y-3">
      <h3 className="text-protocol text-primary">{t('push.prefs.title')}</h3>
      {permission === 'denied' && <p className="text-xs leading-relaxed text-ash-400">{t('push.prefs.denied')}</p>}
      {permission === 'prompt' && (
        <button type="button" onClick={enable} className="w-full py-3 rounded-control bg-accent text-protocol text-[10px] text-black">
          {t('push.prefs.enable')}
        </button>
      )}
      <div className="rounded-card bg-surface-raised divide-y divide-border-subtle">
        {channels.map(({ category, enabled }) => (
            <button
              key={category}
              type="button"
              role="switch"
              aria-checked={enabled}
              onClick={() => toggle(category)}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left"
            >
              <span className="text-[11px] font-semibold text-white uppercase tracking-wide">{t(`push.prefs.${category}`)}</span>
              <span className={`text-mono-ui text-[10px] ${enabled ? 'text-primary' : 'text-ash-500'}`}>
                {enabled ? t('push.prefs.on') : t('push.prefs.off')}
              </span>
            </button>
        ))}
      </div>
      <p className="text-[11px] leading-relaxed text-ash-500">{t('push.prefs.newsNote')}</p>
    </section>
  );
}
