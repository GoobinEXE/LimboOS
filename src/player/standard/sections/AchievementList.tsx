import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lock } from 'lucide-react';
import { getCampaignById, listRegisteredCampaigns, resolveCampaignPlatform } from '../../../data/campaigns';
import { useAchievementCatalog } from '../../../hooks/useAchievementCatalog';
import {
  filterAchievementsForScope, groupAchievementsByCategory, isAchievementEarned,
} from '../../../services/AchievementManager';
import type { PlayerData } from '../../../types/player';
import { Slab } from '../ui';

/** Conquistas por missão e categoria: as ganhas primeiro, com as bloqueadas resumidas em contagem. */
export default function AchievementList({ profile, title }: { profile: PlayerData; title?: string }) {
  const { t } = useTranslation('standard');
  const { t: tc } = useTranslation('common');
  const { achievements } = useAchievementCatalog();
  const { achievementIds, character } = profile;
  const revealed = !!character.achievementsRevealed;

  const reachable = new Set([character.campaignId, ...(character.unlockedCampaigns ?? [])]);
  const campaigns = listRegisteredCampaigns().filter((c) => reachable.has(c.id) && c.status !== 'Bloqueada');
  const [chosen, setChosen] = useState<string | null>(null);
  const campaignId = chosen ?? character.campaignId ?? campaigns[0]?.id ?? 'unscoped';

  const scoped = filterAchievementsForScope(achievements, campaignId, resolveCampaignPlatform(campaignId));
  const isEarned = (id: string) => isAchievementEarned(achievementIds, id, campaignId);
  const earned = scoped.filter(({ id }) => isEarned(id));
  const rare = earned.filter(({ tier }) => tier !== 'common').length;

  return (
    <div className="stack">
      <Slab aria-label={t('achievementArea.summary')}>
        {title ? <div className="cell bar"><h2>{title}</h2></div> : null}
        {campaigns.length > 1 ? (
          <div className="cats pickone" role="group" aria-label={t('field.mission')}>
            {campaigns.map(({ id, name }) => (
              <button key={id} type="button" className="cell" aria-pressed={id === campaignId} onClick={() => setChosen(id)}>
                {name}
              </button>
            ))}
          </div>
        ) : null}
        <div className="cell total">
          <b>{t('achievementArea.count', { n: earned.length, total: scoped.length })}</b>
          <span>
            {[campaigns.length > 1 ? '' : getCampaignById(campaignId)?.name, t('achievementArea.rare', { count: rare })]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      </Slab>

      {groupAchievementsByCategory(scoped).map(({ category, items }) => {
        const won = items.filter(({ id }) => isEarned(id));
        const locked = items.filter(({ id }) => !isEarned(id));
        return (
          <Slab key={category} aria-label={tc(`achievement.category.${category}`)}>
            <div className="cell bar">
              <h2>{tc(`achievement.category.${category}`)}</h2>
              <span className="count">{`${won.length}/${items.length}`}</span>
            </div>
            {won.map((item) => (
              <div key={item.id} className="cell medal">
                <span className="th" aria-hidden><img src={item.icon} alt="" loading="lazy" /></span>
                <div className="min-w-0">
                  <b>{item.title}</b>
                  <span>{item.description}</span>
                  {revealed ? <span>{item.unlockCondition}</span> : null}
                </div>
                <small className={item.tier === 'common' ? '' : 'hi'}>{tc(`achievement.tier.${item.tier}`)}</small>
              </div>
            ))}
            {revealed ? (
              locked.map((item) => (
                <div key={item.id} className="cell medal off">
                  <span className="th" aria-hidden><Lock size={20} strokeWidth={1.75} /></span>
                  <div className="min-w-0">
                    <b>{item.title}</b>
                    <span>{tc('achievement.unlockHow', { condition: item.unlockCondition })}</span>
                  </div>
                  <small>{tc(`achievement.tier.${item.tier}`)}</small>
                </div>
              ))
            ) : locked.length > 0 ? (
              <p className="cell note shut">
                <Lock size={16} strokeWidth={1.75} aria-hidden />
                {t('achievementArea.locked', { count: locked.length })}
              </p>
            ) : null}
          </Slab>
        );
      })}
    </div>
  );
}
