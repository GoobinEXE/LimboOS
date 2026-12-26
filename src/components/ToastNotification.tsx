import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { CircleAlert } from 'lucide-react';
import type { AchievementTier, PlayerPlatform } from '../services/AchievementManager';
import { EXIT_FAST, SPRING_TOAST } from '../lib/motion';

export interface Toast {
  id: string;
  type: 'tape' | 'achievement' | 'error';
  title: string;
  subtitle?: string;
  icon?: string;
  tier?: AchievementTier;
  platform?: PlayerPlatform;
  /** 'neutral': aviso do aparelho Padrão, sem cabeçalho de protocolo nem efeito de CRT. */
  variant?: 'neutral';
  /** Ação opcional (ex.: "Tentar de novo"). O toast com ação dura mais e some ao clicar nela. */
  action?: ToastAction;
  /** Duração em ms; padrão 3500 (5500 em conquista, 8000 com ação). */
  durationMs?: number;
}

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastNotificationProps {
  toasts: Toast[];
  /** Layout padrão: todo aviso sai na versão neutra, venha de onde vier. */
  plain?: boolean;
  onDismiss: (id: string) => void;
}

const ACHIEVEMENT_DURATION_MS = 5500;
const DEFAULT_DURATION_MS = 3500;
const ACTION_DURATION_MS = 8000;

function toastDuration(toast: Toast): number {
  if (toast.durationMs) return toast.durationMs;
  if (toast.action) return ACTION_DURATION_MS;
  return toast.type === 'achievement' ? ACHIEVEMENT_DURATION_MS : DEFAULT_DURATION_MS;
}

/** Timer pausável (hover ou foco) com Esc para dispensar enquanto o toast está em uso. */
interface ToastHandlers {
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
}

function useToastLifetime(toast: Toast, duration: number, onDismiss: (id: string) => void) {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(duration);

  useEffect(() => {
    if (paused) return;
    const startedAt = Date.now();
    const timer = setTimeout(() => onDismiss(toast.id), remainingRef.current);
    return () => {
      clearTimeout(timer);
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAt));
    };
  }, [paused, toast.id, onDismiss]);

  useEffect(() => {
    if (!paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss(toast.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, toast.id, onDismiss]);

  return {
    paused,
    handlers: {
      onPointerEnter: () => setPaused(true),
      onPointerLeave: () => setPaused(false),
      onFocus: () => setPaused(true),
      onBlur: () => setPaused(false),
    },
  };
}

function ToastActionButton({ toast, onDismiss, className }: { toast: Toast; onDismiss: (id: string) => void; className?: string }) {
  if (!toast.action) return null;
  const { action } = toast;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        action.onClick();
        onDismiss(toast.id);
      }}
      className={`pointer-events-auto shrink-0 min-h-11 min-w-11 px-3 ${
        toast.variant === 'neutral' ? 'text-xs font-semibold' : 'text-[10px] font-bold uppercase tracking-[0.12em]'
      } rounded-inset bg-surface-container-high hover:bg-surface-container-highest transition-colors ${className ?? 'text-accent'}`}
    >
      {action.label}
    </button>
  );
}

function isImageIcon(icon?: string): boolean {
  return !!icon && (icon.startsWith('/') || icon.startsWith('http') || icon.endsWith('.png') || icon.endsWith('.webp'));
}

function ToastIcon({ icon, className }: { icon?: string; className?: string }) {
  if (!icon) return null;
  if (isImageIcon(icon)) {
    return (
      <img
        src={icon}
        alt=""
        className={`object-cover rounded-inset shrink-0 ${className || 'w-8 h-8'}`}
      />
    );
  }
  return <span className={`shrink-0 ${className || 'text-xl'}`}>{icon}</span>;
}

