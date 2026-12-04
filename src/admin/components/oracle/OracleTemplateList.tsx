import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOverlay } from '../../../lib/overlayStack';
import {
  createBlankOracleTemplate,
  exportTemplateToMarkdown,
  ORACLE_AI_IMPORT_PROMPT,
  ORACLE_PRESET_TEMPLATES,
  type OraclePresetDefinition,
} from '../../../modules/oracle';
import type { OracleTemplate } from '../../../types/oracle';
import type { Campaign } from '../../../data/campaigns';
import { bindingLabels, type CampaignScope } from '../../lib/campaignResources';
import { useAdminScope } from '../../context/AdminScopeContext';
import MIcon from '../MIcon';
import { saveTextFile } from '../../../lib/fileSave';
import { copyText } from '../../../lib/clipboard';

interface OracleTemplateListProps {
  templates: OracleTemplate[];
  campaigns: Campaign[];
  campaignScope: CampaignScope;
  onLaunchSession: (template: OracleTemplate) => void;
  onCreateNew: (template: OracleTemplate) => void;
  onEdit: (template: OracleTemplate) => void;
  onDuplicate: (template: OracleTemplate) => void;
  onDelete: (template: OracleTemplate) => void;
  onImportFile: (file: File) => void;
  onCopyAiPrompt?: () => void;
}

function downloadBlob(filename: string, content: string, mime: string) {
  void saveTextFile(content, filename, mime);
}

