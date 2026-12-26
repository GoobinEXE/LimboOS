import React, { useEffect, useState } from 'react';
import type { AchievementDef, AchievementRuleSpec } from '../../types/achievement';
import type { PlayerStats } from '../../types/player';
import {
  effectivePlatforms,
  isStandardBuiltin,
  type AchievementCategory,
  type AchievementTier,
  type PlayerPlatform,
} from '../../services/AchievementManager';
import { ACHIEVEMENT_CATEGORY_LABELS, ACHIEVEMENT_TIER_LABELS, PLATFORM_LABELS } from '../lib/achievementLabels';
import { useAdminCampaigns } from '../hooks/useAdminCampaigns';
import CampaignBindingPicker from './CampaignBindingPicker';
import MIcon from './MIcon';
import { previewFromImage } from './assets/previews';
import { useAssetLightbox } from './assets/AssetLightbox';
import OverlayPortal from './OverlayPortal';
import { useTranslation } from 'react-i18next';
import { adminT } from '../lib/adminText';
import { useDraftGuard } from '../hooks/useDraftGuard';
import { useSaveShortcut } from '../hooks/useSaveShortcut';
import { IMAGE_ACCEPT } from '../../lib/uploadPrep';
import { useImagePick } from '../hooks/useImagePick';

const STAT_KEYS: (keyof PlayerStats)[] = [
  'totalListenTime',
  'screwClicks',
  'fidgetClicks',
  'ejectWithoutPlay',
  'maxVolumeTime',
  'zeroVolumeTime',
  'biosOpened',
  'win95Opened',
  'macosOpened',
  'fullTapeListens',
  'threadsReadCount',
  'archiveOpened',
  'modeSwitches',
];

const RULE_TYPES: { type: AchievementRuleSpec['type']; label: string }[] = [
  { type: 'manual', get label() { return adminT('achievements.rule.manual'); } },
  { type: 'audioTapeCount', get label() { return adminT('achievements.rule.audioTapeCount'); } },
  { type: 'listenTime', get label() { return adminT('achievements.rule.listenTime'); } },
  { type: 'secretTape', get label() { return adminT('achievements.rule.secretTape'); } },
  { type: 'loreKeyword', get label() { return adminT('achievements.rule.loreKeyword'); } },
  { type: 'rapidScan', get label() { return adminT('achievements.rule.rapidScan'); } },
  { type: 'mechanics', get label() { return adminT('achievements.rule.mechanics'); } },
  { type: 'flag', get label() { return adminT('achievements.rule.flag'); } },
  { type: 'allFlags', get label() { return adminT('achievements.rule.allFlags'); } },
];

export type AchievementEditorForm = {
  id: string;
  title: string;
  description: string;
  hint: string;
  iconUrl: string;
  category: AchievementCategory;
  tier: AchievementTier;
  platforms: PlayerPlatform[];
  campaignMode: 'global' | 'list';
  campaignIds: string[];
  isSecret: boolean;
  unlockCondition: string;
  enabled: boolean;
  ruleType: AchievementRuleSpec['type'];
  ruleCount: number;
  ruleSeconds: number;
  ruleKeyword: string;
  ruleStatKey: keyof PlayerStats;
  ruleTarget: number;
  ruleFlagKeys: (keyof PlayerStats)[];
};

/** Formulário vazio; com `campaignId`, a conquista nasce vinculada àquela missão. */
export function emptyAchievementForm(campaignId?: string): AchievementEditorForm {
  return {
    id: '',
    title: '',
    description: '',
    hint: '???',
    iconUrl: '',
    category: 'progression',
    tier: 'common',
    platforms: ['global'],
    campaignMode: campaignId ? 'list' : 'global',
    campaignIds: campaignId ? [campaignId] : [],
    isSecret: true,
    unlockCondition: '',
    enabled: true,
    ruleType: 'manual',
    ruleCount: 1,
    ruleSeconds: 60,
    ruleKeyword: '',
    ruleStatKey: 'screwClicks',
    ruleTarget: 1,
    ruleFlagKeys: ['biosOpened'],
  };
}

export function formFromDef(def: AchievementDef): AchievementEditorForm {
  const rule = def.rule;
  return {
    id: def.id,
    title: def.title,
    description: def.description,
    hint: def.hint,
    iconUrl: def.iconUrl,
    category: def.category,
    tier: def.tier,
    platforms: [...effectivePlatforms(def.id, def.platforms)],
    campaignMode: def.campaignIds === 'global' ? 'global' : 'list',
    campaignIds: def.campaignIds === 'global' ? [] : [...def.campaignIds],
    isSecret: def.isSecret,
    unlockCondition: def.unlockCondition,
    enabled: def.enabled !== false,
    ruleType: rule.type,
    ruleCount:
      rule.type === 'audioTapeCount' || rule.type === 'tapeCount' || rule.type === 'rapidScan'
        ? rule.count
        : 1,
    ruleSeconds: rule.type === 'listenTime' ? rule.seconds : 60,
    ruleKeyword: rule.type === 'loreKeyword' ? rule.keyword : '',
    ruleStatKey:
      rule.type === 'mechanics' || rule.type === 'flag' ? rule.statKey : 'screwClicks',
    ruleTarget: rule.type === 'mechanics' ? rule.target : 1,
    ruleFlagKeys: rule.type === 'allFlags' ? [...rule.statKeys] : ['biosOpened'],
  };
}

