import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAdminPanelActive } from './AdminTabPanel';
import { adminPath } from '../lib/adminNavigation';
import { useAdminNavigate } from '../hooks/useAdminRoute';
import { useTranslation } from 'react-i18next';
import { useDateLocale } from '../../i18n/dateLocale';
import { formatDistanceToNow } from 'date-fns';
import { AnimatePresence, motion } from 'motion/react';
import type { MasterAccount, CharacterData, Group } from '../../types/player';
import type { Campaign } from '../../data/campaigns';
import { isPresenceOnline, presenceStateOf } from '../../lib/tableSettings';
import type { IntelTransfer } from '../../types/table';
import type { AdminActiveSession } from '../hooks/useAdminActiveSession';
import { useToast } from './ToastProvider';
import { ONLINE_WINDOW_MS, useHardwareAccessActions } from '../hooks/useHardwareAccessActions';
import { useModal } from './ConfirmModal';
import SessionGlobalsPanel from './SessionGlobalsPanel';
import { useDeliveryUndo } from '../hooks/useDeliveryUndo';
import { useNow } from '../hooks/useNow';
import { useTablePresence } from '../hooks/useTablePresence';
import LiveDeliverDrawer, {
  type LiveDeliverKind,
  type LiveDeliverTarget,
} from './LiveDeliverDrawer';
import JukeboxPanel from './JukeboxPanel';
import SystemLogPanel from './SystemLogPanel';
import { ADMIN_FADE, listItem, staggerDelay } from '../lib/motion';
import MIcon from './MIcon';
import { presenceSummary } from './table/tableMembers';

interface LiveWorkspaceProps {
  accounts: MasterAccount[];
  characters: { uid: string; char: CharacterData }[];
  groups: Group[];
  campaigns: Campaign[];
  pendingByGroup: ReadonlyMap<string, IntelTransfer[]>;
  errors24h: number;
  limboSeized: boolean;
  activeSession: AdminActiveSession | null;
  onSessionChange: (session: AdminActiveSession | null) => void;
}

interface PresenceRow {
  uid: string;
  label: string;
  email?: string;
  /** Sinal do aparelho na mesa ativa; sem ele, vale o último login. */
  live: boolean;
  inSession: boolean;
  lastSeenMs: number;
  agentName?: string;
  character?: CharacterData;
  forceTerminal?: boolean;
  forceMac?: boolean;
  hasTerminalAccess?: boolean;
  hasMacAccess?: boolean;
  pendingVideo?: boolean;
}

/**
 * Workspace Ao Vivo — sessão ativa, presença selecionável, entrega, push, globais, jukebox e log.
 */
