import React, { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'motion/react';
import { Lock } from 'lucide-react';
import { useCarouselCardStyle } from './useCarouselCardStyle';
import type { CassetteCardProps } from './CassetteCard';

const Spec = ({ label, value }: { label: string; value?: string }) => (value ? (
  <div className="min-w-0 flex-auto rounded-inset bg-surface-container px-3 pt-2 pb-2.5">
    <span className="block text-xs text-[#b3aba0]">{label}</span>
    <span className="line-clamp-2 break-words text-sm font-semibold leading-snug text-bone">{value}</span>
  </div>
) : null);

interface MissionCardProps extends CassetteCardProps {
  /** Cena ao lado dos dados, para palco baixo. */
  wide?: boolean;
}

/** Face da missão no layout padrão: cena, nome e dados da ficha, sem peça de aparelho. */
export const MissionCard = memo(({ campaign, onSelect, index, dragX, cardWidth, cardHeight, step, isActive, onSnapToSelf, wide = false }: MissionCardProps) => {
  const { t } = useTranslation('standard');
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const isLocked = campaign.status === 'Bloqueada';
  const hasScene = Boolean(campaign.imageUrl) && failedUrl !== campaign.imageUrl;
  const cardStyle = useCarouselCardStyle({ index, step, dragX, cardWidth, cardHeight });

  return (
    <motion.div
      style={cardStyle}
      className="relative shrink-0 select-none origin-center will-change-transform"
      onClick={() => { if (!isActive) onSnapToSelf(); }}
    >
      <div className={`flex h-full w-full gap-0.5 overflow-hidden ${wide ? '' : 'flex-col'} rounded-[10px] bg-surface-container-lowest shadow-panel`}>
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-inset bg-surface-container-high">
          {hasScene ? (
            <img
              src={campaign.imageUrl}
              alt=""
              draggable={false}
              onError={() => setFailedUrl(campaign.imageUrl)}
              className="h-full w-full object-cover"
            />
          ) : null}
        </div>

        <div className={wide ? 'flex min-w-0 flex-[1.4] flex-col gap-0.5' : 'contents'}>
        <div className={`rounded-inset ${wide ? 'min-h-0 flex-1 overflow-hidden' : 'shrink-0'} bg-surface-container px-3.5 py-3`}>
          <h3 className="line-clamp-2 break-words text-xl font-bold normal-case leading-tight text-bone">{campaign.name}</h3>
        </div>

        {(campaign.rpgSystem || campaign.location || campaign.year) && (
          <div className="flex shrink-0 gap-0.5">
            <Spec label={t('field.system')} value={campaign.rpgSystem} />
            <Spec label={t('field.location')} value={campaign.location} />
            <Spec label={t('field.year')} value={campaign.year} />
          </div>
        )}

        <button
          type="button"
          disabled={isLocked}
          onClick={(e) => {
            e.stopPropagation();
            if (!isActive) onSnapToSelf();
            else onSelect(campaign);
          }}
          className={`flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-inset text-[15px] font-semibold transition active:translate-y-px ${
            isLocked
              ? 'cursor-not-allowed bg-surface-container-high text-[#b3aba0]'
              : isActive
                ? 'bg-accent text-surface'
                : 'bg-surface-container-highest text-bone'
          }`}
        >
          {isLocked && <Lock size={16} aria-hidden />}
          {isLocked ? t('missionArea.locked') : isActive ? t('missionArea.start') : t('missionArea.select')}
        </button>
        </div>
      </div>
    </motion.div>
  );
});