export function formToRule(form: AchievementEditorForm): AchievementRuleSpec {
  switch (form.ruleType) {
    case 'manual':
      return { type: 'manual' };
    case 'audioTapeCount':
      return { type: 'audioTapeCount', count: Math.max(1, form.ruleCount) };
    case 'tapeCount':
      return { type: 'tapeCount', count: Math.max(1, form.ruleCount) };
    case 'listenTime':
      return { type: 'listenTime', seconds: Math.max(1, form.ruleSeconds) };
    case 'secretTape':
      return { type: 'secretTape' };
    case 'loreKeyword':
      return { type: 'loreKeyword', keyword: form.ruleKeyword.trim() || 'keyword' };
    case 'rapidScan':
      return { type: 'rapidScan', count: Math.max(1, form.ruleCount) };
    case 'mechanics':
      return { type: 'mechanics', statKey: form.ruleStatKey, target: Math.max(1, form.ruleTarget) };
    case 'flag':
      return { type: 'flag', statKey: form.ruleStatKey };
    case 'allFlags':
      return {
        type: 'allFlags',
        statKeys: form.ruleFlagKeys.length ? form.ruleFlagKeys : ['biosOpened'],
      };
    default:
      return { type: 'manual' };
  }
}

export function formToDefInput(
  form: AchievementEditorForm,
  source: AchievementDef['source'],
): Omit<AchievementDef, 'createdAt' | 'updatedAt'> {
  const id = form.id.trim().toUpperCase().replace(/\s+/g, '-');
  return {
    id,
    title: form.title.trim(),
    description: form.description.trim(),
    hint: form.hint.trim() || '???',
    iconUrl: form.iconUrl.trim() || `/achievements/${id}.png`,
    category: form.category,
    tier: form.tier,
    platforms: form.platforms.length ? form.platforms : ['global'],
    campaignIds: form.campaignMode === 'global' ? 'global' : form.campaignIds,
    isSecret: form.isSecret,
    unlockCondition: form.unlockCondition.trim(),
    rule: formToRule(form),
    enabled: form.enabled,
    source,
  };
}

type Props = {
  open: boolean;
  initial: AchievementEditorForm;
  isEdit: boolean;
  saving: boolean;
  uploadProgress: number | null;
  onClose: () => void;
  onSave: (form: AchievementEditorForm, file: File | null) => void;
};

const fieldClass =
  'w-full bg-black/50 text-[11px] font-bold uppercase px-3 py-2.5 text-bone outline-none rounded-sm';
const labelClass = 'text-[10px] font-black uppercase tracking-wider text-ash-500 mb-1.5 block';

