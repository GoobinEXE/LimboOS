import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell } from 'lucide-react';
import { isNative } from '../../lib/native/platform';
import { pushService, type PushPermission } from '../../services/PushService';

/** No app nativo, oferece o aviso de quando o resultado do Oráculo sair. */
export default function OracleNotifyCard() {
  const { t } = useTranslation('common');
  const [permission, setPermission] = useState<PushPermission>('unsupported');
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!isNative()) return;
    void pushService.getPermission().then(setPermission).catch(() => undefined);
  }, []);

  if (permission === 'unsupported') return null;

  const enable = async () => {
    setAsking(true);
    setPermission(await pushService.requestPermission().catch(() => 'prompt' as PushPermission));
    setAsking(false);
  };

  return (
    <div className="bg-surface-panel/60 rounded-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
      <span className="flex items-center gap-2 text-ash-300">
        <Bell size={14} className="text-accent shrink-0" />
        {permission === 'granted'
          ? t('oracle.notify.on')
          : permission === 'denied'
            ? t('oracle.notify.denied')
            : t('oracle.notify.ask')}
      </span>
      {permission === 'prompt' && (
        <button
          type="button"
          disabled={asking}
          onClick={() => void enable()}
          className="lmb-btn lmb-btn-primary h-9 px-4 text-xs uppercase tracking-wider"
        >
          {t('oracle.notify.enable')}
        </button>
      )}
    </div>
  );
}
