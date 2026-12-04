import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { orderBy, limit, writeBatch, Timestamp } from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import { db } from '../../lib/firebase';
import { useModal } from './ConfirmModal';
import { getScopedDocs, isOwnerScope, subscribeScoped } from '../../lib/tenantScope';
import { userService } from '../../services/UserService';
import { masterAccountLabelByUid, characterLabelByKey } from '../lib/entityLabels';
import type { MasterAccount } from '../../types/player';
import { getIntlLocale } from '../../i18n/dateLocale';
import { ADMIN_FADE, listItem, staggerDelay } from '../lib/motion';
import MIcon from './MIcon';
import { saveTextFile } from '../../lib/fileSave';

interface LogEntry {
  id: string;
  uid: string;
  characterId?: string;
  username: string;
  type: 'navigation' | 'action' | 'system' | 'error' | 'admin' | 'auth' | 'trace';
  category: string;
  message: string;
  metadata?: Record<string, unknown>;
  timestamp: any;
  source: 'player' | 'admin';
}

const TYPE_COLORS: Record<string, string> = {
  navigation: 'text-phosphor-400 bg-phosphor-500/5 border-phosphor-500/10',
  action:     'text-tube-400 bg-tube-500/5 border-tube-500/10',
  system:     'text-orange-400 bg-orange-500/5 border-orange-500/10',
  error:      'text-red-400 bg-red-500/5 border-red-500/10',
  admin:      'text-primary bg-primary/5 border-primary/10',
  auth:       'text-yellow-400 bg-yellow-500/5 border-yellow-500/10',
  trace:      'text-ash-500 bg-white/5 border-border-subtle',
};

const TYPE_ICONS: Record<string, string> = {
  navigation: 'swap_horiz',
  action:     'touch_app',
  system:     'settings',
  error:      'report',
  admin:      'shield_person',
  auth:       'key',
  trace:      'terminal',
};

const SEVERITY: Record<string, { label: string; color: string }> = {
  error:  { label: 'CRITICAL', color: 'text-red-500' },
  system: { label: 'INFO',     color: 'text-ash-500' },
  admin:  { label: 'PRIVILEGED', color: 'text-primary' },
  action: { label: 'EVENT',    color: 'text-tube-500' },
  navigation: { label: 'NAV',  color: 'text-phosphor-500' },
  auth:   { label: 'ACCESS',   color: 'text-yellow-500' },
  trace:  { label: 'TRACE',    color: 'text-ash-500' },
};

