import { useEffect, useState } from 'react';
import { isNative } from '../../lib/native/platform';
import { pushService, type PushPermission } from '../../services/PushService';
import type { NotificationPrefs } from '../../types/player';

const CATEGORIES: (keyof NotificationPrefs)[] = [
  'intel', 'sms', 'achievements', 'oracle', 'gm', 'reminders', 'updates', 'service', 'news',
];
/** Novidades dependem de autorização: começam desligadas. As demais começam ligadas. */
const OPT_IN: ReadonlySet<keyof NotificationPrefs> = new Set(['news']);
const isOn = (prefs: NotificationPrefs, category: keyof NotificationPrefs) =>
  (OPT_IN.has(category) ? prefs[category] === true : prefs[category] !== false);

/** Canais de notificação da conta, comuns a todos os aparelhos. Só existem no app nativo. */
export function useNotificationPrefs() {
  const [prefs, setPrefs] = useState<NotificationPrefs>({});
  const [permission, setPermission] = useState<PushPermission>('unsupported');

  useEffect(() => {
    if (!isNative()) return;
    void pushService.getPermission().then(setPermission).catch(() => undefined);
    void pushService.loadPrefs().then(setPrefs).catch((err) => console.warn('[Push] prefs:', err));
  }, []);

  const toggle = (category: keyof NotificationPrefs) => {
    const previous = prefs;
    const next = { ...prefs, [category]: !isOn(prefs, category) };
    setPrefs(next);
    void pushService.savePrefs(next).catch((err) => {
      console.warn('[Push] salvar prefs:', err);
      setPrefs(previous);
    });
  };

  const enable = async () => {
    setPermission(await pushService.requestPermission().catch(() => 'prompt' as PushPermission));
  };

  return {
    available: isNative(),
    permission,
    channels: CATEGORIES.map((category) => ({ category, enabled: isOn(prefs, category) })),
    toggle,
    enable,
  };
}
