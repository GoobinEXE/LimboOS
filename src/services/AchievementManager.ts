import type { PlayerStats } from '../types/player';
import type { IntelItem } from '../types/intel';
import type { AchievementDef, AchievementRuleSpec } from '../types/achievement';

export type AchievementCategory = 'progression' | 'exploration' | 'lore' | 'mechanics' | 'honor';
export type AchievementTier = 'common' | 'rare' | 'legendary';
/** Plataforma do device; `global` = qualquer device. */
export type PlayerPlatform = 'walkman' | 'nokia' | 'standard' | 'global';

/**
 * Conquistas embutidas gravadas só para um aparelho de época que também valem no layout
 * padrão, porque a ação existe nele. Resolvido na leitura: os documentos já gravados nas
 * pastas dos mestres não mudam. Ficam de fora as que dependem de peça do Runman:
 * ACH-MECH-SCREW, ACH-MECH-MARRETA, ACH-MECH-INDECISIVE e ACH-MODE-FIDGET.
 */
const STANDARD_BUILTIN_IDS: ReadonlySet<string> = new Set([
  // Áudios desbloqueados, tempo de escuta, volume e leitura
  'ACH-FIRST', 'ACH-THREE', 'ACH-FIVE', 'ACH-ALL', 'ACH-FAST-SCAN',
  'ACH-LISTENER', 'ACH-TIME-30', 'ACH-TIME-1', 'ACH-TIME-10', 'ACH-TIME-50', 'ACH-FULL-LISTEN',
  'ACH-VOL-MAX', 'ACH-VOL-ZERO', 'ACH-ARCHIVE-OPEN',
  // Outorgadas pelo mestre em cenas da história
  'ACH-LR-WAKES', 'ACH-LR-DEMO', 'ACH-LR-CLOCK', 'ACH-LR-BENCH', 'ACH-LR-CAB', 'ACH-LR-STAGE',
  // Primeira conversa de SMS aberta
  'ACH-SB-SIGNAL',
]);

export function isStandardBuiltin(achievementId: string): boolean {
  return STANDARD_BUILTIN_IDS.has(achievementId);
}

/** Aparelhos em que a conquista vale: os gravados e, nas embutidas compatíveis, o padrão. */
export function effectivePlatforms(achievementId: string, platforms: PlayerPlatform[]): PlayerPlatform[] {
  if (platforms.includes('global') || platforms.includes('standard') || !isStandardBuiltin(achievementId)) {
    return platforms;
  }
  return [...platforms, 'standard'];
}

export const ACHIEVEMENT_CATEGORY_ORDER: AchievementCategory[] = [
  'progression',
  'exploration',
  'lore',
  'mechanics',
  'honor',
];

export const ACHIEVEMENT_GRANT_SEP = '__';

export function achievementGrantDocId(achievementId: string, campaignId: string): string {
  return `${achievementId}${ACHIEVEMENT_GRANT_SEP}${campaignId}`;
}

export function parseAchievementGrantId(docId: string): { achievementId: string; campaignId: string } {
  const idx = docId.lastIndexOf(ACHIEVEMENT_GRANT_SEP);
  if (idx <= 0) return { achievementId: docId, campaignId: 'legacy' };
  return {
    achievementId: docId.slice(0, idx),
    campaignId: docId.slice(idx + ACHIEVEMENT_GRANT_SEP.length),
  };
}

/** IDs base conquistados na campanha (aceita docs legados sem sufixo). */
export function earnedBaseIdsForCampaign(
  grantDocIds: string[],
  campaignId: string | undefined
): Set<string> {
  const set = new Set<string>();
  for (const docId of grantDocIds) {
    const { achievementId, campaignId: cid } = parseAchievementGrantId(docId);
    if (!campaignId || cid === campaignId || cid === 'legacy') {
      set.add(achievementId);
    }
  }
  return set;
}

export function isAchievementEarned(
  grantDocIds: string[],
  achievementId: string,
  campaignId: string | undefined
): boolean {
  if (campaignId && grantDocIds.includes(achievementGrantDocId(achievementId, campaignId))) {
    return true;
  }
  // Legado: doc id == achievementId puro
  return grantDocIds.includes(achievementId);
}

export interface EvaluationContext {
  profile: {
    unlockedIntelIds: string[];
    achievementIds: string[];
    stats: PlayerStats;
  };
  unlockedIntel: IntelItem[];
  rapidScanCount: number;
  campaignId: string;
  platform: PlayerPlatform;
}