export default function ToastNotification({ toasts, plain = false, onDismiss }: ToastNotificationProps) {
  // Só o aviso neutro desce para fora do entalhe; os demais ficam onde sempre estiveram.
  const neutral = plain || toasts.some((toast) => toast.variant === 'neutral');
  return (
    <div
      className={`fixed right-4 z-9999 flex flex-col gap-2 pointer-events-none items-end ${
        neutral ? 'top-[max(1rem,env(safe-area-inset-top))]' : 'top-4'
      }`}
      aria-live="polite"
      aria-relevant="additions"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={plain ? { ...toast, variant: 'neutral' } : toast} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
}

interface ToastItemProps {
  toast: Toast;
  onDismiss: (id: string) => void;
}

function ToastItem({ toast, onDismiss }: ToastItemProps) {
  const { t } = useTranslation('common');
  const isAchievement = toast.type === 'achievement';
  const duration = toastDuration(toast);
  const { paused, handlers } = useToastLifetime(toast, duration, onDismiss);

  if (toast.variant === 'neutral') {
    return <NeutralToast toast={toast} onDismiss={onDismiss} handlers={handlers} />;
  }

  if (isAchievement) {
    return <AchievementToast toast={toast} onDismiss={onDismiss} duration={duration} paused={paused} handlers={handlers} />;
  }

  const colors = {
    tape: 'border-accent-60',
    error: 'border-red-500/60',
  };
  const glows = {
    tape: 'shadow-[0_0_0_1px_rgba(255,140,0,0.12),0_10px_24px_-10px_rgba(0,0,0,0.9),0_0_14px_-6px_rgba(255,140,0,0.5)]',
    error: 'shadow-[0_0_0_1px_rgba(239,68,68,0.12),0_10px_24px_-10px_rgba(0,0,0,0.9),0_0_14px_-6px_rgba(239,68,68,0.5)]',
  };
  const textColors = {
    tape: 'text-accent',
    error: 'text-red-400',
  };
  const protocolLabels = {
    tape: t('toast.protocol.intel'),
    error: t('toast.protocol.error'),
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40, transition: EXIT_FAST }}
      transition={SPRING_TOAST}
      role="status"
      className={`pointer-events-auto relative overflow-hidden flex items-center gap-3 px-4 py-3 rounded-card bg-surface-container-low machined-edge min-w-[200px] max-w-[260px] cursor-pointer ${colors[toast.type]} ${glows[toast.type]}`}
      onClick={() => onDismiss(toast.id)}
      {...handlers}
    >
      <ToastIcon icon={toast.icon} />
      <div className="min-w-0 flex-1">
        <p className={`text-[10px] uppercase tracking-[0.12em] opacity-60 truncate ${textColors[toast.type]}`}>
          {protocolLabels[toast.type]}
        </p>
        <p className={`text-xs font-bold uppercase tracking-wider truncate mt-0.5 ${textColors[toast.type]}`}>
          {toast.title}
        </p>
        {toast.subtitle && (
          <p className="text-[10px] text-ash-400 truncate mt-0.5">{toast.subtitle}</p>
        )}
      </div>
      <ToastActionButton toast={toast} onDismiss={onDismiss} className={textColors[toast.type]} />
      <span
        aria-hidden
        className={`absolute bottom-0 left-0 right-0 h-0.5 origin-left opacity-50 ${
          toast.type === 'tape' ? 'bg-accent' : 'bg-red-400'
        }`}
        style={{ animation: `toast-countdown ${duration}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }}
      />
    </motion.div>
  );
}

function AchievementToast({
  toast,
  onDismiss,
  duration,
  paused,
  handlers,
}: {
  toast: Toast;
  onDismiss: (id: string) => void;
  duration: number;
  paused: boolean;
  handlers: ToastHandlers;
}) {
  const { t } = useTranslation('common');
  const tier = toast.tier || 'common';
  const platform = toast.platform || 'global';
  const tierBorder =
    platform === 'nokia'
      ? 'border-phosphor-400/60'
      : tier === 'legendary'
        ? 'border-amber-400/70'
        : tier === 'rare'
          ? 'border-yellow-500/55'
          : 'border-orange-500/45';
  const tierGlow =
    platform === 'nokia'
      ? 'shadow-[0_0_28px_rgba(118,212,104,0.35)]'
      : tier === 'legendary'
        ? 'shadow-[0_0_32px_rgba(251,191,36,0.45)]'
        : 'shadow-[0_0_18px_-4px_rgba(255,140,0,0.4)]';
  const tierLabel =
    tier === 'legendary'
      ? t('achievement.tier.legendaryUpper')
      : tier === 'rare'
        ? t('achievement.tier.rareUpper')
        : t('achievement.tier.commonUpper');
  const accentText = platform === 'nokia' ? 'text-phosphor-300' : 'text-amber-300';
  const accentMuted = platform === 'nokia' ? 'text-phosphor-400/80' : 'text-amber-400/80';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -14, scale: 0.94, rotate: -1.2 }}
      animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
      exit={{ opacity: 0, x: 40, transition: EXIT_FAST }}
      transition={{ type: 'spring', visualDuration: 0.42, bounce: 0.28 }}
      role="status"
      className={`pointer-events-auto relative overflow-hidden flex gap-3.5 px-4 py-3.5 rounded-card bg-surface-container-low machined-edge min-w-[260px] max-w-[300px] cursor-pointer ${tierBorder} ${tierGlow}`}
      onClick={() => onDismiss(toast.id)}
      {...handlers}
    >
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 ${
          platform === 'nokia'
            ? 'bg-[radial-gradient(ellipse_at_20%_0%,rgba(118,212,104,0.16),transparent_55%)]'
            : 'bg-[radial-gradient(ellipse_at_20%_0%,rgba(251,191,36,0.18),transparent_55%)]'
        }`}
      />
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', visualDuration: 0.36, bounce: 0.35, delay: 0.08 }}
        className="relative shrink-0"
      >
        <ToastIcon icon={toast.icon || '/achievements/ACH-VETERAN.png'} className="w-12 h-12 rounded-inset shadow-[0_0_0_1px_rgba(0,0,0,0.6),0_0_10px_-2px_rgba(251,191,36,0.4)]" />
      </motion.div>
      <div className="relative min-w-0 flex-1">
        <p className={`text-[10px] uppercase tracking-[0.28em] font-bold ${accentMuted}`}>
          {t('toast.achievement.header')}
        </p>
        <p className={`text-sm font-black uppercase tracking-wide mt-1 leading-tight wrap-break-word ${accentText}`}>
          {toast.title}
        </p>
        {toast.subtitle && (
          <p className="text-[11px] text-ash-300 mt-1 leading-snug wrap-break-word font-sans">
            {toast.subtitle}
          </p>
        )}
        <p className={`text-[10px] uppercase tracking-[0.1em] mt-2 font-mono opacity-50 ${accentText}`}>
          {t('toast.achievement.class', { tier: tierLabel })}
        </p>
      </div>
      <ToastActionButton toast={toast} onDismiss={onDismiss} className={`relative self-center ${accentText}`} />
      <span
        aria-hidden
        className={`absolute bottom-0 left-0 right-0 h-0.5 origin-left ${
          platform === 'nokia' ? 'bg-phosphor-400/70' : 'bg-amber-400/70'
        }`}
        style={{ animation: `toast-countdown ${duration}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }}
      />
    </motion.div>
  );
}

function NeutralToast({
  toast,
  onDismiss,
  handlers,
}: {
  toast: Toast;
  onDismiss: (id: string) => void;
  handlers: ToastHandlers;
}) {
  const { t } = useTranslation('common');
  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40, transition: EXIT_FAST }}
      transition={SPRING_TOAST}
      role="status"
      className="pointer-events-auto flex min-h-11 w-max max-w-[min(20rem,calc(100vw-2rem))] cursor-pointer items-center gap-3 rounded-card bg-surface-container-high px-4 py-3 font-sans shadow-[0_10px_24px_-10px_rgba(0,0,0,0.9)]"
      onClick={() => onDismiss(toast.id)}
      {...handlers}
    >
      {toast.type === 'error' && <CircleAlert aria-hidden className="h-5 w-5 shrink-0 text-red-400" />}
      {isImageIcon(toast.icon) && <ToastIcon icon={toast.icon} className="h-10 w-10" />}
      <div className="min-w-0 flex-1">
        {toast.type === 'achievement' && (
          <p className="text-xs leading-snug text-accent">{t('toast.achievement.plain')}</p>
        )}
        <p className="text-sm font-semibold leading-snug text-ash-50 wrap-break-word">{toast.title}</p>
        {toast.subtitle && (
          <p className="mt-0.5 text-xs leading-snug text-ash-300 wrap-break-word line-clamp-3">{toast.subtitle}</p>
        )}
      </div>
      <ToastActionButton toast={toast} onDismiss={onDismiss} />
    </motion.div>
  );
}