const LogRow = React.memo(({
  entry,
  isExpanded,
  onToggle,
  users,
  characterMap,
  index = 0,
  compact = false,
}: {
  entry: LogEntry;
  isExpanded: boolean;
  onToggle: (id: string) => void;
  users: MasterAccount[];
  characterMap: Map<string, string>;
  index?: number;
  /** Ao Vivo: some tipo e categoria para a mensagem caber na coluna estreita */
  compact?: boolean;
}) => {
  const { t } = useTranslation('admin');
  const severity = SEVERITY[entry.type] || SEVERITY.action;
  const typeColor = TYPE_COLORS[entry.type] || TYPE_COLORS.action;
  const typeIcon = TYPE_ICONS[entry.type] || TYPE_ICONS.action;
  
  const formatTimestamp = (ts: any) => {
    if (!ts?.toDate) return '—';
    const d = ts.toDate();
    const loc = getIntlLocale();
    return d.toLocaleDateString(loc, { day: '2-digit', month: '2-digit' }) +
      ' ' + d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <motion.div
      layout
      variants={listItem}
      initial="hidden"
      animate="visible"
      exit="exit"
      transition={{ ...ADMIN_FADE, delay: staggerDelay(index, 0.02, 0.15) }}
      className={`border-b border-border-subtle ${compact ? 'max-md:last:border-b-0 max-md:[&:nth-child(n+7)]:hidden' : ''}`}
    >
      <button
        onClick={() => onToggle(entry.id)}
        aria-expanded={isExpanded}
        className={`w-full flex items-center text-left hover:bg-white/5 transition-colors ${compact ? 'gap-x-3 gap-y-1 px-4 py-3 max-md:flex-wrap md:py-2.5' : 'flex-wrap gap-x-3 gap-y-1 px-4 py-3 lg:flex-nowrap lg:gap-4 lg:px-6'} ${
          entry.type === 'error' ? 'bg-red-500/5' : ''
        }`}
      >
        <MIcon name="chevron_right" className={`text-base text-ash-500 transition-transform ${compact ? 'max-md:order-3' : ''} ${isExpanded ? 'rotate-90 text-primary' : ''}`} />
        
        <span className={`text-[10px] font-display font-bold tracking-wider lg:w-16 ${severity.color}`}>
          {severity.label}
        </span>

        <span className={`text-[10px] font-mono text-ash-500 shrink-0 lg:w-32 tabular-nums ${compact ? 'max-md:order-2' : ''}`}>
          {formatTimestamp(entry.timestamp)}
        </span>

        {!compact && (
          <span className={`text-[10px] font-display font-bold px-2 py-0.5 rounded-sm shrink-0 flex items-center gap-1.5 ${typeColor}`}>
            <MIcon name={typeIcon} className="text-[10px]" />
            {entry.type.toUpperCase()}
          </span>
        )}

        <span className={`text-[11px] font-display font-bold text-bone truncate tracking-wide ${compact ? 'max-md:order-1 max-md:min-w-0 max-md:flex-1 md:shrink-0 md:max-w-30' : 'shrink-0 max-w-30'}`}>
          {entry.username?.trim() || masterAccountLabelByUid(entry.uid, users, t('common.system'))}
        </span>

        <span className={`text-[11px] font-sans ${compact ? 'max-md:order-4 max-md:basis-full max-md:line-clamp-2 max-md:break-words md:min-w-0 md:flex-1 md:truncate' : 'truncate order-last basis-full pl-7 max-lg:whitespace-normal lg:order-none lg:basis-0 lg:flex-1 lg:pl-0'} ${
          entry.type === 'admin' ? 'text-primary/80 font-bold' : 
          entry.type === 'trace' ? 'text-ash-500' : 
          entry.type === 'error' ? 'text-red-400' :
          'text-ash-400'
        }`}>
          {entry.message}
        </span>

        {!compact && (
          <span className="text-[10px] font-display font-bold text-ash-500 tracking-wider shrink-0 uppercase px-2 py-0.5 rounded-sm">
            {entry.category}
          </span>
        )}
      </button>

      {isExpanded && (
        <div className={`${compact ? 'px-4 py-4 md:px-10' : 'px-4 py-5 lg:px-16 lg:py-6'} bg-black/40 border-t border-border-subtle animate-fade-in`}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-[11px] font-mono mb-6">
            <div className="space-y-1">
              <p className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-wider">{t('logs.sessionId')}</p>
              <p className="text-ash-400 break-all">
                {masterAccountLabelByUid(entry.uid, users, entry.uid || t('common.system'))}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-wider">{t('logs.agentVector')}</p>
              <p className="text-primary/60">
                {entry.characterId
                  ? characterLabelByKey(entry.uid, entry.characterId, characterMap, t('logs.unidentified'))
                  : t('logs.unidentified')}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-wider">{t('logs.source')}</p>
              <p className="text-ash-400 uppercase">{entry.source} // {entry.category}</p>
            </div>
          </div>
          {entry.metadata && Object.keys(entry.metadata).length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-wider">{t('logs.telemetry')}</p>
              <pre className="text-[10px] font-mono text-primary/40 bg-surface-container-lowest p-4 rounded-sm overflow-y-auto whitespace-pre-wrap break-words max-h-60 shadow-inner">
                {JSON.stringify(entry.metadata, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
});

interface SystemLogPanelProps {
  /** Modo compacto para Ao Vivo — menos entradas, sem ações destrutivas. */
  compact?: boolean;
  /** Quando definido, restringe o log compacto a estes UIDs (sessão ativa). */
  filterUids?: string[];
}

export default function SystemLogPanel({ compact = false, filterUids }: SystemLogPanelProps) {
  const { t } = useTranslation('admin');
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [users, setUsers] = useState<MasterAccount[]>([]);
  const [characterMap, setCharacterMap] = useState<Map<string, string>>(new Map());
  const [maxEntries, setMaxEntries] = useState(compact ? 50 : 200);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isClearing, setIsClearing] = useState(false);
  const [filterSource, setFilterSource] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterUser, setFilterUser] = useState('');
  const [searchText, setSearchText] = useState('');
  const { showConfirm, showAlert, modal } = useModal();

  useEffect(() => {
    const unsubUsers = userService.subscribeToUsers(setUsers);
    const unsubCharacters = userService.subscribeToAllCharacters((list) => {
      const map = new Map<string, string>();
      list.forEach(({ uid, char }) => {
        map.set(`${uid}_${char.id}`, char.codinome?.trim() || t('entity.agentNoCodename'));
      });
      setCharacterMap(map);
    });

    return () => {
      unsubUsers();
      unsubCharacters();
    };
  }, []);

  useEffect(() => {
    // Log da pasta (co-mestre: só o das campanhas dele, ordenado aqui).
    return subscribeScoped('activityLog', 'single', [orderBy('timestamp', 'desc'), limit(maxEntries)], (docs) => {
      const list = docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LogEntry, 'id'>) }))
        .sort((a, b) => ((b.timestamp as any)?.toMillis?.() ?? 0) - ((a.timestamp as any)?.toMillis?.() ?? 0))
        .slice(0, maxEntries);
      setEntries(list);
    }, (err) => console.warn('[SystemLogPanel] activityLog listener error:', err));
  }, [maxEntries]);

  const filtered = useMemo(() => {
    const uidSet = filterUids?.length ? new Set(filterUids) : null;
    return entries.filter((e) => {
      if (uidSet && e.uid && !uidSet.has(e.uid)) return false;
      if (filterSource !== 'all' && e.source !== filterSource) return false;
      if (filterType !== 'all' && e.type !== filterType) return false;
      if (filterCategory && e.category !== filterCategory) return false;
      if (filterUser && e.username !== filterUser) return false;
      if (searchText && !(e.message || '').toLowerCase().includes(searchText.toLowerCase())) return false;
      return true;
    });
  }, [entries, filterSource, filterType, filterCategory, filterUser, searchText, filterUids]);

  const errorCount = entries.filter(e => e.type === 'error').length;

  const handleToggle = React.useCallback((id: string) => {
    setExpandedId(prev => (prev === id ? null : id));
  }, []);

  const handleClearLogs = async () => {
    const ok = await showConfirm(t('logs.clearTitle'), t('logs.clearBody'), t('logs.clearAction'));
    if (!ok) return;

    setIsClearing(true);
    try {
      const docs = await getScopedDocs('activityLog', 'single');
      let batch = writeBatch(db);
      let count = 0;
      docs.forEach((docSnap) => {
        batch.delete(docSnap.ref);
        count++;
        if (count % 400 === 0) {
          batch.commit();
          batch = writeBatch(db);
        }
      });
      await batch.commit();
      await showAlert(t('logs.syncOk'), t('logs.purged', { n: count }));
    } catch (err) {
      console.error('Failed to clear logs:', err);
      await showAlert(t('logs.connectionError'), t('logs.purgeFail'));
    } finally {
      setIsClearing(false);
    }
  };



  const handleExportJSON = () => {
    const data = filtered.map(e => ({
      timestamp: e.timestamp?.toDate?.()?.toISOString?.() || null,
      type: e.type,
      source: e.source,
      category: e.category,
      uid: e.uid,
      username: e.username,
      message: e.message,
      metadata: e.metadata || null,
    }));
    void saveTextFile(JSON.stringify(data, null, 2), `sys_log_${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
  };

  return (
    <div
      className={`bg-surface-container-low flex flex-col font-sans overflow-hidden ${compact ? 'rounded-card md:h-[28rem]' : 'shadow-panel'}`}
      style={compact ? undefined : { minHeight: '500px', maxHeight: '75dvh' }}
    >
      {modal}
      
      <div className={`flex flex-wrap items-center justify-between gap-3 ${compact ? 'px-4 py-3' : 'px-4 py-4 lg:px-8 lg:py-5'} bg-black/40 border-b border-primary/10 shrink-0`}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex items-center gap-3">
            <span className="lmb-led text-accent animate-led" aria-hidden />
            {/* No Ao Vivo o título já está no rótulo da seção */}
            {!compact && (
              <h2 className="font-display font-bold uppercase tracking-[0.12em] text-xs text-primary">
                {t('logs.heading')}
              </h2>
            )}
          </div>
          <span className="text-[10px] font-display font-bold text-ash-500 tracking-[0.1em] uppercase">
            {t('logs.filteredCount', { shown: filtered.length, total: entries.length })}
          </span>
          {errorCount > 0 && (
            <div className="text-[10px] font-display font-bold text-red-500 bg-red-500/5 px-3 py-1 rounded-sm flex items-center gap-2 animate-led">
              <MIcon name="report" className="text-[14px]" />
              {t('logs.anomalies', { n: errorCount })}
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          {!compact && (
            <>
              <button
                onClick={handleExportJSON}
                className="px-4 lg:px-6 py-2 text-[10px] font-display font-bold uppercase tracking-wider bg-white/5 text-ash-500 hover:bg-white/10 hover:text-bone transition flex items-center gap-2 rounded-sm shadow-lg"
              >
                <MIcon name="download" className="text-base" />
                {t('logs.exportJson')}
              </button>

              {isOwnerScope() && <button
                onClick={handleClearLogs}
                disabled={isClearing}
                className={`px-4 lg:px-6 py-2 text-[10px] font-display font-bold uppercase tracking-wider transition flex items-center gap-2 rounded-sm shadow-lg ${
                  isClearing
                    ? 'bg-white/5 text-ash-700'
                    : 'bg-red-500/5 text-red-500/60 hover:bg-red-500/10 hover:text-red-500'
                }`}
              >
                <MIcon name="delete_sweep" className="text-base" />
                {isClearing ? t('logs.processing') : t('logs.purge')}
              </button>}
            </>
          )}
        </div>
      </div>

      <div className={`flex items-center bg-black/20 border-b border-border-subtle shrink-0 flex-wrap ${compact ? 'max-md:hidden gap-2 px-4 py-2.5' : 'gap-3 px-4 py-4 lg:gap-4 lg:px-8'}`}>
        <div className={`flex items-center gap-3 ${compact ? '' : 'mr-4'}`}>
          <MIcon name="filter_list" className="text-ash-500 text-base" />
          <span className={`text-[10px] font-display font-bold text-ash-500 tracking-wider uppercase ${compact ? 'sr-only' : ''}`}>{t('logs.filters')}</span>
        </div>
        
        <select
          value={filterSource}
          onChange={(e) => setFilterSource(e.target.value)}
          className="bg-surface-container-lowest text-[10px] font-display font-bold uppercase tracking-wider text-primary px-4 py-2 outline-none rounded-sm transition cursor-pointer shadow-inner"
        >
          <option value="all">{t('logs.origin.all')}</option>
          <option value="player">{t('logs.origin.player')}</option>
          <option value="admin">{t('logs.origin.admin')}</option>
        </select>
        
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="bg-surface-container-lowest text-[10px] font-display font-bold uppercase tracking-wider text-primary px-4 py-2 outline-none rounded-sm transition cursor-pointer shadow-inner"
        >
          <option value="all">{t('logs.type.all')}</option>
          <option value="navigation">{t('logs.type.navigation')}</option>
          <option value="action">{t('logs.type.action')}</option>
          <option value="system">{t('logs.type.system')}</option>
          <option value="auth">{t('logs.type.auth')}</option>
          <option value="error">{t('logs.type.error')}</option>
          <option value="admin">{t('logs.type.admin')}</option>
          <option value="trace">{t('logs.type.trace')}</option>
        </select>

        {!compact && <div className="flex-1" />}
        
        <div className={`relative group ${compact ? 'flex-1 min-w-40' : 'w-full sm:w-72'}`}>
          <MIcon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-ash-500 text-base group-focus-within:text-primary transition-colors pointer-events-none" />
          <input
            type="text"
            placeholder={t('logs.search')}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="bg-surface-container-lowest text-[10px] font-display font-bold uppercase tracking-wider text-bone placeholder:text-ash-500 pl-10 pr-4 py-2.5 w-full outline-none rounded-sm transition shadow-inner focus:bg-accent-10"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 bg-black/10 custom-scrollbar">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-ash-700 gap-6 px-4 py-10 md:py-20">
            <MIcon name="radar" className="text-5xl md:text-7xl animate-led" />
            <p className="text-center font-display font-bold text-[12px] md:text-[14px] uppercase tracking-[0.2em] md:tracking-[0.6em]">{t('logs.waiting')}</p>
          </div>
        ) : (
          <AnimatePresence mode="popLayout" initial={false}>
            {filtered.map((entry, index) => (
              <LogRow
                key={entry.id}
                entry={entry}
                isExpanded={expandedId === entry.id}
                onToggle={handleToggle}
                users={users}
                characterMap={characterMap}
                index={index}
                compact={compact}
              />
            ))}
          </AnimatePresence>
        )}
      </div>

      {!compact && (
      <div className="flex items-center justify-between gap-4 px-4 lg:px-8 py-4 bg-black/40 border-t border-border-subtle shrink-0">
        <div className="hidden sm:flex items-center gap-3">
           <div className="h-1 w-12 bg-white/5 rounded-full overflow-hidden">
              <div className="h-full bg-primary/20 animate-loading-bar w-1/2" />
           </div>
           <span className="text-[10px] font-display font-bold text-ash-500 tracking-wider uppercase">
             {t('logs.footer')}
           </span>
        </div>
        
        <div className="flex items-center gap-4">
          <span className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-wider">{t('logs.density')}</span>
          <div className="flex bg-black/40 p-1 rounded-sm">
            {[200, 500, 1000].map((n) => (
              <button
                key={n}
                onClick={() => setMaxEntries(n)}
                className={`px-4 py-1 text-[10px] font-display font-bold tracking-tighter transition rounded-sm ${
                  maxEntries === n
                    ? 'text-primary bg-primary/10 shadow-lg'
                    : 'text-ash-500 hover:text-bone hover:bg-white/5'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