export abstract class AchievementRule {
  abstract evaluate(context: EvaluationContext): boolean;
}

export class TapeCountRule extends AchievementRule {
  constructor(private targetCount: number) { super(); }
  evaluate(context: EvaluationContext): boolean {
    return context.profile.unlockedIntelIds.length >= this.targetCount;
  }
}

/** Conta apenas intel do tipo AUDIO (fitas reais). */
export class AudioTapeCountRule extends AchievementRule {
  constructor(private targetCount: number) { super(); }
  evaluate(context: EvaluationContext): boolean {
    const audioCount = context.unlockedIntel.filter((t) => t.type === 'AUDIO').length;
    return audioCount >= this.targetCount;
  }
}

export class ListenTimeRule extends AchievementRule {
  constructor(private targetSeconds: number) { super(); }
  evaluate(context: EvaluationContext): boolean {
    return context.profile.stats.totalListenTime >= this.targetSeconds;
  }
}

export class SecretTapeRule extends AchievementRule {
  evaluate(context: EvaluationContext): boolean {
    return context.unlockedIntel.some((t) => t.metadata?.isSecret);
  }
}

export class LoreRule extends AchievementRule {
  constructor(private keyword: string) { super(); }
  evaluate(context: EvaluationContext): boolean {
    const kw = this.keyword.toLowerCase();
    return context.unlockedIntel.some((t) =>
      (t.metadata?.artist || '').toLowerCase().includes(kw) ||
      (t.metadata?.chapter || '').toLowerCase().includes(kw) ||
      t.title.toLowerCase().includes(kw)
    );
  }
}

export class RapidScanRule extends AchievementRule {
  constructor(private targetCount: number) { super(); }
  evaluate(context: EvaluationContext): boolean {
    return context.rapidScanCount >= this.targetCount;
  }
}

export class MechanicsRule extends AchievementRule {
  constructor(
    private statKey: keyof PlayerStats,
    private targetValue: number
  ) { super(); }
  evaluate(context: EvaluationContext): boolean {
    return (context.profile.stats[this.statKey] as number) >= this.targetValue;
  }
}

/** Flag one-shot: stat >= 1. */
export class FlagRule extends AchievementRule {
  constructor(private statKey: keyof PlayerStats) { super(); }
  evaluate(context: EvaluationContext): boolean {
    return (context.profile.stats[this.statKey] as number) >= 1;
  }
}

/** Todas as flags listadas devem estar >= 1. */
export class AllFlagsRule extends AchievementRule {
  constructor(private statKeys: (keyof PlayerStats)[]) { super(); }
  evaluate(context: EvaluationContext): boolean {
    return this.statKeys.every((key) => (context.profile.stats[key] as number) >= 1);
  }
}

export class ManualRule extends AchievementRule {
  evaluate(): boolean {
    return false;
  }
}

export function ruleFromSpec(spec: AchievementRuleSpec): AchievementRule {
  switch (spec.type) {
    case 'manual':
      return new ManualRule();
    case 'audioTapeCount':
      return new AudioTapeCountRule(spec.count);
    case 'tapeCount':
      return new TapeCountRule(spec.count);
    case 'listenTime':
      return new ListenTimeRule(spec.seconds);
    case 'secretTape':
      return new SecretTapeRule();
    case 'loreKeyword':
      return new LoreRule(spec.keyword);
    case 'rapidScan':
      return new RapidScanRule(spec.count);
    case 'mechanics':
      return new MechanicsRule(spec.statKey, spec.target);
    case 'flag':
      return new FlagRule(spec.statKey);
    case 'allFlags':
      return new AllFlagsRule(spec.statKeys);
    default:
      return new ManualRule();
  }
}

export function achievementFromDef(def: AchievementDef): Achievement {
  return new Achievement(
    def.id,
    def.title,
    def.description,
    def.iconUrl,
    def.hint || '???',
    ruleFromSpec(def.rule),
    def.unlockCondition,
    def.category,
    def.tier,
    def.isSecret !== false,
    effectivePlatforms(def.id, def.platforms?.length ? def.platforms : ['global']),
    def.campaignIds ?? 'global',
  );
}

