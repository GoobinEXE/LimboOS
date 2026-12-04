import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { auth } from '../../lib/firebase';
import { fetchPlayerMemberships } from '../../store/firestore';
import { safetyService, type Block, type SafetyTarget } from '../../services/SafetyService';
import RetroSpinner from '../player/RetroSpinner';
import { AuthAlert } from '../auth/authUi';
import SafetyDialog from './SafetyDialog';

/** Conta e segurança → Mesas e bloqueios: denunciar, sair ou bloquear uma mesa e desfazer bloqueios. */
export default function TablesAndBlocks() {
  const { t } = useTranslation('player');
  const [tables, setTables] = useState<{ wsId: string; workspaceName: string }[] | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [target, setTarget] = useState<SafetyTarget | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return undefined;
    let cancelled = false;
    fetchPlayerMemberships(uid)
      .then((list) => !cancelled && setTables(list))
      .catch(() => {
        if (cancelled) return;
        setTables([]);
        setError(t('safety.error'));
      });
    const unsubscribe = safetyService.subscribeBlocks(setBlocks);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [t]);

  const unblock = async (block: Block) => {
    setBusyId(block.id);
    setError(null);
    try {
      await safetyService.unblock(block.id);
    } catch (err) {
      console.error('[TablesAndBlocks] unblock failed:', err);
      setError(t('safety.error'));
    } finally {
      setBusyId(null);
    }
  };

  const row = 'flex items-center justify-between gap-3 rounded-control bg-surface-sunken pl-4 pr-2 py-2';
  const action = 'tap-target min-h-9 shrink-0 rounded-control bg-surface-panel px-3 text-xs text-ash-200 hover:text-white transition-colors disabled:opacity-50';

  return (
    <div className="space-y-4">
      {tables === null ? (
        <RetroSpinner size="sm" />
      ) : tables.length === 0 ? (
        <p className="text-xs leading-relaxed text-ash-400">{t('safety.manage.noTables')}</p>
      ) : (
        <ul className="space-y-2">
          {tables.map((table) => {
            const label = table.workspaceName || t('safety.manage.unnamed');
            return (
              <li key={table.wsId} className={row}>
                <span className="min-w-0 truncate text-sm text-ash-200">{label}</span>
                <button type="button" onClick={() => setTarget({ kind: 'table', wsId: table.wsId, label })} aria-label={t('safety.manage.optionsAria', { name: label })} className={action}>
                  {t('safety.manage.options')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {blocks.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs text-ash-400">{t('safety.manage.blocked')}</h4>
          <ul className="space-y-2">
            {blocks.map((block) => {
              const label = block.label || t('safety.manage.unnamed');
              return (
                <li key={block.id} className={row}>
                  <span className="min-w-0 truncate text-sm text-ash-200">{t(`safety.manage.${block.kind}`, { name: label })}</span>
                  <button type="button" disabled={busyId === block.id} onClick={() => void unblock(block)} aria-label={t('safety.manage.unblockAria', { name: label })} className={action}>
                    {t('safety.manage.unblock')}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <AuthAlert message={error} />
      <SafetyDialog target={target} onClose={() => setTarget(null)} />
    </div>
  );
}
