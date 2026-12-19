import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { onSnapshot } from 'firebase/firestore';
import { ShieldBan, ShieldCheck } from 'lucide-react';
import { campaignStateDoc } from '../../lib/tenantScope';
import { setDiskRepairAllowed as saveDiskRepairAllowed, setLimboMilitarySeizure } from '../../store/firestore';
import { activityLogger } from '../../services/ActivityLogger';
import type { LimboGlobalState } from '../../types/player';
import { LIMBO_THREAD_COUNT } from '../../components/LimboBoard';

/**
 * Controles de sessão da missão ativa (Limbo + DiskRepair), no Ao Vivo. O estado
 * vale só para esta campanha: workspaces/{ws}/campaigns/{c}/state/live.
 */
export default function SessionGlobalsPanel({ campaignId }: { campaignId?: string | null }) {
  const { t } = useTranslation('admin');
  const [limboState, setLimboState] = useState<LimboGlobalState>({ seized: false });
  const [diskRepairAllowed, setDiskRepairAllowed] = useState(false);

  useEffect(() => {
    setLimboState({ seized: false });
    setDiskRepairAllowed(false);
    if (!campaignId) return;
    return onSnapshot(campaignStateDoc(campaignId, 'live'), (snap) => {
      const data = snap.exists() ? snap.data() : {};
      setLimboState({ seized: !!data.seized, ...data } as LimboGlobalState);
      setDiskRepairAllowed(!!data.diskRepairAllowed);
    }, (err) => console.warn('[SessionGlobalsPanel] state listener error:', err));
  }, [campaignId]);

  if (!campaignId) {
    return (
      <div className="bg-surface-container-low p-5 rounded-sm">
        <p className="text-[10px] font-display font-bold uppercase tracking-wider text-ash-500">
          {t('sessionGlobals.pickMission')}
        </p>
      </div>
    );
  }

  const toggleLimboMilitary = async () => {
    const next = !limboState.seized;
    activityLogger.logTrace('limbo_military_step', `Limbo USArmy → ${next ? 'ATIVO' : 'INATIVO'}`);
    await setLimboMilitarySeizure(campaignId, next);
    activityLogger.logAdmin('mestre', 'limbo_military_toggle', `Limbo USArmy ${next ? 'ATIVADO' : 'DESATIVADO'} na missão`, {
      seized: next,
      campaignId,
    });
  };

  const toggleDiskRepair = async () => {
    const newState = !diskRepairAllowed;
    await saveDiskRepairAllowed(campaignId, newState);
    activityLogger.logAdmin('mestre', 'disk_repair_toggle', `DiskRepair ${newState ? 'ATIVADO' : 'DESATIVADO'}`, {
      diskRepairAllowed: newState,
      campaignId,
    });
  };

  const readCount = (limboState.readThreadIds || []).length;

  return (
    <div className="grid grid-cols-1 gap-px overflow-hidden rounded-card md:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] md:gap-4 md:overflow-visible md:rounded-none">
      <div
        className={`min-w-0 bg-surface-container-low p-4 md:p-5 md:rounded-sm flex flex-col gap-3 md:gap-4 transition ${
          limboState.seized
            ? 'shadow-[0_0_24px_rgba(239,68,68,0.15)] bg-red-500/10'
            : 'bg-accent-10'
        }`}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-display font-bold uppercase tracking-wider text-ash-500">
            {t('sessionGlobals.limboTitle')}
          </h3>
          {limboState.seized && <div className="hidden md:block w-2 h-2 rounded-full bg-red-500 animate-led" />}
          <span
            className={`md:hidden text-[11px] font-mono tabular-nums ${
              limboState.seized ? 'text-red-500/70' : 'text-phosphor-500/70'
            }`}
          >
            {t('sessionGlobals.readShort', { read: readCount, total: LIMBO_THREAD_COUNT })}
          </span>
        </div>
        <div className="flex items-center gap-3 font-display font-black uppercase text-base">
          {limboState.seized ? (
            <span className="text-red-500 flex items-center gap-2">
              <ShieldBan size={18} /> {t('sessionGlobals.militaryLock')}
            </span>
          ) : (
            <span className="text-phosphor-500 flex items-center gap-2">
              <ShieldCheck size={18} /> {t('sessionGlobals.gridOpen')}
            </span>
          )}
        </div>
        <p
          className={`hidden md:block text-[10px] font-mono font-bold uppercase tracking-wider ${
            limboState.seized ? 'text-red-500/70' : 'text-phosphor-500/70'
          }`}
        >
          {t('sessionGlobals.readGlobal', {
            read: readCount,
            total: LIMBO_THREAD_COUNT,
          })}
        </p>
        <div className="flex items-center justify-between gap-3 md:block md:bg-primary/5 md:p-3 md:rounded-sm">
          <p className="text-[10px] font-display font-black text-primary uppercase tracking-wider md:mb-1">
            {t('sessionGlobals.ipHint')}
          </p>
          <p className="text-sm font-mono font-black text-bone tracking-wider">212.45.1.1</p>
        </div>
        <button
          type="button"
          onClick={toggleLimboMilitary}
          className={`h-11 w-full px-5 font-display font-black uppercase text-[10px] tracking-wider transition rounded-sm md:h-auto md:w-auto md:self-start md:py-2 ${
            limboState.seized
              ? 'bg-red-600 text-bone'
              : 'bg-[#333] text-ash-400 hover:bg-[#444]'
          } active:translate-y-px`}
        >
          {limboState.seized ? t('sessionGlobals.normalize') : t('sessionGlobals.forceUsarmy')}
        </button>
      </div>

      <div className="min-w-0 bg-surface-container-low px-4 py-2 md:p-5 md:rounded-sm flex flex-col gap-4">
        <h3 className="hidden md:block text-[10px] font-display font-bold uppercase tracking-wider text-ash-500">
          {t('sessionGlobals.protocols')}
        </h3>
        <div className="flex items-center justify-between gap-4 min-h-12 md:p-4 md:bg-black/40 md:rounded-sm">
          <div>
            <p className="font-display font-black text-sm text-bone uppercase">{t('sessionGlobals.diskRepair')}</p>
          </div>
          <button
            type="button"
            onClick={toggleDiskRepair}
            className={`tap-target relative shrink-0 w-14 h-7 rounded-full transition ${
              diskRepairAllowed
                ? 'bg-primary/20 shadow-[0_0_10px_rgba(255,140,0,0.2)]'
                : 'bg-ash-900'
            }`}
            role="switch"
            aria-checked={diskRepairAllowed}
            aria-label={t('sessionGlobals.diskRepair')}
          >
            <div
              className={`absolute top-1.5 left-1.5 w-4 h-4 rounded-full transition-transform duration-300 ${
                diskRepairAllowed
                  ? 'translate-x-7 bg-primary shadow-[0_0_8px_rgba(255,140,0,0.8)]'
                  : 'translate-x-0 bg-ash-800'
              }`}
            />
          </button>
        </div>
        <p className="hidden md:block text-[10px] text-ash-500 font-display font-bold uppercase tracking-wide leading-relaxed">
          {t('sessionGlobals.hint')}
        </p>
      </div>
    </div>
  );
}