export class Achievement {
  public id: string;
  public title: string;
  public description: string;
  public icon: string;
  public hint: string;
  public isSecret: boolean;
  public rule: AchievementRule;
  public unlockCondition: string;
  public category: AchievementCategory;
  public tier: AchievementTier;
  public platforms: PlayerPlatform[];
  public campaignIds: string[] | 'global';

  constructor(
    id: string,
    title: string,
    description: string,
    icon: string,
    hint: string,
    rule: AchievementRule,
    unlockCondition: string = 'Nenhuma condição detalhada fornecida.',
    category: AchievementCategory = 'progression',
    tier: AchievementTier = 'common',
    isSecret: boolean = true,
    platforms: PlayerPlatform[] = ['global'],
    campaignIds: string[] | 'global' = 'global'
  ) {
    this.id = id;
    this.title = title;
    this.description = description;
    this.icon = icon;
    this.hint = hint;
    this.rule = rule;
    this.unlockCondition = unlockCondition;
    this.category = category;
    this.tier = tier;
    this.isSecret = isSecret;
    this.platforms = platforms;
    this.campaignIds = campaignIds;
  }

  /** Plataforma visual primária para chrome de UI. */
  get primaryPlatform(): PlayerPlatform {
    if (this.platforms.includes('walkman')) return 'walkman';
    if (this.platforms.includes('nokia')) return 'nokia';
    if (this.platforms.includes('standard')) return 'standard';
    return 'global';
  }

  /** Plataforma a mostrar em `device`: no layout padrão, o rótulo não cita o aparelho de época. */
  displayPlatform(device: PlayerPlatform): PlayerPlatform {
    return device === 'standard' && this.platforms.includes('standard') ? 'standard' : this.primaryPlatform;
  }

  matchesScope(campaignId: string, platform: PlayerPlatform): boolean {
    const campOk =
      this.campaignIds === 'global' ||
      this.campaignIds.includes(campaignId);
    const platOk =
      this.platforms.includes('global') ||
      this.platforms.includes(platform);
    return campOk && platOk;
  }

  canUnlock(context: EvaluationContext): boolean {
    if (!this.matchesScope(context.campaignId, context.platform)) return false;
    if (isAchievementEarned(context.profile.achievementIds, this.id, context.campaignId)) {
      return false;
    }
    return this.rule.evaluate(context);
  }
}

export function filterAchievementsForScope(
  achievements: Achievement[],
  campaignId: string | undefined,
  platform: PlayerPlatform
): Achievement[] {
  const cid = campaignId || 'unscoped';
  return achievements.filter((a) => a.matchesScope(cid, platform));
}

export function groupAchievementsByCategory(achievements: Achievement[]): {
  category: AchievementCategory;
  items: Achievement[];
}[] {
  return ACHIEVEMENT_CATEGORY_ORDER.map((category) => ({
    category,
    items: achievements.filter((a) => a.category === category),
  })).filter((group) => group.items.length > 0);
}

export class AchievementManager {
  private static instance: AchievementManager;
  private achievements: Map<string, Achievement> = new Map();
  private listeners = new Set<() => void>();

  private constructor() {}

  public static getInstance(): AchievementManager {
    if (!AchievementManager.instance) {
      AchievementManager.instance = new AchievementManager();
    }
    return AchievementManager.instance;
  }

  public register(ach: Achievement) {
    this.achievements.set(ach.id, ach);
    this.notify();
  }

  public clear() {
    this.achievements.clear();
    this.notify();
  }

  /** Substitui o catálogo em memória (defs enabled). */
  public replaceCatalog(defs: AchievementDef[]) {
    this.achievements.clear();
    for (const def of defs) {
      if (def.enabled === false) continue;
      this.achievements.set(def.id, achievementFromDef(def));
    }
    this.notify();
  }

  public getAchievement(id: string): Achievement | undefined {
    return this.achievements.get(id);
  }

  public getAll(): Achievement[] {
    return Array.from(this.achievements.values());
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.warn('[AchievementManager] listener error:', err);
      }
    });
  }

  public evaluateNewAchievements(context: EvaluationContext): Achievement[] {
    const newUnlocks: Achievement[] = [];
    for (const ach of this.achievements.values()) {
      if (ach.canUnlock(context)) {
        newUnlocks.push(ach);
      }
    }
    return newUnlocks;
  }
}

export const achievementManager = AchievementManager.getInstance();
