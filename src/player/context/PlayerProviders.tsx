import React, { createContext, useContext, useMemo, useCallback, useEffect } from 'react';
import { PlayerDeviceContext } from './PlayerDeviceContext';
import { usePlayerAuth, usePlayerAuthLoginHandler } from '../hooks/usePlayerAuth';
import { usePlayerIntel } from '../hooks/usePlayerIntel';
import { useProfileUpdates } from '../hooks/useProfileUpdates';
import { useActiveCampaign, useShowNokiaShell } from '../hooks/useActiveCampaign';
import { useActiveTable } from '../hooks/useActiveTable';
import { useTablePresence } from '../hooks/useTablePresence';
import { useSentTransfers } from '../hooks/useSentTransfers';
import { useReceivedTransfers } from '../hooks/useReceivedTransfers';
import { usePlayerServicesSync, usePlayerScreenAnalytics } from '../hooks/usePlayerSync';
import { useToasts } from '../hooks/useToasts';
import { useWalkmanPlayback } from '../hooks/useWalkmanPlayback';
import { useAppScreenHistory } from '../hooks/useAppScreenHistory';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { achievementCatalogService } from '../../services/AchievementCatalogService';
import { openAdminConsole } from '../../lib/adminAccess';
import { resolveFeatures, seatsOfAgent } from '../../lib/tableSettings';
import type { IntelBase } from '../../services/IntelEngine';
import type { PlayerSessionValue, PlayerPlaybackValue } from '../types';
import type { CampaignFeatures } from '../../types/workspace';
import type { AppScreen } from '../../types/player';

/** Telas de mini-app e o recurso da campanha que as libera. */
const SCREEN_FEATURE: Partial<Record<AppScreen, keyof CampaignFeatures>> = {
  bios: 'bios',
  limbo: 'limbo',
  windows95: 'win95',
  macos: 'mac',
  diskRepair: 'diskRepair',
};

const PlayerSessionContext = createContext<PlayerSessionValue | null>(null);
const PlayerPlaybackContext = createContext<PlayerPlaybackValue | null>(null);