export default function AchievementEditorModal({
  open,
  initial,
  isEdit,
  saving,
  uploadProgress,
  onClose,
  onSave,
}: Props) {
  const { campaigns } = useAdminCampaigns();
  const [form, setForm] = useState(initial);
  const [file, setFile] = useState<File | null>(null);
  const iconPick = useImagePick(setFile);
  const [preview, setPreview] = useState<string | null>(null);
  const { t } = useTranslation('admin');
  const { openAsset, lightbox } = useAssetLightbox();
  /** Formulário já carregado de `initial`: o guarda só tira o snapshot depois disso. */
  const [syncedFor, setSyncedFor] = useState<AchievementEditorForm | null>(null);

  useEffect(() => {
    if (open) {
      setForm(initial);
      setFile(null);
      setPreview(null);
      setSyncedFor(initial);
    } else {
      setSyncedFor(null);
    }
  }, [open, initial]);

  const guard = useDraftGuard({
    key: 'achievement-editor',
    open: open && syncedFor === initial,
    value: form,
    extraDirty: file !== null,
    saving,
  });
  const requestClose = () => void guard.requestClose(onClose);
  const canSave = !saving && Boolean(form.id.trim()) && Boolean(form.title.trim());
  useSaveShortcut(open, () => {
    if (canSave) onSave(form, file);
  });

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const iconSrc = preview || form.iconUrl || null;

  const togglePlatform = (p: PlayerPlatform) => {
    setForm((f) => {
      const has = f.platforms.includes(p);
      if (has && f.platforms.length === 1) return f;
      return {
        ...f,
        platforms: has ? f.platforms.filter((x) => x !== p) : [...f.platforms, p],
      };
    });
  };

  const toggleFlagKey = (key: keyof PlayerStats) => {
    setForm((f) => ({
      ...f,
      ruleFlagKeys: f.ruleFlagKeys.includes(key)
        ? f.ruleFlagKeys.filter((k) => k !== key)
        : [...f.ruleFlagKeys, key],
    }));
  };

  if (!open) return null;

  return (
    <OverlayPortal open onClose={requestClose}>
    {lightbox}
    {guard.modal}
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-surface-scrim p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) requestClose();
      }}
    >
      <div className="bg-seam w-full max-w-2xl max-h-[90dvh] overflow-hidden rounded-card shadow-panel flex flex-col">
        <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-black/40">
          <h3 className="text-xs font-black uppercase tracking-[0.1em] text-bone">
            {isEdit ? t('achievements.editor.titleEdit') : t('achievements.editor.titleNew')}
          </h3>
          <button
            type="button"
            disabled={saving}
            onClick={requestClose}
            className="text-ash-500 hover:text-bone text-xl"
          ><MIcon name="close" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar">
          <div className="flex gap-5 items-start">
            <div className="shrink-0 space-y-2">
              <div className="w-20 h-20 rounded-lg overflow-hidden bg-black">
                {iconSrc ? (
                  <button
                    type="button"
                    onClick={() =>
                      openAsset(
                        [previewFromImage({ id: 'achievement-icon', title: form.title || t('assetsE.achievementIcon'), url: iconSrc, typeLabel: t('assetsE.achievementIcon'), icon: 'military_tech' })],
                        'achievement-icon'
                      )
                    }
                    aria-label={t('assetsE.enlargeNamed', { title: t('assetsE.achievementIcon') })}
                    className="block w-full h-full cursor-zoom-in"
                  >
                    <img src={iconSrc} alt="" className="w-full h-full object-cover" />
                  </button>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-ash-700">
                    <MIcon name="military_tech" className="text-3xl" />
                  </div>
                )}
              </div>
              <label className="block cursor-pointer text-[10px] font-black uppercase tracking-wider text-secondary px-2 py-1.5 text-center rounded-sm hover:bg-secondary/10">
                {iconPick.converting ? t('media.queue.converting') : t('achievements.editor.photo')}
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  className="hidden"
                  disabled={iconPick.converting}
                  onChange={iconPick.onChange}
                />
              </label>
              {uploadProgress != null && (
                <p className="text-[10px] text-ash-500 font-mono">{Math.round(uploadProgress)}%</p>
              )}
            </div>

            <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
              <div>
                <label className={labelClass}>ID</label>
                <input
                  className={fieldClass}
                  value={form.id}
                  disabled={isEdit}
                  placeholder="ACH-CUSTOM"
                  onChange={(e) => setForm((f) => ({ ...f, id: e.target.value }))}
                />
              </div>
              <div>
                <label className={labelClass}>{t('achievements.editor.title')}</label>
                <input
                  className={fieldClass}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>{t('achievements.editor.description')}</label>
                <textarea
                  className={`${fieldClass} min-h-[64px] normal-case`}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>{t('achievements.editor.condition')}</label>
                <input
                  className={fieldClass}
                  value={form.unlockCondition}
                  onChange={(e) => setForm((f) => ({ ...f, unlockCondition: e.target.value }))}
                />
              </div>
              <div>
                <label className={labelClass}>Hint</label>
                <input
                  className={fieldClass}
                  value={form.hint}
                  onChange={(e) => setForm((f) => ({ ...f, hint: e.target.value }))}
                />
              </div>
              <div>
                <label className={labelClass}>{t('achievements.editor.iconUrl')}</label>
                <input
                  className={fieldClass}
                  value={form.iconUrl}
                  placeholder="/achievements/ACH-X.png"
                  onChange={(e) => setForm((f) => ({ ...f, iconUrl: e.target.value }))}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className={labelClass}>{t('achievements.editor.category')}</label>
              <select
                className={fieldClass}
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({ ...f, category: e.target.value as AchievementCategory }))
                }
              >
                {(Object.keys(ACHIEVEMENT_CATEGORY_LABELS) as AchievementCategory[]).map((c) => (
                  <option key={c} value={c}>
                    {ACHIEVEMENT_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Tier</label>
              <select
                className={fieldClass}
                value={form.tier}
                onChange={(e) => setForm((f) => ({ ...f, tier: e.target.value as AchievementTier }))}
              >
                {(Object.keys(ACHIEVEMENT_TIER_LABELS) as AchievementTier[]).map((t) => (
                  <option key={t} value={t}>
                    {ACHIEVEMENT_TIER_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-4 pb-1">
              <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-ash-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isSecret}
                  onChange={(e) => setForm((f) => ({ ...f, isSecret: e.target.checked }))}
                />
                {t('achievements.editor.secret')}
              </label>
              <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-ash-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
                />
                {t('achievements.editor.enabled')}
              </label>
            </div>
          </div>

          <div>
            <label className={labelClass}>{t('achievements.editor.platforms')}</label>
            <div className="flex flex-wrap gap-2">
              {(['standard', 'walkman', 'nokia', 'global'] as PlayerPlatform[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={form.platforms.includes(p)}
                  // Embutida compatível sempre vale no layout padrão; desmarcar não teria efeito.
                  disabled={p === 'standard' && !form.platforms.includes('global') && isStandardBuiltin(form.id)}
                  onClick={() => togglePlatform(p)}
                  className={`text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-sm ${
                    form.platforms.includes(p)
                      ? 'text-secondary bg-secondary/10'
                      : 'text-ash-500'
                  }`}
                >
                  {PLATFORM_LABELS[p]}
                </button>
              ))}
            </div>
          </div>

          <CampaignBindingPicker
            label={t('achievements.editor.missions')}
            value={form.campaignMode === 'global' ? 'global' : form.campaignIds}
            campaigns={campaigns}
            onChange={(next) =>
              setForm((f) =>
                next === 'global'
                  ? { ...f, campaignMode: 'global', campaignIds: [] }
                  : { ...f, campaignMode: 'list', campaignIds: next }
              )
            }
          />

          <div className="border-t border-border-subtle pt-4 space-y-3">
            <label className={labelClass}>{t('achievements.editor.unlockRule')}</label>
            <select
              className={fieldClass}
              value={form.ruleType}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  ruleType: e.target.value as AchievementRuleSpec['type'],
                }))
              }
            >
              {RULE_TYPES.map((r) => (
                <option key={r.type} value={r.type}>
                  {r.label}
                </option>
              ))}
            </select>

            {(form.ruleType === 'audioTapeCount' ||
              form.ruleType === 'tapeCount' ||
              form.ruleType === 'rapidScan') && (
              <div>
                <label className={labelClass}>{t('achievements.editor.count')}</label>
                <input
                  type="number"
                  min={1}
                  className={fieldClass}
                  value={form.ruleCount}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, ruleCount: Number(e.target.value) || 1 }))
                  }
                />
              </div>
            )}
            {form.ruleType === 'listenTime' && (
              <div>
                <label className={labelClass}>{t('achievements.editor.seconds')}</label>
                <input
                  type="number"
                  min={1}
                  className={fieldClass}
                  value={form.ruleSeconds}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, ruleSeconds: Number(e.target.value) || 1 }))
                  }
                />
              </div>
            )}
            {form.ruleType === 'loreKeyword' && (
              <div>
                <label className={labelClass}>Keyword</label>
                <input
                  className={fieldClass}
                  value={form.ruleKeyword}
                  onChange={(e) => setForm((f) => ({ ...f, ruleKeyword: e.target.value }))}
                />
              </div>
            )}
            {(form.ruleType === 'mechanics' || form.ruleType === 'flag') && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Stat</label>
                  <select
                    className={fieldClass}
                    value={form.ruleStatKey}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        ruleStatKey: e.target.value as keyof PlayerStats,
                      }))
                    }
                  >
                    {STAT_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
                {form.ruleType === 'mechanics' && (
                  <div>
                    <label className={labelClass}>{t('achievements.editor.target')}</label>
                    <input
                      type="number"
                      min={1}
                      className={fieldClass}
                      value={form.ruleTarget}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, ruleTarget: Number(e.target.value) || 1 }))
                      }
                    />
                  </div>
                )}
              </div>
            )}
            {form.ruleType === 'allFlags' && (
              <div className="flex flex-wrap gap-2">
                {STAT_KEYS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => toggleFlagKey(k)}
                    className={`text-[10px] font-mono px-2 py-1 rounded-sm ${
                      form.ruleFlagKeys.includes(k)
                        ? 'text-secondary'
                        : 'text-ash-500'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-border flex gap-3 bg-black/40">
          <button
            type="button"
            disabled={saving}
            onClick={requestClose}
            className="flex-1 px-4 py-3 text-[10px] font-black uppercase tracking-wider text-ash-500 hover:text-bone bg-[#333] rounded-sm"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={saving || !form.id.trim() || !form.title.trim()}
            onClick={() => onSave(form, file)}
            title={t('saveShortcutHint')}
            className="flex-1 px-4 py-3 text-[10px] font-black uppercase tracking-wider bg-primary text-black rounded-sm disabled:opacity-40"
          >
            {saving ? t('common.saving') : t('common.save')}
          </button>
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
}
