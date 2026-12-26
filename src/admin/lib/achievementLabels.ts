import type {
  AchievementCategory,
  AchievementTier,
  PlayerPlatform,
} from '../../services/AchievementManager';
import { adminT } from './adminText';

/** Rótulos com getter: acompanham a troca de idioma sem recriar os objetos. */
export const ACHIEVEMENT_CATEGORY_LABELS: Record<AchievementCategory, string> = {
  get progression() { return adminT('achievements.category.progression'); },
  get exploration() { return adminT('achievements.category.exploration'); },
  get lore() { return adminT('achievements.category.lore'); },
  get mechanics() { return adminT('achievements.category.mechanics'); },
  get honor() { return adminT('achievements.category.honor'); },
};

export const ACHIEVEMENT_TIER_LABELS: Record<AchievementTier, string> = {
  get common() { return adminT('achievements.tier.common'); },
  get rare() { return adminT('achievements.tier.rare'); },
  get legendary() { return adminT('achievements.tier.legendary'); },
};

export const PLATFORM_LABELS: Record<PlayerPlatform, string> = {
  get walkman() { return adminT('achievements.platform.walkman'); },
  get nokia() { return adminT('achievements.platform.nokia'); },
  get standard() { return adminT('achievement.platform.standard', { ns: 'common' }); },
  get global() { return adminT('achievements.platform.global'); },
};
