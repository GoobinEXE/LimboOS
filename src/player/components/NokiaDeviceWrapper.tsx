import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { EASE_OUT } from '../../lib/motion';
import { useTranslation } from 'react-i18next';
import { useLandscapeLayout } from '../hooks/useLandscapeLayout';
import type { AppScreen, WalkmanStatus } from '../../types/player';

export interface NokiaDeviceWrapperProps {
  children: React.ReactNode;
  status: WalkmanStatus;
  volume: number;
  isMuted: boolean;
  onToggleMute: () => void;
  onBack: () => void;
  screen: AppScreen;
  setScreen: (screen: AppScreen) => void;
  backVisible?: boolean;
  onProfileOpen?: () => void;
  onTerminalOpen?: () => void;
  hasTerminalAccess?: boolean;
}

function NavButton({
  onClick,
  disabled,
  icon,
  label,
  vertical,
}: {
  onClick?: () => void;
  disabled?: boolean;
  icon: React.ReactNode;
  label: string;
  vertical?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`border border-lcd-ink rounded hover:bg-lcd-ink hover:text-lcd-paper transition duration-100 ease-limbo active:translate-y-px active:translate-y-px cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
        vertical
          ? 'w-full py-2 flex flex-col items-center justify-center gap-0.5 min-h-11'
          : 'px-3 py-1.5 min-h-11 flex items-center gap-1'
      }`}
    >
      <span className="text-[10px] font-black">{icon}</span>
      <span className={`font-black tracking-tight uppercase ${vertical ? 'text-[10px]' : 'text-[10px]'}`}>{label}</span>
    </button>
  );
}

export default function NokiaDeviceWrapper({
  children,
  status,
  volume,
  isMuted,
  onToggleMute,
  onBack,
  screen,
  setScreen,
  backVisible,
  onProfileOpen,
  onTerminalOpen,
  hasTerminalAccess,
}: NokiaDeviceWrapperProps) {
  const { t } = useTranslation('player');
  const { isLandscape } = useLandscapeLayout();
  const [systemTime, setSystemTime] = useState('12:00');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setSystemTime(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 30000);
    return () => clearInterval(interval);
  }, []);

  const isScanning = status === 'SCANNING';
  const signalBarsCount = Math.ceil((volume / 100) * 5);

  const navButtons = (
    <>
      {backVisible !== false ? (
        <NavButton onClick={onBack} icon="&lt;-" label={t('nokia.nav.back')} vertical={isLandscape} />
      ) : (
        <div className={`opacity-0 pointer-events-none ${isLandscape ? 'py-2' : 'px-4 py-1.5'}`}>
          <NavButton icon="&lt;-" label={t('nokia.nav.back')} vertical={isLandscape} />
        </div>
      )}

      <NavButton
        onClick={() => setScreen('player')}
        disabled={screen === 'player'}
        icon="[*]"
        label={t('nokia.nav.home')}
        vertical={isLandscape}
      />

      <NavButton
        onClick={onToggleMute}
        icon={isMuted ? '[X]' : '[~]'}
        label={isMuted ? t('nokia.nav.mute') : t('nokia.nav.sound')}
        vertical={isLandscape}
      />

      {hasTerminalAccess && onTerminalOpen && (
        <NavButton onClick={onTerminalOpen} icon="[>]" label={t('nokia.nav.dos')} vertical={isLandscape} />
      )}

      {onProfileOpen && (
        <NavButton onClick={onProfileOpen} icon="[#]" label={t('nokia.nav.profile')} vertical={isLandscape} />
      )}
    </>
  );

  return (
    <div
      // Moldura respeita notch/home indicator (safe areas) sem alterar a cor do LCD
      className="absolute inset-0 w-full h-full bg-lcd-paper z-50 flex items-center justify-center overflow-hidden player-viewport pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pr-[max(1rem,env(safe-area-inset-right))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))]"
    >
      {/* Sombreamento do plástico ao redor do LCD: escurece as bordas sem mudar o tom verde */}
      <div
        aria-hidden
        className="absolute inset-0 pointer-events-none bg-radial-[at_50%_45%] from-transparent via-transparent to-lcd-ink/10"
      />
      <div
        className={`w-full h-full bg-lcd-paper rounded-xl border-4 border-lcd-ink relative shadow-[inset_0_4px_16px_rgba(0,0,0,0.45),inset_0_0_0_1px_rgba(255,255,255,0.35),0_0_0_1px_rgba(17,30,20,0.35),0_10px_30px_-12px_rgba(17,30,20,0.6)] overflow-hidden max-w-4xl mx-auto ${
          isLandscape && !isScanning ? 'flex flex-row' : 'flex flex-col'
        }`}
      >
        <div
          id="nokia-lcd-screen-inner"
          style={{ fontFamily: 'var(--font-lcd)', fontSizeAdjust: 0.52 }}
          // overflow-clip: com hidden, o foco de um botão rolava o LCD e deslocava o perfil para fora da moldura
          className={`w-full h-full bg-lcd-paper text-lcd-ink overflow-clip relative select-none nokia-theme-active ${
            isLandscape && !isScanning ? 'flex flex-row min-h-0' : 'flex flex-col justify-between'
          }`}
        >
          <div className="absolute inset-0 border border-lcd-ink/15 pointer-events-none z-20" />

          {!isScanning && isLandscape && (
            <motion.div
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.28, ease: EASE_OUT }}
              className="w-11 shrink-0 flex flex-col justify-around items-stretch bg-lcd-paper border-r-2 border-lcd-ink py-1.5 px-0.5 gap-0.5 z-20 select-none text-lcd-ink"
            >
              {navButtons}
            </motion.div>
          )}

          <div className={`flex flex-col min-h-0 min-w-0 ${isLandscape && !isScanning ? 'flex-1' : 'h-full'}`}>
            {!isScanning && (
              <div className="flex justify-between items-center bg-lcd-paper px-2 border-b border-lcd-ink py-1 text-[12px] font-bold h-6 select-none z-10 leading-none shrink-0">
                <div className="flex items-end gap-px h-2.5" title="Signal">
                  <span className="text-[10px] leading-none pr-0.5 font-black">HP</span>
                  {[1, 2, 3, 4, 5].map((level) => (
                    <div
                      key={level}
                      className={`w-0.5 ${signalBarsCount >= level ? 'bg-lcd-ink' : 'bg-lcd-ink/10'}`}
                      style={{ height: `${level * 2 + 2}px` }}
                    />
                  ))}
                </div>

                <span className="tracking-wide text-[12px] tabular-nums">{systemTime}</span>

                <div className="flex items-center gap-0.5">
                  <span className="text-[10px] pr-0.5 font-black">MP</span>
                  <div className="flex items-center border border-lcd-ink p-px rounded-[1px] w-4.5 h-2.5">
                    <div className="bg-lcd-ink h-full w-[75%]" />
                  </div>
                  <div className="w-px h-1 bg-lcd-ink -ml-px" />
                </div>
              </div>
            )}

            <div className="grow overflow-hidden relative p-2 flex flex-col min-h-0">{children}</div>

            {!isScanning && !isLandscape && (
              <div className="flex justify-around items-center bg-lcd-paper border-t-2 border-lcd-ink py-1 text-[12px] font-bold z-20 h-14 select-none text-lcd-ink shrink-0">
                {navButtons}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
