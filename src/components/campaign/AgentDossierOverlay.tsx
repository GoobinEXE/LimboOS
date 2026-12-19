import React, { useState, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlayerPlayback } from '../../player/context/PlayerProviders';
import NotificationPrefsSection from './NotificationPrefsSection';
import { motion, AnimatePresence } from 'motion/react';
import { SPRING_INDICATOR, SPRING_SNAP } from '../../lib/motion';
import { X, Trophy, Music, Shield, Radio, Camera, Pencil, Check } from 'lucide-react';
import { updateCodinome, uploadProfilePhoto } from '../../store/firestore';
import { AchievementCatalog } from '../achievements/AchievementCatalog';
import { useAchievementCatalog } from '../../hooks/useAchievementCatalog';
import type { PlayerData } from '../../types/player';
import { getCampaignById } from '../../data/campaigns';
import type { AccessLevel } from '../../types/intel';
import { IntelManager, IntelBase, VisualIntel, TextIntel } from '../../services/IntelEngine';
import RetroSpinner from '../player/RetroSpinner';
import PdfDocument from '../media/PdfDocument';
import { extractSpotifyEmbedUrl, isValidSpotifyPlaylistInput } from '../../lib/spotify';
import IntelTypeIcon from '../player/IntelTypeIcon';
import { SectionLabel, Stat } from './AgentReadouts';

const STATUS_STYLE = {
  vivo: { labelKey: 'status.ativo', color: 'text-phosphor-400', dot: 'bg-phosphor-400', border: 'border-phosphor-500/30' },
  morto: { labelKey: 'status.eliminado', color: 'text-red-400', dot: 'bg-red-400', border: 'border-red-500/30' },
  desaparecido: { labelKey: 'status.desaparecido', color: 'text-yellow-400', dot: 'bg-yellow-400', border: 'border-yellow-500/30' },
} as const;

const DANGER_KEYS = ['none', 'baixo', 'moderado', 'elevado', 'alto', 'critico'] as const;

const ACCESS_LEVEL_KEYS: Record<AccessLevel, string> = {
  1: 'access.restrito',
  2: 'access.confidencial',
  3: 'access.sigiloso',
  4: 'access.topSecret',
};

const TABS = [
  { id: 'agente', labelKey: 'dossier.tab.agent', Icon: Shield },
  { id: 'intel', labelKey: 'dossier.tab.files', Icon: Radio },
  { id: 'conquistas', labelKey: 'dossier.tab.medals', Icon: Trophy },
] as const;

type DossierTab = typeof TABS[number]['id'];

const FALLBACK_PHOTO = 'https://images.unsplash.com/photo-1514516311115-91220997d662?q=80&w=800&auto=format&fit=crop';
const FALLBACK_EVIDENCE = 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=800&auto=format&fit=crop';

const CornerMarks = () => (
  <>
    <span aria-hidden className="absolute top-1 left-1 w-2.5 h-2.5 border-t border-l border-border-accent" />
    <span aria-hidden className="absolute top-1 right-1 w-2.5 h-2.5 border-t border-r border-border-accent" />
    <span aria-hidden className="absolute bottom-1 left-1 w-2.5 h-2.5 border-b border-l border-border-accent" />
    <span aria-hidden className="absolute bottom-1 right-1 w-2.5 h-2.5 border-b border-r border-border-accent" />
  </>
);

/** Linha de ficha datilografada: rótulo ..... valor */
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-baseline gap-2 min-w-0">
    <span className="text-protocol text-[10px] text-ash-500 shrink-0">{label}</span>
    <span aria-hidden className="flex-1 border-b border-dotted border-border-strong -translate-y-0.75" />
    <span className="text-mono-ui text-[11px] text-right min-w-0 truncate">{children}</span>
  </div>
);

interface AgentDossierOverlayProps {
  onClose: () => void;
  playerData: PlayerData;
  intelManager: IntelManager | null;
  onUpdateSpotify?: (url: string) => Promise<void> | void;
}

