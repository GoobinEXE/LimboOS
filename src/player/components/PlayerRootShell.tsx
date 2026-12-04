import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useSwipeable } from 'react-swipeable';
import { useTranslation } from 'react-i18next';
import ToastNotification from '../../components/ToastNotification';
import RetroLoading from '../../components/player/RetroLoading';
import { isNative } from '../../lib/native/platform';
import { useOnlineStatus } from '../../lib/connectivity';
import { AudioIntel } from '../../services/IntelEngine';
import type { SafetyTarget } from '../../services/SafetyService';

const EvidenceReader = React.lazy(() => import('../../components/EvidenceReader'));
const SafetyDialog = React.lazy(() => import('../../components/safety/SafetyDialog'));
const PushPermissionPrompt = React.lazy(() => import('../../components/campaign/PushPermissionPrompt'));
import NokiaSessionLayout from './NokiaSessionLayout';
import PlayerScreenRouter from './PlayerScreenRouter';
import { usePlayerSession } from '../context/PlayerProviders';
import { usePlayerPlayback } from '../context/PlayerProviders';
import {
  useDesktopPlayerShortcuts,
  useIsDesktopViewport,
} from '../hooks/useDesktopPlayerShortcuts';

export default function PlayerRootShell() {
  const { t } = useTranslation('player');
  const session = usePlayerSession();
  const playback = usePlayerPlayback();
  const isDesktop = useIsDesktopViewport(1024);

  const {
    masterAccount,
    playerData,
    screen,
    setScreen,
    isNokiaTheme,
    showNokiaShell,
    goBack,
    exitMiniApp,
    openOverlay,
    closeOverlay,
    syncError,
    syncRetrying,
    retrySync,
  } = session;
  const online = useOnlineStatus();
  // Offline a faixa global já avisa; aqui só falha com rede (servidor fora do ar, recusa).
  const showSyncError = Boolean(syncError) && online && screen !== 'login';

  const [reportTarget, setReportTarget] = useState<SafetyTarget | null>(null);
  const wsId = playerData?.character.workspaceId;

  const closeEvidence = useCallback(() => {
    if (playback.activeEvidence) playback.setActiveEvidence(null);
  }, [playback.activeEvidence, playback.setActiveEvidence]);

  // Leitor de evidência ocupa uma entrada de histórico: o Voltar do browser fecha o leitor.
  const evidenceOpen = Boolean(playback.activeEvidence);
  useEffect(() => {
    if (evidenceOpen) openOverlay('evidence');
    else closeOverlay('evidence');
  }, [evidenceOpen, openOverlay, closeOverlay]);

  useDesktopPlayerShortcuts(
    screen,
    setScreen,
    isDesktop && Boolean(playerData),
    playback.activeEvidence ? closeEvidence : undefined,
    Boolean(playerData?.character?.campaignId),
    goBack,
    exitMiniApp,
    playback.currentIntel && !playback.activeEvidence
      ? {
          toggle: () => playback.handleSetIsPlaying(!playback.isPlaying),
          canSeek: playback.currentIntel instanceof AudioIntel,
          seekBy: playback.seekBy,
          toggleMute: playback.handleToggleMute,
        }
      : undefined,
  );

  const swipeHandlers = useSwipeable({
    onSwipedLeft: () => {
      if (isDesktop) return;
      if (screen === 'player' && playback.playerDataRef.current) setScreen('profile');
    },
    onSwipedRight: () => {
      if (isDesktop) return;
      if (screen === 'profile' && playback.playerDataRef.current) setScreen('player');
    },
    trackMouse: !isDesktop,
    preventScrollOnSwipe: true,
  });

  if (masterAccount === null) {
    return (
      <RetroLoading
        fullScreen
        message={t('app.loading.authenticating')}
      />
    );
  }

  return (
    <div
      onMouseDown={isDesktop ? undefined : swipeHandlers.onMouseDown}
      ref={isDesktop ? undefined : swipeHandlers.ref}
      className={`fixed inset-0 player-viewport bg-surface flex items-center justify-center p-0 pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] sm:p-4 sm:pt-4 sm:pr-4 sm:pb-4 sm:pl-4 lg:p-6 lg:pt-6 lg:pr-6 lg:pb-6 lg:pl-6 overflow-hidden select-none${showNokiaShell ? ' overscroll-none' : ''}${isDesktop ? ' desktop-player-shell' : ''}`}
    >
      {!isNokiaTheme && (
        <>
          {/* Luz ambiente quente atrás do aparelho: assenta o Deck sobre a bancada */}
          <div
            aria-hidden
            className="fixed inset-0 pointer-events-none z-0 bg-radial-[at_50%_42%] from-accent-05 via-transparent to-transparent"
          />
          <div className="noise-overlay" />
          <div className="scanlines" />
          <div className="vignette" />
        </>
      )}

      {/* Fundo escuro contínuo ao sair do Nokia para mini-apps (menos quebra visual) */}
      {isNokiaTheme && !showNokiaShell && (
        <div className="absolute inset-0 bg-[#0a0f0c] z-0" aria-hidden />
      )}

      {showNokiaShell && playerData ? <NokiaSessionLayout /> : <PlayerScreenRouter />}

      <AnimatePresence>
        {playback.activeEvidence && (
          <React.Suspense fallback={null}>
            <EvidenceReader
              evidence={playback.activeEvidence}
              onClose={() => playback.setActiveEvidence(null)}
              onReport={wsId ? () => {
                const { id, title } = playback.activeEvidence!;
                setReportTarget({ kind: 'intel', wsId, targetId: id, label: title });
              } : undefined}
            />
          </React.Suspense>
        )}
      </AnimatePresence>

      {reportTarget && (
        <React.Suspense fallback={null}>
          <SafetyDialog target={reportTarget} onClose={() => setReportTarget(null)} />
        </React.Suspense>
      )}

      {isNative() && playerData && screen === 'player' && (
        <React.Suspense fallback={null}>
          <PushPermissionPrompt />
        </React.Suspense>
      )}

      {showSyncError && (
        <div
          role="alert"
          className="fixed inset-x-0 top-0 z-[9000] flex justify-center px-3 pt-[env(safe-area-inset-top,0px)] pointer-events-none"
        >
          <div className="pointer-events-auto mt-2 flex max-w-md items-center gap-3 bg-surface-container-lowest/95 px-3 py-2 shadow-hairline">
            <span aria-hidden="true" className="lmb-led text-accent motion-safe:animate-pulse" />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-tertiary">
                {t('sync.error.title', { defaultValue: 'SINAL INSTÁVEL' })}
              </p>
              <p className="text-xs opacity-70">
                {syncError?.network ? t('sync.error.body', { defaultValue: 'A sincronização caiu. Novos itens podem demorar.' }) : t('sync.error.bodyServer', { defaultValue: 'O servidor recusou a sincronização.' })}
              </p>
            </div>
            <button
              type="button"
              onClick={retrySync}
              disabled={syncRetrying}
              className="lmb-btn min-h-11 shrink-0 px-3 font-mono text-[11px] font-bold uppercase tracking-wider disabled:opacity-60"
            >
              {syncRetrying ? t('sync.error.retrying', { defaultValue: 'RECONECTANDO...' }) : t('sync.error.retry', { defaultValue: 'TENTAR DE NOVO' })}
            </button>
          </div>
        </div>
      )}

      <ToastNotification toasts={playback.toasts} onDismiss={playback.dismissToast} />
    </div>
  );
}