function PlayerProvidersInner({ children }: { children: React.ReactNode }) {
  const { toasts: toastList, addToast, dismissToast } = useToasts();

  useEffect(() => {
    return achievementCatalogService.start();
  }, []);

  const playbackRef = React.useRef<{ resetPlayback: () => void } | null>(null);

  const leaveTablesRef = React.useRef<() => Promise<void>>(async () => undefined);
  const handleSessionLeave = useCallback(() => leaveTablesRef.current(), []);

  const auth = usePlayerAuth({
    addToast,
    onPlaybackReset: () => playbackRef.current?.resetPlayback(),
    onSessionLeave: handleSessionLeave,
  });

  const {
    masterAccount,
    setMasterAccount,
    playerData: rawPlayerData,
    setPlayerData,
    localStats,
    screen,
    setScreen,
    limboStatus,
    isAdminOperator,
    setIsAdminOperator,
    intelCollection,
    setIntelCollection,
    playerDataRef,
    handleCharacterSelect,
    handleCharacterSwitch,
    handleLogout,
  } = auth;

  const { agentGroups, groupsReady, tables, activeTable } = useActiveTable(rawPlayerData);
  const { activeCampaign, device, deviceReady, isNokiaTheme, deviceCapabilities } = useActiveCampaign(
    rawPlayerData,
    activeTable,
    groupsReady
  );
  const leaveTables = useTablePresence(
    rawPlayerData,
    useMemo(() => seatsOfAgent(agentGroups, rawPlayerData?.activeCharacterId), [agentGroups, rawPlayerData?.activeCharacterId])
  );
  leaveTablesRef.current = leaveTables;
  const sentTransfers = useSentTransfers(rawPlayerData, tables, addToast, device);

  // Mini-apps são ligados por missão, com as exceções da mesa: sem o recurso, o atalho
  // some e a tela fecha.
  const features = useMemo<CampaignFeatures>(
    () => resolveFeatures(activeCampaign, activeTable),
    [activeCampaign, activeTable]
  );
  const playerData = useMemo(
    () =>
      rawPlayerData && {
        ...rawPlayerData,
        hasTerminalAccess: !!rawPlayerData.hasTerminalAccess && features.terminal,
        hasMacAccess: !!rawPlayerData.hasMacAccess && features.mac,
      },
    [rawPlayerData, features]
  );
  useEffect(() => {
    const feature = SCREEN_FEATURE[screen];
    if (feature && activeCampaign && deviceReady && !features[feature]) setScreen('player');
  }, [screen, activeCampaign, deviceReady, features, setScreen]);

  const playback = useWalkmanPlayback({
    playerData,
    localStats,
    playerDataRef,
    setPlayerData,
    setScreen,
    addToast,
    deviceCapabilities,
    deviceReady,
    device,
  });

  playbackRef.current = { resetPlayback: playback.resetPlayback };

  useEffect(() => {
    const pending = playerData?.character?.pendingVideoPlay;
    // Antes do aparelho definido, o vídeo abriria pelo caminho do Runman.
    if (!deviceReady || !pending?.intelId || !pending?.requestId) return;
    playback.handleRemoteVideoPlay(pending.intelId, pending.requestId);
  }, [playerData?.character?.pendingVideoPlay?.requestId, playback.handleRemoteVideoPlay, deviceReady]);

  const {
    walkmanStatus,
    setWalkmanStatus,
    currentIntel,
    volume,
    setVolume,
    displayMode,
    isPlaying,
    activeEvidence,
    setActiveEvidence,
    isMuted,
    isBuffering,
    seekBy,
    nokiaBackVisible,
    setNokiaBackVisible,
    handleQrDetected,
    handleIntelSelect,
    handleEject,
    handleScanClick,
    handleCancelScan,
    handleSetIsPlaying,
    handleRewind,
    handleVideoEnded,
    handleModeChange,
    handleProfileOpen,
    handleTerminalOpen,
    handleMacOpen,
    handleToggleMute,
    registerNokiaBackHandler,
    handleNokiaBack: handleNokiaBackRaw,
  } = playback;

  const { intelManager, visualGalleryImages } = usePlayerIntel(
    playerData,
    intelCollection,
    setIntelCollection,
    setWalkmanStatus
  );

  const openReceivedIntel = useCallback(
    (intel: IntelBase) => {
      setScreen('player');
      handleIntelSelect(intel);
    },
    [setScreen, handleIntelSelect]
  );
  const handleTransferReceived = useReceivedTransfers(
    rawPlayerData?.activeCharacterId,
    intelManager,
    addToast,
    openReceivedIntel,
    device
  );

  const showNokiaShell = useShowNokiaShell(isNokiaTheme, screen);

  const { updateSpotify, updatePhone, selectCampaign } = useProfileUpdates(
    playerData,
    setPlayerData
  );

  const handleLogin = usePlayerAuthLoginHandler(setMasterAccount, setScreen, setIsAdminOperator);

  const dismissHistoryOverlay = useCallback(() => setActiveEvidence(null), [setActiveEvidence]);

  const { goBack, exitMiniApp, openOverlay, closeOverlay } = useAppScreenHistory({
    screen,
    setScreen,
    enabled: Boolean(masterAccount),
    playerDataRef,
    onCharacterSwitch: handleCharacterSwitch,
    onOverlayDismiss: dismissHistoryOverlay,
  });

  usePushNotifications({
    masterAccount,
    playerData: rawPlayerData,
    device,
    addToast,
    setScreen,
    handleCharacterSelect,
    handleCharacterSwitch,
  });
  const { syncError, syncRetrying, retrySync } = usePlayerServicesSync(
    auth,
    addToast,
    handleTransferReceived,
    device
  );
  usePlayerScreenAnalytics(screen);

  const sessionValue = useMemo<PlayerSessionValue>(
    () => ({
      masterAccount,
      setMasterAccount,
      playerData,
      setPlayerData,
      localStats,
      screen,
      setScreen,
      limboStatus,
      activeCampaign,
      agentGroups,
      groupsReady,
      tables,
      activeTable,
      sentTransfers,
      device,
      deviceReady,
      features,
      intelManager,
      visualGalleryImages,
      isNokiaTheme,
      showNokiaShell,
      deviceCapabilities,
      handleCharacterSelect,
      handleCharacterSwitch,
      handleLogout,
      handleLogin,
      updateSpotify,
      updatePhone,
      selectCampaign,
      goBack,
      exitMiniApp,
      openOverlay,
      closeOverlay,
      isAdminOperator,
      openAdminConsole,
      syncError,
      syncRetrying,
      retrySync,
    }),
    [
      masterAccount,
      setMasterAccount,
      playerData,
      setPlayerData,
      localStats,
      screen,
      setScreen,
      limboStatus,
      activeCampaign,
      agentGroups,
      groupsReady,
      tables,
      activeTable,
      sentTransfers,
      device,
      deviceReady,
      features,
      intelManager,
      visualGalleryImages,
      isNokiaTheme,
      showNokiaShell,
      deviceCapabilities,
      handleCharacterSelect,
      handleCharacterSwitch,
      handleLogout,
      handleLogin,
      updateSpotify,
      updatePhone,
      selectCampaign,
      goBack,
      exitMiniApp,
      openOverlay,
      closeOverlay,
      isAdminOperator,
      syncError,
      syncRetrying,
      retrySync,
    ]
  );

  const handleNokiaBack = useCallback(() => {
    handleNokiaBackRaw(screen);
  }, [handleNokiaBackRaw, screen]);

  const playbackValue = useMemo<PlayerPlaybackValue>(
    () => ({
      walkmanStatus,
      setWalkmanStatus,
      currentIntel,
      volume,
      setVolume,
      displayMode,
      isPlaying,
      activeEvidence,
      setActiveEvidence,
      isMuted,
      isBuffering,
      seekBy,
      nokiaBackVisible,
      setNokiaBackVisible,
      toasts: toastList,
      addToast,
      dismissToast,
      handleQrDetected,
      handleIntelSelect,
      handleEject,
      handleScanClick,
      handleCancelScan,
      handleSetIsPlaying,
      handleRewind,
      handleVideoEnded,
      handleModeChange,
      handleProfileOpen,
      handleTerminalOpen,
      handleMacOpen,
      handleToggleMute,
      registerNokiaBackHandler,
      handleNokiaBack,
      playerDataRef,
    }),
    [
      walkmanStatus,
      setWalkmanStatus,
      currentIntel,
      volume,
      setVolume,
      displayMode,
      isPlaying,
      activeEvidence,
      setActiveEvidence,
      isMuted,
      isBuffering,
      seekBy,
      nokiaBackVisible,
      setNokiaBackVisible,
      toastList,
      addToast,
      dismissToast,
      handleQrDetected,
      handleIntelSelect,
      handleEject,
      handleScanClick,
      handleCancelScan,
      handleSetIsPlaying,
      handleRewind,
      handleVideoEnded,
      handleModeChange,
      handleProfileOpen,
      handleTerminalOpen,
      handleMacOpen,
      handleToggleMute,
      registerNokiaBackHandler,
      handleNokiaBack,
      playerDataRef,
    ]
  );

  return (
    <PlayerSessionContext.Provider value={sessionValue}>
      <PlayerPlaybackContext.Provider value={playbackValue}>
        <PlayerDeviceContext.Provider value={device}>{children}</PlayerDeviceContext.Provider>
      </PlayerPlaybackContext.Provider>
    </PlayerSessionContext.Provider>
  );
}

export function PlayerSessionProvider({ children }: { children: React.ReactNode }) {
  return <PlayerProvidersInner>{children}</PlayerProvidersInner>;
}

export function usePlayerSession(): PlayerSessionValue {
  const ctx = useContext(PlayerSessionContext);
  if (!ctx) throw new Error('usePlayerSession must be used within PlayerSessionProvider');
  return ctx;
}

export function usePlayerPlayback(): PlayerPlaybackValue {
  const ctx = useContext(PlayerPlaybackContext);
  if (!ctx) throw new Error('usePlayerPlayback must be used within PlayerSessionProvider');
  return ctx;
}