export const AgentDossierOverlay = ({ onClose, playerData, intelManager, onUpdateSpotify }: AgentDossierOverlayProps) => {
  const { t } = useTranslation(['player', 'common']);
  const { addToast } = usePlayerPlayback();
  const { achievements } = useAchievementCatalog();
  const [activeTab, setActiveTab] = useState<DossierTab>('agente');
  const [selectedIntel, setSelectedIntel] = useState<IntelBase | null>(null);
  const [activeLevel, setActiveLevel] = useState<AccessLevel>(1);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editName, setEditName] = useState(playerData.character.codinome);
  const [savingName, setSavingName] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [currentPhotoUrl, setCurrentPhotoUrl] = useState(playerData.character.profilePhotoUrl || '');
  const [currentUsername, setCurrentUsername] = useState(playerData.character.codinome);
  const [isEditingSpotify, setIsEditingSpotify] = useState(false);
  const [spotifyInput, setSpotifyInput] = useState(playerData.character.spotifyPlaylistUrl || '');
  const [spotifyError, setSpotifyError] = useState('');
  const [savingSpotify, setSavingSpotify] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const stats = useMemo(() => {
    const statusKey = playerData.character.agentStatus || 'vivo';
    const statusStyle = STATUS_STYLE[statusKey] || STATUS_STYLE.vivo;
    const dangerLevel = playerData.character.dangerLevel || 0;
    return {
      statusCfg: { ...statusStyle, label: t(statusStyle.labelKey, { ns: 'common' }) },
      dangerLevel,
      dangerLabel: t(`danger.${DANGER_KEYS[dangerLevel] || 'none'}`, { ns: 'common' }),
      lastCampaign: getCampaignById(playerData.character.campaignId),
      earnedIds: new Set(playerData.achievementIds || []),
      embedUrl: extractSpotifyEmbedUrl(playerData.character.spotifyPlaylistUrl || ''),
      initials: currentUsername.split(/[\s\-_]+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('')
    };
  }, [playerData, currentUsername, t]);

  const accessLabel = (lvl: AccessLevel) => t(ACCESS_LEVEL_KEYS[lvl], { ns: 'common' });

  const levelItems = intelManager?.getByLevel(activeLevel) ?? [];
  const isOpenable = (item: IntelBase) => item instanceof VisualIntel || item instanceof TextIntel;
  const selectedPdf = selectedIntel instanceof TextIntel ? selectedIntel.pdfUrl : null;
  const selectedText = selectedIntel instanceof TextIntel ? selectedIntel.content : selectedIntel?.description;

  const handleSaveName = () => {
    const trimmed = editName.trim();
    if (!trimmed || trimmed === currentUsername) return setIsEditingName(false);
    return saveName(trimmed);
  };

  const saveName = async (trimmed: string) => {
    setSavingName(true);
    try { await updateCodinome(playerData.uid, playerData.activeCharacterId, trimmed); setCurrentUsername(trimmed); } catch (err) {
      console.error(err);
      addToast({
        type: 'error',
        title: t('profile.saveNameFail'),
        icon: '[!]',
        action: { label: t('toast.action.retry', { ns: 'common' }), onClick: () => { void saveName(trimmed); } },
      });
    }
    finally { setSavingName(false); setIsEditingName(false); }
  };

  const startEditingSpotify = () => {
    setSpotifyInput(playerData.character.spotifyPlaylistUrl || '');
    setSpotifyError('');
    setIsEditingSpotify(true);
  };

  const cancelEditingSpotify = () => {
    setSpotifyInput(playerData.character.spotifyPlaylistUrl || '');
    setSpotifyError('');
    setIsEditingSpotify(false);
  };

  const handleSaveSpotify = async () => {
    if (!onUpdateSpotify) return;
    const trimmed = spotifyInput.trim();
    if (!isValidSpotifyPlaylistInput(trimmed)) {
      setSpotifyError(t('profile.deck.error'));
      return;
    }
    setSavingSpotify(true);
    setSpotifyError('');
    try {
      await onUpdateSpotify(trimmed);
      setIsEditingSpotify(false);
    } catch (err) {
      console.error(err);
      setSpotifyError(t('profile.deck.error'));
    } finally {
      setSavingSpotify(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || uploading) return;
    if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type)) {
      console.error('Tipo de imagem inválido');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      console.error('Imagem maior que 5MB');
      return;
    }
    return uploadPhotoFile(file);
  };

  const uploadPhotoFile = async (file: File) => {
    setUploading(true);
    try { const photo = await uploadProfilePhoto(playerData.uid, playerData.activeCharacterId, file); setCurrentPhotoUrl(photo.url); } catch (err) {
      console.error(err);
      addToast({
        type: 'error',
        title: t('profile.photoFail'),
        icon: '[!]',
        action: { label: t('toast.action.retry', { ns: 'common' }), onClick: () => { void uploadPhotoFile(file); } },
      });
    }
    finally { setUploading(false); }
  };

  return (
    <div className="w-full h-full bg-surface flex flex-col overflow-hidden touch-none relative">
      <div className="noise-overlay" />
      <div className="scanlines" />
      <div aria-hidden className="absolute inset-x-0 top-0 h-56 pointer-events-none bg-linear-to-b from-accent-05 to-transparent z-0" />
      <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handlePhotoUpload} />

      {/* Cabeçalho — identidade */}
      <header className="px-5 sm:px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-5 border-b border-border flex justify-between items-center gap-4 bg-surface-raised/95 relative z-20 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label={t('dossier.changePhoto')}
            className="relative w-16 h-16 rounded-card overflow-hidden bg-surface-sunken flex items-center justify-center text-primary text-display text-xl shrink-0 group"
          >
            {currentPhotoUrl ? (
              <img
                src={currentPhotoUrl}
                alt={t('profileAlt', { ns: 'common' })}
                className="w-full h-full object-cover"
                onError={(e) => { e.currentTarget.src = FALLBACK_PHOTO; }}
              />
            ) : <span>{stats.initials || '?'}</span>}
            <div aria-hidden className="absolute inset-0 pointer-events-none opacity-25 bg-[repeating-linear-gradient(0deg,transparent,transparent_2px,#00000066_2px,#00000066_3px)]" />
            <CornerMarks />
            <div className="absolute inset-0 bg-accent/70 opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 pointer-coarse:top-auto pointer-coarse:left-auto pointer-coarse:p-1 flex items-center justify-center transition-opacity text-black"><Camera size={18} /></div>
            {uploading && <div className="absolute inset-0 bg-black/70 flex items-center justify-center"><RetroSpinner size="sm" /></div>}
          </button>
          <div className="flex-1 min-w-0">
            <span className="text-protocol text-[10px] text-primary/60">{t('dossier.title')}</span>
            {isEditingName ? (
              <div className="flex items-center gap-2 mt-0.5">
                <input
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  className="text-display text-xl uppercase text-white bg-transparent border-b border-border-accent outline-none w-full min-w-0"
                  autoFocus
                  onKeyDown={e => e.key === 'Enter' && handleSaveName()}
                />
                <button type="button" onClick={handleSaveName} disabled={savingName} className="p-1.5 text-phosphor-400 hover:bg-phosphor-500/10 rounded-control transition-colors">{savingName ? <RetroSpinner size="sm" /> : <Check size={16} />}</button>
                <button type="button" onClick={() => { setIsEditingName(false); setEditName(currentUsername); }} className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-control transition-colors"><X size={16} /></button>
              </div>
            ) : (
              <div className="flex items-center gap-2 mt-0.5 min-w-0">
                <h4 className="text-display text-xl uppercase text-white truncate">{currentUsername}</h4>
                <button type="button" onClick={() => setIsEditingName(true)} aria-label={t('dossier.editCodename')} className="p-1 text-primary/30 hover:text-primary transition-colors shrink-0"><Pencil size={13} /></button>
              </div>
            )}
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-inset bg-surface-raised text-protocol text-[10px] ${stats.statusCfg.border} ${stats.statusCfg.color}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${stats.statusCfg.dot} animate-led`} />
                {stats.statusCfg.label}
              </span>
              {playerData.character.agentId && <span className="text-mono-ui text-[10px] text-ash-500">RM-{playerData.character.agentId}</span>}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('dossier.closeAria')}
          className="w-11 h-11 rounded-control bg-surface-panel text-primary flex items-center justify-center hover:bg-accent-10 active:translate-y-px transition duration-200 group shrink-0"
        >
          <X size={20} className="group-hover:rotate-90 transition-transform duration-300" />
        </button>
      </header>

      {/* Leituras */}
      <div className="flex border-b border-border-subtle bg-surface-sunken/60 shrink-0 relative z-20">
        {[
          { val: intelManager?.getAll().length || 0, lab: t('dossier.stat.totalIntel') },
          { val: stats.earnedIds.size, lab: t('dossier.stat.medals') },
          { val: intelManager?.getByType('VISUAL').length || 0, lab: t('dossier.stat.evidence') }
        ].map((s, i) => (
          <Stat key={i} value={String(s.val).padStart(2, '0')} label={s.lab} />
        ))}
      </div>

      {/* Abas */}
      <nav role="tablist" className="flex bg-surface-raised/50 shrink-0 relative z-20 border-b border-border">
        {TABS.map(tab => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex-1 flex items-center justify-center gap-2 py-3.5 text-protocol text-[10px] transition-colors duration-200 ${
                isActive ? 'text-primary' : 'text-ash-500 hover:text-ash-300'
              }`}
            >
              <tab.Icon size={13} /> <span>{t(tab.labelKey)}</span>
              {isActive && (
                <motion.span
                  layoutId="dossier-tab-indicator"
                  className="absolute inset-x-6 -bottom-px h-0.5 bg-primary"
                  transition={SPRING_INDICATOR}
                />
              )}
            </button>
          );
        })}
      </nav>

      <main className="flex-1 overflow-y-auto relative z-10 custom-scrollbar">
        <AnimatePresence mode="wait">
          {activeTab === 'agente' && (
            <motion.div key="agente" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="p-5 sm:p-6 space-y-5">
              {/* Ficha classificada */}
              <div className="relative rounded-card bg-surface-panel shadow-panel p-5 space-y-4 overflow-hidden">
                <div aria-hidden className="absolute inset-x-0 top-0 h-0.75 bg-linear-to-r from-accent via-accent-60 to-transparent" />
                <span aria-hidden className="absolute top-4 right-4 -rotate-6 text-red-400/70 text-protocol text-[10px] px-1.5 py-0.5 rounded-inset bg-red-500/10">
                  {t('classifiedAlt', { ns: 'common' })}
                </span>
                <SectionLabel title={t('dossier.section.fieldSheet')} />
                <div className="space-y-2.5 pt-1">
                  <Row label={t('dossier.row.agentId')}><span className="text-primary font-semibold">RM-{playerData.character.agentId || '...'}</span></Row>
                  <Row label={t('dossier.row.codename')}><span className="text-white">{currentUsername}</span></Row>
                  <Row label={t('dossier.row.status')}><span className={stats.statusCfg.color}>{stats.statusCfg.label}</span></Row>
                  <Row label={t('dossier.row.lastMission')}><span className="text-white/80">{stats.lastCampaign?.name || t('dossier.noMission')}</span></Row>
                  {stats.lastCampaign && <Row label={t('dossier.row.sector')}><span className="text-white/80">{stats.lastCampaign.location}</span></Row>}
                </div>
                <div className="pt-4 border-t border-border-subtle">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-protocol text-[10px] text-ash-500">{t('danger.label', { ns: 'common' })}</span>
                    <span className={`text-protocol text-[10px] ${stats.dangerLevel >= 4 ? 'text-red-400' : stats.dangerLevel >= 2 ? 'text-primary' : 'text-ash-500'}`}>{stats.dangerLabel}</span>
                  </div>
                  <div className="flex gap-1.5">
                    {Array.from({ length: 5 }, (_, i) => (
                      <div
                        key={i}
                        className={`h-2 flex-1 rounded-inset transition duration-700 ${
                          i < stats.dangerLevel
                            ? stats.dangerLevel >= 4 ? 'bg-red-500' : 'bg-primary'
                            : 'bg-surface-sunken'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Deck */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <SectionLabel title={t('dossier.deck')} tone="text-[#1DB954]" />
                  {onUpdateSpotify && !isEditingSpotify && (
                    <button
                      type="button"
                      onClick={startEditingSpotify}
                      className="flex items-center gap-1 text-protocol text-[10px] text-ash-500 hover:text-[#1DB954] transition-colors shrink-0"
                    >
                      <Pencil size={9} />
                      {stats.embedUrl ? t('profile.deck.edit') : t('profile.deck.connect')}
                    </button>
                  )}
                </div>
                {isEditingSpotify ? (
                  <div className="space-y-2">
                    <div className="rounded-card bg-surface-raised p-3">
                      <label className="text-protocol text-[10px] text-ash-500 block mb-2">
                        {t('profile.deck.label')}
                      </label>
                      <input
                        type="url"
                        value={spotifyInput}
                        onChange={(e) => { setSpotifyInput(e.target.value); setSpotifyError(''); }}
                        placeholder={t('profile.deck.placeholder')}
                        className="w-full bg-surface-sunken rounded-control px-3 py-2 text-base text-white placeholder:text-ash-500 focus:outline-none transition-colors font-mono"
                        autoFocus
                      />
                      {spotifyError && <p className="text-red-400 text-xs mt-1.5 font-sans leading-relaxed">{spotifyError}</p>}
                      <p className="text-xs text-ash-500 mt-2 leading-relaxed font-sans">
                        {t('profile.deck.hint')}
                      </p>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={cancelEditingSpotify}
                        disabled={savingSpotify}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-control bg-surface-raised text-ash-400 text-protocol text-[10px] hover:text-white transition-colors"
                      >
                        <X size={10} /> {t('cancel', { ns: 'common' })}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveSpotify}
                        disabled={savingSpotify}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-control bg-[#1DB954] text-black text-protocol text-[10px] font-bold hover:bg-[#1ed760] transition-colors disabled:opacity-50"
                      >
                        {savingSpotify ? <RetroSpinner size="sm" /> : <Check size={10} />}
                        {t('actions.saveShort', { ns: 'common' })}
                      </button>
                    </div>
                  </div>
                ) : stats.embedUrl ? (
                  <div className="rounded-card overflow-hidden bg-surface-sunken">
                    <iframe src={stats.embedUrl} width="100%" height="152" frameBorder="0" allow="autoplay; encrypted-media; fullscreen" loading="lazy" className="block" title="Spotify" />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onUpdateSpotify ? startEditingSpotify : undefined}
                    disabled={!onUpdateSpotify}
                    className="w-full rounded-card bg-surface-raised/40 p-6 text-center flex flex-col items-center gap-2 hover:bg-[#1DB954]/5 transition-colors disabled:pointer-events-none"
                  >
                    <Music size={20} className="text-[#1DB954]/50" />
                    <p className="text-protocol text-[10px] text-ash-500">{t('dossier.noPlaylist')}</p>
                    {onUpdateSpotify && (
                      <span className="text-protocol text-[10px] text-[#1DB954]/80 mt-1">{t('profile.deck.connectCta')}</span>
                    )}
                  </button>
                )}
              </div>
              <NotificationPrefsSection />
            </motion.div>
          )}

          {activeTab === 'intel' && (
            <motion.div key="intel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="p-5 sm:p-6 space-y-4">
              <div className="flex gap-1 p-1 rounded-card bg-surface-sunken shadow-hairline">
                {([1, 2, 3, 4] as AccessLevel[]).map(lvl => {
                  const isActive = activeLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setActiveLevel(lvl)}
                      className={`relative flex-1 py-2 rounded-control text-protocol text-[10px] transition-colors duration-200 ${
                        isActive ? 'text-black' : 'text-primary/60 hover:text-primary'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="dossier-level-indicator"
                          className="absolute inset-0 rounded-control bg-accent"
                          transition={SPRING_INDICATOR}
                        />
                      )}
                      <span className="relative z-10 flex flex-col items-center leading-none gap-1">
                        <span className="text-mono-ui text-[10px] opacity-70">N{lvl}</span>
                        <span className="hidden min-[400px]:inline">{accessLabel(lvl)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between px-1">
                <span className="text-protocol text-[10px] text-ash-500">{accessLabel(activeLevel)}</span>
                <span className="text-mono-ui text-[10px] text-ash-500">{t('dossier.recordsCount', { n: String(levelItems.length).padStart(2, '0') })}</span>
              </div>

              <div className="space-y-2">
                {levelItems.length === 0 ? (
                  <div className="rounded-card bg-surface-raised/40 p-10 text-center flex flex-col items-center gap-3 text-ash-500">
                    <Radio size={28} />
                    <span className="text-protocol text-[10px]">{t('dossier.noRecords')}</span>
                  </div>
                ) : (
                  levelItems.map((item, i) => {
                    const openable = isOpenable(item);
                    return (
                      <motion.button
                        type="button"
                        key={item.id}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.03 }}
                        onClick={() => openable && setSelectedIntel(item)}
                        disabled={!openable}
                        className={`w-full text-left rounded-card bg-surface-raised p-3.5 flex items-center gap-3.5 transition duration-200 group ${
                          openable ? 'cursor-pointer hover:bg-accent-05 active:translate-y-px' : 'cursor-default'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-control bg-surface-sunken flex items-center justify-center shrink-0 transition-colors">
                          <IntelTypeIcon type={item.type} size={18} className="text-ash-300 group-hover:text-primary transition-colors" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold text-white group-hover:text-primary transition-colors truncate uppercase tracking-wide">{item.title}</p>
                          <p className="text-mono-ui text-[10px] text-ash-500 mt-0.5 truncate">{item.metadata?.npc || t('dossier.fieldSystem')} · {item.getTypeLabel()}</p>
                        </div>
                      </motion.button>
                    );
                  })
                )}
              </div>
            </motion.div>
          )}

          {activeTab === 'conquistas' && (
            <motion.div key="conquistas" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between px-1">
                <span className="text-protocol text-[10px] text-ash-500">{t('dossier.opsRecords')}</span>
                <span className="text-mono-ui text-[10px] text-ash-500">{stats.earnedIds.size}/{achievements.length}</span>
              </div>
              <AchievementCatalog
                grantDocIds={playerData.achievementIds || []}
                campaignId={playerData.character.campaignId}
                unlockedCampaignIds={playerData.character.unlockedCampaigns}
                revealed={playerData.character.achievementsRevealed}
                variant="dossier"
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <footer className="px-5 sm:px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex justify-between items-center bg-surface-raised/80 border-t border-border-subtle shrink-0 relative z-20">
        <div className="flex items-center gap-2 text-protocol text-[10px] text-ash-400">
          <span className="w-1.5 h-1.5 bg-primary rounded-full animate-led" /> {t('dossier.secureConn')}
        </div>
        <div className="text-mono-ui text-[10px] text-ash-500">{t('dossier.gridNode')}</div>
      </footer>

      <AnimatePresence>
        {selectedIntel && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-110 bg-surface-overlay flex flex-col items-center justify-center p-5"
            onClick={() => setSelectedIntel(null)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 16 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              transition={SPRING_SNAP}
              className="relative max-w-sm w-full"
              onClick={e => e.stopPropagation()}
            >
              <div className="relative rounded-card bg-surface-panel shadow-panel overflow-hidden">
                <div aria-hidden className="absolute inset-x-0 top-0 h-0.75 bg-linear-to-r from-accent via-accent-60 to-transparent z-10" />
                <div className="flex items-center justify-between px-4 pt-4">
                  <span className="text-protocol text-[10px] text-primary/70">{t('dossier.unlockedFile')}</span>
                  <span className="text-mono-ui text-[10px] text-ash-500">{selectedIntel.getFormattedLevel()}</span>
                </div>
                {selectedIntel instanceof VisualIntel ? (
                  <div className="p-4">
                    <div className="relative rounded-inset bg-surface-sunken overflow-hidden">
                      <img
                        src={selectedIntel.mediaUrl}
                        alt={selectedIntel.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full max-h-[50vh] object-contain"
                        onError={(e) => { e.currentTarget.src = FALLBACK_EVIDENCE; }}
                      />
                      <CornerMarks />
                    </div>
                  </div>
                ) : (
                  <div className="p-4">
                    <div className="rounded-inset bg-surface-sunken p-4 text-mono-ui text-xs text-primary/80 max-h-[50vh] overflow-y-auto custom-scrollbar leading-relaxed">
                      {/* Com PDF, a descrição já está no rodapé do cartão */}
                      {selectedPdf && selectedText === selectedIntel.description ? null : (
                        <p className="whitespace-pre-wrap">{selectedText}</p>
                      )}
                      {selectedPdf && <PdfDocument url={selectedPdf} title={selectedIntel.title} />}
                    </div>
                  </div>
                )}
                <div className="px-4 pb-4 border-t border-border-subtle pt-3">
                  <p className="text-display text-base text-white uppercase">{selectedIntel.title}</p>
                  <p className="text-ash-400 text-xs mt-1.5 leading-relaxed font-sans">{selectedIntel.description}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIntel(null)}
                aria-label={t('closeAria', { ns: 'common' })}
                className="absolute -top-3 -right-3 w-9 h-9 rounded-full bg-surface-panel flex items-center justify-center text-primary hover:bg-accent-10 transition-colors shadow-panel"
              >
                <X size={14} />
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