export default function LiveWorkspace({
  accounts,
  characters,
  groups,
  campaigns,
  pendingByGroup,
  errors24h,
  limboSeized,
  activeSession,
  onSessionChange,
}: LiveWorkspaceProps) {
  const { t } = useTranslation('admin');
  const nav = useAdminNavigate();
  const dateLocale = useDateLocale();
  const toast = useToast();
  const { showConfirm, modal } = useModal();
  const { pushDos, pushMac, grantDos, grantMac, isBusy } = useHardwareAccessActions();
  const offerUndo = useDeliveryUndo();
  const panelActive = useAdminPanelActive();
  const now = useNow(20_000, panelActive);
  const [menuUid, setMenuUid] = useState<string | null>(null);
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [deliverKind, setDeliverKind] = useState<LiveDeliverKind | null>(null);
  const [deliverTargets, setDeliverTargets] = useState<LiveDeliverTarget[]>([]);
  const [flashUid, setFlashUid] = useState<string | null>(null);
  const [sessionOnly, setSessionOnly] = useState(true);

  useEffect(() => {
    if (activeSession?.groupId) setSessionOnly(true);
  }, [activeSession?.groupId]);

  useEffect(() => {
    if (!menuUid) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuUid(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuUid]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeSession?.groupId) || null,
    [groups, activeSession?.groupId]
  );

  const presence = useTablePresence(activeGroup?.id, panelActive);
  const pendingCount = activeGroup ? pendingByGroup.get(activeGroup.id)?.length ?? 0 : 0;

  const sessionMemberKeys = useMemo(() => {
    const map = new Map<string, string>(); // uid -> characterId da mesa (o que estiver online, se houver mais de um)
    (activeGroup?.characterSlots || []).forEach((s) => {
      if (!map.has(s.uid) || isPresenceOnline(presence.get(s.characterId), now)) map.set(s.uid, s.characterId);
    });
    return map;
  }, [activeGroup, presence, now]);

  /** Situação de cada vaga da mesa em sessão, com a mesma regra da página da mesa. */
  const sessionStates = useMemo(
    () => (activeGroup?.characterSlots || []).map((s) => ({ state: presenceStateOf(presence.get(s.characterId), activeGroup, now) })),
    [activeGroup, presence, now],
  );

  const sessionMemberUids = useMemo(() => [...sessionMemberKeys.keys()], [sessionMemberKeys]);

  const allOnlineRows = useMemo(() => {
    const charsByUid = new Map<string, CharacterData[]>();
    characters.forEach(({ uid, char }) => {
      if (char.archived) return;
      const list = charsByUid.get(uid) || [];
      list.push(char);
      charsByUid.set(uid, list);
    });

    const online: PresenceRow[] = [];
    accounts.forEach((acc) => {
      const preferredId = sessionMemberKeys.get(acc.uid);
      const signal = preferredId ? presence.get(preferredId) : undefined;
      const live = isPresenceOnline(signal, now);
      const loginMs = acc.lastLogin?.toMillis?.() ?? 0;
      // Quem já deu sinal nesta mesa vale pelo sinal; login recente é a reserva dos demais.
      if (signal ? !live : !loginMs || now - loginMs > ONLINE_WINDOW_MS) return;
      const agents = charsByUid.get(acc.uid) || [];
      const primary =
        (preferredId ? agents.find((c) => c.id === preferredId) : undefined) || agents[0];
      online.push({
        uid: acc.uid,
        inSession: presenceStateOf(signal, activeGroup, now) === 'session',
        label: acc.masterName || acc.displayName || acc.email || acc.uid.slice(0, 8),
        email: acc.email,
        live,
        lastSeenMs: loginMs,
        agentName: primary?.codinome,
        character: primary,
        forceTerminal: Boolean(acc.forceTerminalOpen),
        forceMac: Boolean(acc.forceMacOpen),
        pendingVideo: Boolean(primary?.pendingVideoPlay?.intelId),
        hasTerminalAccess: Boolean(acc.hasTerminalAccess),
        hasMacAccess: Boolean(acc.hasMacAccess),
      });
    });

    // Com sinal primeiro e em ordem fixa, para a lista não dançar a cada batida do aparelho
    online.sort((a, b) =>
      Number(b.live) - Number(a.live) || (a.live ? a.label.localeCompare(b.label, 'pt-BR') : b.lastSeenMs - a.lastSeenMs)
    );
    return online;
  }, [accounts, characters, activeGroup, sessionMemberKeys, presence, now]);

  /** Agentes da mesa em sessão que não estão na lista; `silent` nunca deu sinal de presença. */
  const absent = useMemo(() => {
    const listed = new Set(allOnlineRows.map((r) => r.uid));
    return (activeGroup?.characterSlots || [])
      .filter((s) => !listed.has(s.uid))
      .map((s) => ({
        id: s.characterId,
        name:
          characters.find(({ uid, char }) => uid === s.uid && char.id === s.characterId)?.char.codinome
          || presence.get(s.characterId)?.codinome
          || t('entity.agentNoCodename'),
        silent: !presence.has(s.characterId),
      }));
  }, [activeGroup, allOnlineRows, characters, presence, t]);

  const filteringBySession = Boolean(activeSession?.groupId && sessionOnly && sessionMemberUids.length > 0);

  const rows = useMemo(() => {
    if (!filteringBySession) return allOnlineRows;
    return allOnlineRows.filter((r) => sessionMemberKeys.has(r.uid));
  }, [allOnlineRows, filteringBySession, sessionMemberKeys]);

  const onlineUids = useMemo(() => rows.map((r) => r.uid), [rows]);
  const onlineLabels = useMemo(
    () => rows.map((r) => r.agentName || r.label).join(', '),
    [rows]
  );

  const resolveDeliverTargets = async (preferUids?: string[]): Promise<LiveDeliverTarget[] | null> => {
    let uids = preferUids?.length
      ? preferUids
      : selectedUids.size > 0
        ? [...selectedUids]
        : onlineUids;

    if (uids.length === 0) {
      toast.info(t('live.toast.noOnline'));
      return null;
    }

    if (!preferUids?.length && selectedUids.size === 0 && onlineUids.length > 0) {
      const scopeLabel = filteringBySession
        ? t('live.confirm.scopeSession', { n: onlineUids.length })
        : t('live.confirm.scopeAll', { n: onlineUids.length });
      const ok = await showConfirm(
        filteringBySession ? t('live.confirm.deliverSession') : t('live.confirm.deliverAll'),
        t('live.confirm.deliverBody', { scope: scopeLabel }),
        t('live.confirm.deliverAction')
      );
      if (!ok) return null;
      uids = onlineUids;
    }

    const targets: LiveDeliverTarget[] = [];
    for (const uid of uids) {
      const row = rows.find((r) => r.uid === uid) || allOnlineRows.find((r) => r.uid === uid);
      if (!row?.character) continue;
      targets.push({
        uid,
        characterId: row.character.id,
        character: row.character,
        label: row.agentName || row.label,
      });
    }

    if (targets.length === 0) {
      toast.error(t('live.toast.noCharacter'));
      return null;
    }
    return targets;
  };

  const openDeliver = async (kind: LiveDeliverKind, preferUids?: string[]) => {
    const targets = await resolveDeliverTargets(preferUids);
    if (!targets) return;
    setDeliverTargets(targets);
    setDeliverKind(kind);
  };

  const toggleSelect = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  // Agentes que saíram da lista online deixam de contar como marcados
  useEffect(() => {
    const online = new Set(allOnlineRows.map((r) => r.uid));
    setSelectedUids((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((uid) => {
        if (online.has(uid)) next.add(uid);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [allOnlineRows]);

  const selectAll = () => {
    if (selectedUids.size === onlineUids.length) setSelectedUids(new Set());
    else setSelectedUids(new Set(onlineUids));
  };

  const handlePushDos = async (row: PresenceRow) => {
    try {
      await pushDos([row.uid], row.agentName || row.label);
      toast.success(t('live.toast.dosOk', { target: row.agentName || row.label }));
    } catch {
      toast.error(t('live.toast.dosFail'));
    }
  };

  const handlePushMac = async (row: PresenceRow) => {
    try {
      await pushMac([row.uid], row.agentName || row.label);
      toast.success(t('live.toast.macOk', { target: row.agentName || row.label }));
    } catch {
      toast.error(t('live.toast.macFail'));
    }
  };

  const handleGroupSelect = (groupId: string) => {
    if (!groupId) {
      onSessionChange(null);
      return;
    }
    const group = groups.find((g) => g.id === groupId);
    onSessionChange({
      groupId,
      campaignId: group?.campaignId || activeSession?.campaignId || '',
    });
  };

  const handleCampaignSelect = (campaignId: string) => {
    if (!activeSession?.groupId) return;
    onSessionChange({
      groupId: activeSession.groupId,
      campaignId,
    });
  };

  return (
    <div className="space-y-8">
      {modal}

      {/* Sessão ativa */}
      <section className="bg-surface-container-low/60 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <MIcon name="event_available" className="text-phosphor-400 text-xl" />
            <div className="min-w-0">
              <h2 className="font-display font-bold uppercase tracking-wider text-sm text-bone">
                {t('live.session.title')}
              </h2>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeSession?.campaignId && (
              <button
                type="button"
                onClick={() => nav.go(adminPath.mission(activeSession.campaignId))}
                className="text-[10px] font-display font-bold uppercase tracking-wider px-3 py-1.5 text-primary hover:bg-primary/10 bg-accent-10"
              >
                {t('live.session.openMission')}
              </button>
            )}
            {activeSession?.groupId && (
              <button
                type="button"
                onClick={() => nav.go(adminPath.squad(activeSession.groupId))}
                className="text-[10px] font-display font-bold uppercase tracking-wider px-3 py-1.5 text-primary hover:bg-primary/10 bg-accent-10"
              >
                {t('table.open')}
              </button>
            )}
            {activeGroup && pendingCount > 0 && (
              <button
                type="button"
                onClick={() => nav.go(adminPath.squad(activeGroup.id, 'trocas'))}
                className="inline-flex items-center gap-1.5 text-[10px] font-display font-bold uppercase tracking-wider px-3 py-1.5 bg-primary text-black hover:bg-primary-container"
              >
                <MIcon name="swap_horiz" className="text-sm" />
                {t('table.transfers.waiting', { count: pendingCount })}
              </button>
            )}
            {activeSession && (
              <button
                type="button"
                onClick={() => onSessionChange(null)}
                className="text-[10px] font-display font-bold uppercase tracking-wider px-3 py-1.5 text-ash-500 hover:text-red-400 hover:bg-red-500/10"
              >
                {t('live.session.clear')}
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1.5">
            <span className="text-[10px] font-display font-bold uppercase tracking-wider text-ash-500">
              {t('live.session.squad')}
            </span>
            <select
              value={activeSession?.groupId || ''}
              onChange={(e) => handleGroupSelect(e.target.value)}
              className="w-full bg-black/50 px-3 py-2.5 text-[10px] font-display font-bold uppercase tracking-wider text-bone outline-none"
            >
              <option value="">{t('live.session.noneSquad')}</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="text-[10px] font-display font-bold uppercase tracking-wider text-ash-500">
              {t('live.session.mission')}
            </span>
            <select
              value={activeSession?.campaignId || ''}
              onChange={(e) => handleCampaignSelect(e.target.value)}
              disabled={!activeSession?.groupId}
              className="w-full bg-black/50 px-3 py-2.5 text-[10px] font-display font-bold uppercase tracking-wider text-bone outline-none disabled:opacity-30"
            >
              <option value="">{t('live.session.noneMission')}</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {activeSession?.groupId && (
          <label className="flex items-center gap-2 cursor-pointer group w-fit">
            <input
              type="checkbox"
              checked={sessionOnly}
              onChange={(e) => setSessionOnly(e.target.checked)}
              className="accent-phosphor-500"
            />
            <span className="text-[10px] font-display font-bold uppercase tracking-wider text-ash-400 group-hover:text-phosphor-400">
              {t('live.session.onlySession')}
            </span>
          </label>
        )}
      </section>

      {/* Faixa compacta */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MiniStat label={t('hardware.filter.online')} value={String(allOnlineRows.length)} icon="sensors" accent="emerald" />
        <MiniStat label={t('reports.metric.errors24h')} value={String(errors24h)} icon="error" accent="primary" />
        <MiniStat
          label={t('reports.metric.limbo')}
          value={limboSeized ? t('live.stat.limboTaken') : t('live.stat.limboFree')}
          icon="security"
          accent={limboSeized ? 'red' : 'emerald'}
        />
        <MiniStat
          label={t('live.stat.selected')}
          value={String(selectedUids.size || (rows.length > 0 ? t('live.allTargets') : '0'))}
          icon="checklist"
          accent="primary"
        />
      </div>

      {/* Presença + Entregar */}
      <section className="bg-surface-container-low/60">
        <div className="flex flex-col gap-3 px-4 sm:px-6 py-4 border-b border-primary/10 bg-black/20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="lmb-led text-phosphor-400 animate-led" aria-hidden />
              <div className="min-w-0">
                <h2 className="font-display font-bold uppercase tracking-wider text-sm text-bone truncate">
                  {t('live.presence.title')}
                </h2>
                <span className="text-[12px] text-ash-400 tabular-nums">
                  {filteringBySession ? presenceSummary(sessionStates) : rows.length}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <QuickBtn label={t('live.quick.access')} icon="lock_open" onClick={() => nav.go(adminPath.mesa('acesso'))} />
              <QuickBtn label={t('live.quick.mesa')} icon="groups" onClick={() => nav.go(adminPath.mesa())} />
              <QuickBtn label={t('live.quick.media')} icon="folder_open" onClick={() => nav.go(adminPath.content())} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-display font-bold uppercase tracking-wider text-ash-500 mr-1">
              {t('live.confirm.deliverAction')}
            </span>
            <DeliverBtn label={t('live.deliver.intel')} icon="inventory_2" onClick={() => openDeliver('intel')} disabled={rows.length === 0} />
            <DeliverBtn label={t('live.deliver.achievement')} icon="emoji_events" onClick={() => openDeliver('achievements')} disabled={rows.length === 0} />
            <DeliverBtn label={t('live.deliver.sms')} icon="sms" onClick={() => openDeliver('sms')} disabled={rows.length === 0} />
            <DeliverBtn label={t('intel.type.video')} icon="videocam" onClick={() => openDeliver('video')} disabled={rows.length === 0} />
            <DeliverBtn label={t('live.deliver.push')} icon="notifications" onClick={() => openDeliver('push')} disabled={rows.length === 0} />

            <span className="w-px h-5 bg-white/10 mx-1 hidden sm:block" />

            <button
              type="button"
              disabled={rows.length === 0 || isBusy('dos', 'push')}
              onClick={async () => {
                try {
                  await pushDos(onlineUids, onlineLabels || `${onlineUids.length} online`);
                  toast.success(t('live.toast.dosOk', { target: onlineUids.length }));
                } catch {
                  toast.error(t('live.toast.dosFail'));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary text-black text-[10px] font-display font-bold uppercase tracking-wider hover:bg-primary-container transition-colors disabled:opacity-20"
            >
              <MIcon name="terminal" className="text-sm" />
              {t('live.deliver.dosAll')}
            </button>
            <button
              type="button"
              disabled={rows.length === 0 || isBusy('mac', 'push')}
              onClick={async () => {
                try {
                  await pushMac(onlineUids, onlineLabels || `${onlineUids.length} online`);
                  toast.success(t('live.toast.macOk', { target: onlineUids.length }));
                } catch {
                  toast.error(t('live.toast.macFail'));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-ash-200 text-black text-[10px] font-display font-bold uppercase tracking-wider hover:bg-white transition-colors disabled:opacity-20"
            >
              <MIcon name="laptop_mac" className="text-sm" />
              {t('live.deliver.macAll')}
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-[10px] font-display font-bold uppercase tracking-[0.12em] text-ash-500">
              {filteringBySession
                ? t('live.presence.emptySession')
                : t('live.presence.empty')}
            </p>
            {filteringBySession ? (
              <button
                type="button"
                onClick={() => setSessionOnly(false)}
                className="mt-4 text-[10px] font-display font-bold uppercase tracking-wider text-primary/60 hover:text-primary"
              >
                {t('live.presence.seeAllOnline')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => nav.go(adminPath.mesa('acesso'))}
                className="mt-4 text-[10px] font-display font-bold uppercase tracking-wider text-primary/60 hover:text-primary"
              >
                {t('live.presence.openAccess')}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="px-4 sm:px-6 py-2 border-b border-border-subtle bg-black/15 flex items-center justify-between">
              <button
                type="button"
                onClick={selectAll}
                className="text-[10px] font-display font-bold uppercase tracking-wider text-ash-500 hover:text-primary"
              >
                {selectedUids.size === onlineUids.length
                  ? t('live.presence.clearSelection', { n: selectedUids.size })
                  : t('live.presence.selectAll', { n: rows.length })}
              </button>
              <span className="text-[10px] font-mono text-ash-500 uppercase tracking-wider">
                {selectedUids.size > 0 ? t('live.presence.marked', { n: selectedUids.size }) : t('live.presence.noMark')}
              </span>
            </div>
            <ul className="divide-y divide-white/5 max-h-[min(60vh,520px)] overflow-y-auto custom-scrollbar">
              <AnimatePresence mode="popLayout">
              {rows.map((row, index) => {
                const selected = selectedUids.has(row.uid);
                const dosBusy = isBusy('dos', 'push', row.uid) || isBusy('dos', 'revoke', row.uid);
                const macBusy = isBusy('mac', 'push', row.uid) || isBusy('mac', 'revoke', row.uid);
                const flashed = flashUid === row.uid;
                return (
                  <motion.li
                    key={row.uid}
                    layout
                    variants={listItem}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    transition={{ ...ADMIN_FADE, delay: staggerDelay(index) }}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3 transition-colors ${
                      flashed
                        ? 'bg-primary/20'
                        : selected
                          ? 'bg-primary/5'
                          : 'hover:bg-primary/5'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleSelect(row.uid)}
                        className={`mt-0.5 w-5 h-5 rounded-sm shrink-0 flex items-center justify-center ${
                          selected ? 'bg-primary' : 'bg-surface-container-highest'
                        }`}
                        aria-label={t('live.row.select')}
                      >
                        {selected && (
                          <MIcon name="check" className="text-black text-xs font-black" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <p className="text-[11px] font-display font-bold uppercase tracking-wider text-bone truncate">
                          {row.label}
                          {row.agentName ? (
                            <span className="text-primary/80 font-normal"> // {row.agentName}</span>
                          ) : null}
                        </p>
                        <p className="text-[10px] font-mono text-ash-500 truncate mt-0.5">
                          {row.live ? (
                            <span className={row.inSession ? 'text-phosphor-400' : 'text-ash-200'}>
                              {t(row.inSession ? 'table.inSession' : 'table.elsewhere')}
                            </span>
                          ) : (
                            formatDistanceToNow(row.lastSeenMs, { addSuffix: true, locale: dateLocale })
                          )}
                          {row.email ? ` · ${row.email}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0 sm:pl-8">
                      {row.pendingVideo && (
                        <span className="text-[10px] font-display font-bold uppercase tracking-wider px-2 py-0.5 text-orange-400/80 bg-accent-10">
                          {t('intel.type.video')}
                        </span>
                      )}
                      {row.forceTerminal ? (
                        <span className="text-[10px] font-display font-bold uppercase tracking-wider px-2 py-0.5 text-primary animate-led bg-accent-10">
                          {t('live.row.pushPending')}
                        </span>
                      ) : row.hasTerminalAccess ? (
                        <span className="text-[10px] font-display font-bold uppercase tracking-wider px-2 py-0.5 text-phosphor-500/80">
                          {t('hardware.filter.dos')}
                        </span>
                      ) : null}
                      {row.forceMac ? (
                        <span className="text-[10px] font-display font-bold uppercase tracking-wider px-2 py-0.5 text-tube-400 animate-led">
                          Push Mac
                        </span>
                      ) : row.hasMacAccess ? (
                        <span className="text-[10px] font-display font-bold uppercase tracking-wider px-2 py-0.5 text-ash-400">
                          {t('hardware.filter.mac')}
                        </span>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => openDeliver('intel', [row.uid])}
                        className="text-[10px] font-display font-bold uppercase tracking-wider px-2 py-1 text-primary/80 hover:bg-primary/10 bg-accent-10"
                        title={t('live.row.deliver')}
                      >
                        {t('live.confirm.deliverAction')}
                      </button>
                      <button
                        type="button"
                        disabled={dosBusy}
                        onClick={() => handlePushDos(row)}
                        className="text-[10px] font-display font-bold uppercase tracking-wider px-2.5 py-1 bg-primary text-black hover:bg-primary-container disabled:opacity-30"
                      >
                        DOS
                      </button>
                      <button
                        type="button"
                        disabled={macBusy}
                        onClick={() => handlePushMac(row)}
                        className="text-[10px] font-display font-bold uppercase tracking-wider px-2.5 py-1 bg-ash-200 text-black hover:bg-white disabled:opacity-30"
                      >
                        Mac
                      </button>
                      <PresenceRowMenu
                        open={menuUid === row.uid}
                        onToggle={() => setMenuUid((prev) => (prev === row.uid ? null : row.uid))}
                        onClose={() => setMenuUid(null)}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setMenuUid(null);
                            openDeliver('achievements', [row.uid]);
                          }}
                          className="w-full text-left px-3 py-2 text-[10px] font-display font-bold uppercase tracking-wider text-ash-400 hover:bg-primary/10 hover:text-primary"
                        >
                          {t('live.row.awardAchievement')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuUid(null);
                            openDeliver('sms', [row.uid]);
                          }}
                          className="w-full text-left px-3 py-2 text-[10px] font-display font-bold uppercase tracking-wider text-ash-400 hover:bg-primary/10 hover:text-primary"
                        >
                          {t('live.row.sendSms')}
                        </button>
                        <button
                          type="button"
                          disabled={!row.hasTerminalAccess && !row.forceTerminal}
                          onClick={async () => {
                            setMenuUid(null);
                            try {
                              await grantDos([row.uid], false, row.agentName || row.label);
                              toast.info(t('hardware.toast.dosRevoked', { name: row.agentName || row.label }));
                            } catch {
                              toast.error(t('hardware.toast.revokeDosFail'));
                            }
                          }}
                          className="w-full text-left px-3 py-2 text-[10px] font-display font-bold uppercase tracking-wider text-ash-400 hover:bg-red-500/10 hover:text-red-400 disabled:opacity-20"
                        >
                          {t('live.row.revokeDos')}
                        </button>
                        <button
                          type="button"
                          disabled={!row.hasMacAccess && !row.forceMac}
                          onClick={async () => {
                            setMenuUid(null);
                            try {
                              await grantMac([row.uid], false, row.agentName || row.label);
                              toast.info(t('hardware.toast.macRevoked', { name: row.agentName || row.label }));
                            } catch {
                              toast.error(t('hardware.toast.revokeMacFail'));
                            }
                          }}
                          className="w-full text-left px-3 py-2 text-[10px] font-display font-bold uppercase tracking-wider text-ash-400 hover:bg-red-500/10 hover:text-red-400 disabled:opacity-20"
                        >
                          {t('live.row.revokeMac')}
                        </button>
                      </PresenceRowMenu>
                    </div>
                  </motion.li>
                );
              })}
              </AnimatePresence>
            </ul>
          </>
        )}
        {filteringBySession && absent.length > 0 && (
          <div className="space-y-1 px-4 py-3 text-[13px] leading-snug text-ash-400 shadow-hairline sm:px-6">
            <p>{t('live.presence.absent', { names: absent.map((a) => a.name).join(', ') })}</p>
            {absent.some((a) => a.silent) && (
              <p>{t('live.presence.silent', { names: absent.filter((a) => a.silent).map((a) => a.name).join(', ') })}</p>
            )}
          </div>
        )}
      </section>

      {/* Desktop largo: controles e log lado a lado; jukebox ocupa a largura toda */}
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:items-start">
        <section className="min-w-0 space-y-3">
          <SectionLabel title={t('live.controls')} />
          <SessionGlobalsPanel campaignId={activeSession?.campaignId || null} />
        </section>

        <section className="min-w-0 space-y-3">
          <SectionLabel
            title={t('live.recentLog')}
            action={
              <button
                type="button"
                onClick={() => nav.go(adminPath.system('log'))}
                className="text-[10px] font-display font-bold uppercase tracking-wider text-primary/70 hover:text-primary shrink-0 transition-colors"
              >
                {t('live.fullLog')}
              </button>
            }
          />
          <SystemLogPanel compact filterUids={filteringBySession ? sessionMemberUids : undefined} />
        </section>
      </div>

      <section id="admin-jukebox" className="space-y-3 scroll-mt-6">
        <SectionLabel title={t('live.jukebox')} />
        <JukeboxPanel embedded />
      </section>

      <AnimatePresence>
        {deliverKind && (
          <LiveDeliverDrawer
            key={deliverKind}
            kind={deliverKind}
            targets={deliverTargets}
            groupId={activeSession?.groupId ?? null}
            missionId={
              activeSession?.campaignId ||
              (deliverTargets.length > 0 &&
              deliverTargets.every((d) => d.character.campaignId === deliverTargets[0].character.campaignId)
                ? deliverTargets[0].character.campaignId
                : null)
            }
            onClose={() => {
              setDeliverKind(null);
              setDeliverTargets([]);
            }}
            onSuccess={(receipt) => {
              offerUndo(receipt, activeSession?.campaignId);
              const first = deliverTargets[0]?.uid;
              if (first) {
                setFlashUid(first);
                window.setTimeout(() => setFlashUid(null), 600);
              }
              setDeliverKind(null);
              setDeliverTargets([]);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Menu de ações da linha de presença.
 * Renderiza via portal com position:fixed para não ser cortado por overflow
 * dos painéis (section / main com scroll /).
 */
function PresenceRowMenu({
  open,
  onToggle,
  onClose,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panelActive = useAdminPanelActive();
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open || !btnRef.current) {
      setCoords(null);
      return;
    }
    const place = () => {
      const r = btnRef.current!.getBoundingClientRect();
      const menuW = 176;
      const menuH = menuRef.current?.offsetHeight ?? 160;
      const gap = 4;
      let left = r.right - menuW;
      left = Math.max(8, Math.min(left, window.innerWidth - menuW - 8));
      // Preferir abrir para cima; se não couber, abre para baixo
      const openUp = r.top >= menuH + gap + 8;
      const top = openUp ? r.top - gap - menuH : r.bottom + gap;
      setCoords({ top, left });
    };
    place();
    // Reposiciona após o menu montar (altura real)
    const raf = requestAnimationFrame(place);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open, onClose]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-haspopup="menu"
        className="text-[10px] font-display font-bold uppercase tracking-wider px-2 py-1 text-ash-400 hover:text-bone"
      >
        ⋯
      </button>
      {open &&
        panelActive &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={
              coords
                ? { position: 'fixed', top: coords.top, left: coords.left }
                : { position: 'fixed', top: -9999, left: -9999, visibility: 'hidden' }
            }
            className="z-[200] min-w-44 bg-seam shadow-panel py-1"
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}

function SectionLabel({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <h3 className="lmb-eyebrow flex-1 text-ash-400">{title}</h3>
      {action}
    </div>
  );
}

function MiniStat({
  label,
  value,
  icon,
  accent,
}: {
  label: string;
  value: string;
  icon: string;
  accent: 'emerald' | 'primary' | 'red';
}) {
  const color =
    accent === 'emerald'
      ? 'text-phosphor-400 border-phosphor-500/20'
      : accent === 'red'
        ? 'text-red-400 border-red-500/30'
        : 'text-primary border-primary/20';
  return (
    <div className={`bg-surface-container-low border-y border-r border-y-seam border-r-seam px-4 py-3 ${color}`}>
      <p className="flex items-center gap-1.5 font-display text-[10px] uppercase font-bold tracking-[0.1em] text-ash-500 mb-1.5">
        <MIcon name={icon} className="text-[14px] opacity-70" />
        {label}
      </p>
      <p className="text-2xl font-display font-bold tracking-tight tabular-nums leading-none">{value}</p>
    </div>
  );
}

function QuickBtn({ label, icon, onClick }: { label: string; icon: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-display font-bold uppercase tracking-wider text-primary/80 hover:bg-primary/10 transition-colors bg-accent-10"
    >
      <MIcon name={icon} className="text-sm" />
      {label}
    </button>
  );
}

function DeliverBtn({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary/5 text-[10px] font-display font-bold uppercase tracking-wider text-primary hover:bg-primary/15 transition-colors disabled:opacity-20"
    >
      <MIcon name={icon} className="text-sm" />
      {label}
    </button>
  );
}