export default function OracleTemplateList({
  templates,
  campaigns,
  campaignScope,
  onLaunchSession,
  onCreateNew,
  onEdit,
  onDuplicate,
  onDelete,
  onImportFile,
  onCopyAiPrompt,
}: OracleTemplateListProps) {
  const { t } = useTranslation('admin');
  const { isCoGm } = useAdminScope();
  const fileRef = useRef<HTMLInputElement>(null);
  const [presetPickerOpen, setPresetPickerOpen] = useState(false);
  useOverlay(presetPickerOpen, () => setPresetPickerOpen(false), { id: 'oracle-presets' });

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onImportFile(file);
  };

  const defaultScopeForNew = (): string[] => {
    if (campaignScope !== 'all' && campaignScope !== 'global') return [campaignScope];
    return campaigns[0] ? [campaigns[0].id] : [];
  };

  const handlePickPreset = (preset: OraclePresetDefinition) => {
    setPresetPickerOpen(false);
    onCreateNew(preset.build(defaultScopeForNew()));
  };

  const handleCopyPrompt = async () => {
    try {
      await copyText(ORACLE_AI_IMPORT_PROMPT);
      onCopyAiPrompt?.();
    } catch {
      downloadBlob('oraculo-modelo-ia.md', ORACLE_AI_IMPORT_PROMPT, 'text/markdown;charset=utf-8');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-ash-400 max-w-prose">{t('oracle.templates.lead')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".md,.markdown,.txt,.json,.pdf,application/json,text/markdown,text/plain,application/pdf"
            className="hidden"
            onChange={handleFile}
          />
          <button
            type="button"
            onClick={() => void handleCopyPrompt()}
            className="lmb-btn h-9 px-3"
            title={t('oracle.templates.aiFormatTitle')}
          >
            <MIcon name="auto_awesome" className="text-base" />
            <span>{t('oracle.templates.aiFormat')}</span>
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="lmb-btn h-9 px-3.5"
            title={t('oracle.templates.importTitle')}
          >
            <MIcon name="upload_file" className="text-base" />
            <span>{t('oracle.templates.importAction')}</span>
          </button>
          <button
            type="button"
            onClick={() => setPresetPickerOpen(true)}
            className="lmb-btn h-9 px-3.5"
          >
            <MIcon name="auto_stories" className="text-base" />
            <span>{t('oracle.templates.startFromPreset')}</span>
          </button>
          <button
            type="button"
            onClick={() => onCreateNew(createBlankOracleTemplate(defaultScopeForNew()))}
            className="lmb-btn lmb-btn-primary h-9 px-4"
          >
            <MIcon name="add" className="text-base" />
            <span>{t('oracle.templates.newBlank')}</span>
          </button>
        </div>
      </div>

      {/* Modal de galeria de templates (Convergência Macabra + Em Branco) */}
      {presetPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPresetPickerOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-surface-raised rounded-panel shadow-panel p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display font-bold text-lg text-bone uppercase tracking-wide">
                  {t('oracle.templates.startFromPreset')}
                </h3>
                <p className="text-xs text-ash-400 mt-1">
                  {t('oracle.templates.presetsHint')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPresetPickerOpen(false)}
                className="lmb-btn lmb-btn-ghost lmb-btn-icon h-8 w-8"
                aria-label={t('common.close')}
              >
                <MIcon name="close" className="text-base" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {ORACLE_PRESET_TEMPLATES.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePickPreset(preset)}
                  className="text-left bg-surface-container-low hover:bg-surface-container-high transition-colors rounded-panel p-5 flex flex-col justify-between gap-4 shadow-hairline"
                >
                  <div className="space-y-2">
                    <span className="inline-block text-[10px] font-mono uppercase tracking-wider text-accent">
                      {preset.badge}
                    </span>
                    <h4 className="font-display font-bold text-base text-bone uppercase tracking-wide">
                      {preset.name}
                    </h4>
                    <p className="text-[11px] font-mono text-ash-400">{preset.rpgSystem}</p>
                    <p className="text-[12px] text-ash-300 leading-relaxed">{preset.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-border-subtle text-[11px] font-mono text-ash-400">
                    <span>
                      {t('oracle.templates.presetSummary', {
                      sheets: preset.sheetCount,
                      questions: preset.questionCount,
                      words: preset.wordCount,
                    })}
                    </span>
                    <span className="text-accent font-semibold">{t('oracle.templates.use')}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <section className="space-y-3">
        <h3 className="text-[10px] font-display font-bold uppercase tracking-[0.14em] text-ash-400">
          {t('oracle.templates.workspaceTitle', { count: templates.length })}
        </h3>

        {templates.length === 0 ? (
          <div className="bg-surface-container-low rounded-panel p-10 text-center space-y-4">
            <p className="text-xs text-ash-400 max-w-md mx-auto leading-relaxed">
              {t('oracle.templates.empty')}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setPresetPickerOpen(true)}
                className="lmb-btn lmb-btn-solid h-9 px-4"
              >
                <MIcon name="auto_stories" className="text-base" />
                <span>{t('oracle.templates.startFromPreset')}</span>
              </button>
              <button
                type="button"
                onClick={() => onCreateNew(createBlankOracleTemplate(defaultScopeForNew()))}
                className="lmb-btn h-9 px-4"
              >
                <MIcon name="add" className="text-base" />
                <span>{t('oracle.templates.newBlank')}</span>
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="lmb-btn h-9 px-4"
              >
                <MIcon name="upload_file" className="text-base" />
                <span>{t('oracle.templates.importAction')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map((tpl) => {
              const scopeLabels =
                tpl.campaignIds === 'global'
                  ? [t('scope.bindGlobal')]
                  : bindingLabels(tpl.campaignIds, campaigns);
              const pdfCount =
                tpl.sheets.filter((s) => Boolean(s.attachment) || (s.useSharedDocument && tpl.sharedDocument)).length;
              const isPositional = Boolean(tpl.scoringRules.wordPositionWeights?.length);
              return (
                <div
                  key={tpl.id}
                  className="bg-surface-container-low rounded-panel p-5 flex flex-col justify-between gap-4 shadow-hairline"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-accent">
                        {tpl.codePrefix}
                        {tpl.scoringRules.normalizeScores ? ' · 0–100.0000' : ' · 0.0001'}
                        {isPositional ? ' ' + t('oracle.templates.positional') : ''}
                      </span>
                      <span className="text-[10px] font-mono text-ash-500 truncate max-w-48">
                        {scopeLabels.join(', ') || t('oracle.templates.unscoped')}
                      </span>
                    </div>
                    <h4 className="font-display font-bold text-base text-bone uppercase tracking-wide">
                      {tpl.name}
                    </h4>
                    <p className="text-[11px] font-mono text-ash-400">{tpl.rpgSystem}</p>
                    {tpl.description && (
                      <p className="text-[12px] text-ash-400 line-clamp-2">{tpl.description}</p>
                    )}
                    <div className="text-[11px] font-mono text-ash-500 pt-1">
                      {t('oracle.templates.statSummary', {
                        sheets: tpl.sheets.length,
                        questions: tpl.questions.length,
                        words: tpl.syncWords.length,
                      })}
                      {pdfCount > 0 ? ` · ${pdfCount} PDF` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border-subtle">
                    <div className="flex items-center gap-1">
                      {(!isCoGm || tpl.campaignIds !== 'global') && (
                        <button
                          type="button"
                          onClick={() => onEdit(tpl)}
                          className="lmb-btn h-8 px-2.5"
                          title={t('oracle.templates.edit')}
                        >
                          <MIcon name="edit" className="text-sm" />
                          <span>{t('oracle.templates.edit')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDuplicate(tpl)}
                        className="lmb-btn lmb-btn-ghost lmb-btn-icon h-8 w-8"
                        title={t('oracle.templates.duplicate')}
                        aria-label={t('oracle.templates.duplicate')}
                      >
                        <MIcon name="content_copy" className="text-base" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadBlob(
                            `${tpl.id}.md`,
                            exportTemplateToMarkdown(tpl),
                            'text/markdown;charset=utf-8',
                          )
                        }
                        className="lmb-btn lmb-btn-ghost lmb-btn-icon h-8 w-8"
                        title={t('oracle.templates.exportMd')}
                        aria-label={t('oracle.templates.exportMd')}
                      >
                        <MIcon name="description" className="text-base" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadBlob(
                            `${tpl.id}.json`,
                            JSON.stringify(tpl, null, 2),
                            'application/json;charset=utf-8',
                          )
                        }
                        className="lmb-btn lmb-btn-ghost lmb-btn-icon h-8 w-8"
                        title={t('oracle.templates.exportJson')}
                        aria-label={t('oracle.templates.exportJson')}
                      >
                        <MIcon name="download" className="text-base" />
                      </button>
                      {(!isCoGm || tpl.campaignIds !== 'global') && (
                        <button
                          type="button"
                          onClick={() => onDelete(tpl)}
                          className="lmb-btn lmb-btn-ghost lmb-btn-icon h-8 w-8 text-red-400 hover:text-red-300"
                          title={t('oracle.templates.delete')}
                          aria-label={t('oracle.templates.delete')}
                        >
                          <MIcon name="delete" className="text-base" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onLaunchSession(tpl)}
                      className="lmb-btn lmb-btn-primary h-8 px-3.5"
                    >
                      <MIcon name="play_arrow" className="text-sm" />
                      <span>{t('oracle.templates.launchSession')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
