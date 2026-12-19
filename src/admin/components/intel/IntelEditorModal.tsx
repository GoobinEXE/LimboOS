import React, { RefObject, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VideoFormat } from '../../../types/intel';
import type { Campaign } from '../../../data/campaigns';
import OverlayPortal from '../OverlayPortal';
import {
  TYPE_OPTIONS,
  LEVEL_OPTIONS,
  CATEGORY_OPTIONS,
  slugifyIntelId,
  type IntelFormData,
} from './intelFormUtils';
import type { IntelItem } from '../../../types/intel';
import MIcon from '../MIcon';
import IntelPlayerPreview from './IntelPlayerPreview';
import { previewFromIntel } from '../assets/previews';
import { DOCUMENT_ACCEPT, IMAGE_ACCEPT } from '../../../lib/uploadPrep';
import { isPdfUrl } from '../../../lib/pdfUrl';
import AssetThumb from '../assets/AssetThumb';
import { useAssetLightbox } from '../assets/AssetLightbox';
import { useSaveShortcut } from '../../hooks/useSaveShortcut';

const SELECT_CLASS =
  'w-full bg-surface-container-lowest py-4 px-4 text-bone font-display font-bold text-sm tracking-wider outline-none uppercase cursor-pointer appearance-none transition rounded-sm focus:bg-accent-10';

const INPUT_CLASS =
  'w-full bg-surface-container-lowest py-4 px-4 text-bone outline-none transition rounded-sm focus:bg-accent-10';

interface IntelEditorModalProps {
  open: boolean;
  editingItem: IntelItem | null;
  formData: IntelFormData;
  campaigns: Campaign[];
  youtubeInput: string;
  mediaUploading: boolean;
  /** O texto veio de um arquivo cujas imagens ou notas ficaram de fora. */
  partialText?: boolean;
  /** Gravando: ⌘S/⌘Enter e o botão ficam inertes. */
  saving?: boolean;
  mediaFileInputRef: RefObject<HTMLInputElement | null>;
  videoFileInputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
  onSave: () => void;
  onUpdateField: (field: string, value: unknown) => void;
  onUpdateMeta: (field: string, value: unknown) => void;
  onYoutubeInput: (v: string) => void;
  onApplyYoutube: () => void;
  onMediaUpload: (files: FileList | null) => void;
  onOpenLibrary: () => void;
}

export default function IntelEditorModal({
  open,
  editingItem,
  formData,
  campaigns,
  youtubeInput,
  mediaUploading,
  partialText = false,
  saving = false,
  mediaFileInputRef,
  videoFileInputRef,
  onClose,
  onSave,
  onUpdateField,
  onUpdateMeta,
  onYoutubeInput,
  onApplyYoutube,
  onMediaUpload,
  onOpenLibrary,
}: IntelEditorModalProps) {
  const { t } = useTranslation('admin');
  const [previewOpen, setPreviewOpen] = useState(false);
  React.useEffect(() => {
    if (!open) setPreviewOpen(false);
  }, [open]);
  const { openAsset, lightbox } = useAssetLightbox();
  const isNew = !editingItem;
  const activeCampaigns = campaigns.filter((c) => c.status !== 'Arquivada');
  // M05: ⌘S e ⌘Enter salvam; com dois modais empilhados só o do topo responde.
  useSaveShortcut(open && !saving && !mediaUploading, onSave);
  const documentInputRef = useRef<HTMLInputElement>(null);
  /** Prévia do rascunho: vale o que está no formulário, ainda não salvo. */
  const draftRow = () => {
    const draftPreview = previewFromIntel({
      ...formData,
      title: formData.title.trim() || formData.id || t('intel.editor.untitled'),
    } as IntelItem);
    return (
      <div className="flex items-center gap-3">
        <AssetThumb
          preview={draftPreview}
          size="md"
          onOpen={() => openAsset([draftPreview], draftPreview.id)}
        />
        <p className="text-[11px] text-ash-400 truncate min-w-0">
          {draftPreview.title}
          <span className="block font-mono text-[10px] text-ash-500 uppercase">
            {draftPreview.typeLabel}
          </span>
        </p>
      </div>
    );
  };
  const needsMedia = formData.type === 'AUDIO' || formData.type === 'VISUAL' || formData.type === 'VIDEO';

  return (
    <OverlayPortal open={open} onClose={onClose}>
      {open && (
        <div className="fixed inset-0 z-100 flex items-center justify-center bg-surface-scrim p-4 animate-fade-in" role="dialog" aria-modal="true">
          <div className="bg-surface-container-low w-full max-w-2xl rounded-sm shadow-panel flex flex-col max-h-[90dvh] relative">
            {lightbox}
            {previewOpen && (
              <IntelPlayerPreview draft={formData} onClose={() => setPreviewOpen(false)} />
            )}
            <div className="absolute -top-3 left-6 bg-primary px-2 py-0.5 text-[10px] font-display font-bold text-black tracking-wider uppercase">
              {editingItem ? t('intel.editor.tagEdit') : t('intel.editor.tagNew')}
            </div>

            <div className="p-4 sm:p-8 border-b border-border-subtle flex justify-between items-center bg-black/40">
              <div className="mt-2">
                <h3 className="font-display font-bold text-lg sm:text-2xl text-bone uppercase tracking-tighter">
                  {editingItem ? t('intel.editor.leadEdit') : t('intel.editor.leadNew')}{' '}
                  <span className="text-primary">{t('intel.editor.properties')}</span>
                </h3>
                <p className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-wider mt-1">
                  {editingItem
                    ? t('intel.editor.accessPoint', { id: editingItem.id })
                    : t('intel.editor.newHint')}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-3 text-ash-500 hover:text-bone transition rounded-sm"
              ><MIcon name="close" /></button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-6 sm:p-8 sm:space-y-8 custom-scrollbar">
              {/* 1. Essenciais */}
              <Field label={t('intel.editor.title')}>
                <input
                  value={formData.title}
                  onChange={(e) => onUpdateField('title', e.target.value)}
                  className={`${INPUT_CLASS} font-display font-bold text-sm tracking-wider uppercase`}
                  placeholder={t('intel.editor.titlePlaceholder')}
                  autoFocus={isNew && !formData.mediaUrl}
                />
              </Field>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Field label={t('intel.editor.campaign')}>
                  <div className="relative">
                    <select
                      value={formData.campaignId || ''}
                      onChange={(e) =>
                        onUpdateField('campaignId', e.target.value || undefined)
                      }
                      className={SELECT_CLASS}
                    >
                      <option value="">{t('intel.editor.noCampaign')}</option>
                      {activeCampaigns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.status === 'Bloqueada' ? ' ' + t('intel.editor.blockedSuffix') : ''}
                        </option>
                      ))}
                    </select>
                    <MIcon name="expand_more" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ash-500 text-base" />
                  </div>
                  {formData.campaignId && (
                    <p className="mt-1.5 text-[10px] font-mono text-ash-500 truncate">
                      id: {formData.campaignId}
                    </p>
                  )}
                </Field>

                <Field label={t('intel.editor.idLabel')}>
                  <div className="flex gap-2">
                    <input
                      value={formData.id}
                      onChange={(e) => onUpdateField('id', e.target.value)}
                      disabled={!!editingItem}
                      className={`${INPUT_CLASS} font-mono text-sm tracking-wider disabled:opacity-20 uppercase flex-1`}
                      placeholder="intel_nome_do_item"
                    />
                    {isNew && (
                      <button
                        type="button"
                        title={t('intel.editor.generateId')}
                        disabled={!formData.title.trim()}
                        onClick={() => onUpdateField('id', slugifyIntelId(formData.title))}
                        className="shrink-0 px-3 bg-black/30 text-ash-400 hover:text-primary transition rounded-sm disabled:opacity-30 hover:bg-accent-10"
                      >
                        <MIcon name="auto_fix" className="text-base" />
                      </button>
                    )}
                  </div>
                </Field>
              </div>

              {/* 2. Tipo e nível */}
              <div className="space-y-3">
                <label className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] block">
                  {t('intel.editor.typeLabel')}
                </label>
                <div className="flex flex-wrap gap-2">
                  {TYPE_OPTIONS.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => onUpdateField('type', t.value)}
                      className={`flex-1 min-w-[4.5rem] py-3.5 text-[10px] font-display font-bold uppercase tracking-wider transition flex items-center justify-center gap-2 rounded-sm ${
                        formData.type === t.value
                          ? 'bg-primary/10 text-primary'
                          : 'bg-black/20 text-ash-500'
                      }`}
                    >
                      <MIcon name={t.icon} className="text-base" />
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <label className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] block">
                  {t('intel.editor.levelLabel')}
                </label>
                <div className="flex flex-wrap gap-2">
                  {LEVEL_OPTIONS.map((l) => (
                    <button
                      key={l.value}
                      type="button"
                      onClick={() => onUpdateField('level', l.value)}
                      className={`flex-1 py-3.5 text-[10px] font-display font-bold uppercase tracking-wider transition rounded-sm ${
                        formData.level === l.value
                          ? 'bg-primary/10 text-primary'
                          : 'bg-black/20 text-ash-500'
                      }`}
                    >
                      <span className="block text-[10px] opacity-50 mb-0.5">N{l.value}</span>
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              <Field label={t('intel.editor.summary')}>
                <textarea
                  value={formData.description}
                  onChange={(e) => onUpdateField('description', e.target.value)}
                  rows={2}
                  className={`${INPUT_CLASS} font-sans text-sm resize-none`}
                  placeholder={t('intel.editor.summaryPlaceholder')}
                />
              </Field>

              {formData.type === 'TEXT' && (
                <div className="space-y-3">
                  <Field label={t('intel.editor.bodyLabel')}>
                    <textarea
                      value={formData.textContent || ''}
                      onChange={(e) => onUpdateField('textContent', e.target.value)}
                      rows={8}
                      className={`${INPUT_CLASS} text-primary font-mono text-sm resize-none`}
                      placeholder={t('intel.editor.textPlaceholder')}
                    />
                  </Field>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <input
                      ref={documentInputRef}
                      type="file"
                      accept={DOCUMENT_ACCEPT}
                      className="hidden"
                      onChange={(e) => {
                        onMediaUpload(e.target.files);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={mediaUploading}
                      onClick={() => documentInputRef.current?.click()}
                      className="lmb-btn lmb-btn-ghost min-h-11"
                    >
                      <MIcon name="upload_file" className="text-base" />
                      {mediaUploading ? t('intel.editor.uploading') : t('intel.editor.importDocument')}
                    </button>
                    {partialText && (
                      <p role="status" className="min-w-0 flex-1 basis-60 text-[11px] leading-snug text-ash-400">
                        {t('media.queue.partialText')}
                      </p>
                    )}
                  </div>
                  {isPdfUrl(formData.mediaUrl) && draftRow()}
                </div>
              )}

              {/* 3. Mídia — unificado com criação */}
              {needsMedia && (
                <div className="space-y-4 bg-primary/5 p-5 rounded-sm">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[10px] font-display font-bold text-primary/80 uppercase tracking-[0.1em]">
                      {t('intel.editor.media')}{' '}
                      {formData.type === 'AUDIO'
                        ? t('intel.type.audio')
                        : formData.type === 'VIDEO'
                          ? t('intel.type.video')
                          : t('intel.editor.image')}
                    </p>
                    {formData.mediaUrl && (
                      <span className="text-[10px] font-mono text-phosphor-400/80 uppercase tracking-wider">
                        {t('intel.editor.fileLinked')}
                      </span>
                    )}
                  </div>

                  <input
                    ref={mediaFileInputRef}
                    type="file"
                    accept={formData.type === 'AUDIO' ? 'audio/*' : IMAGE_ACCEPT}
                    className="hidden"
                    onChange={(e) => onMediaUpload(e.target.files)}
                  />
                  <input
                    ref={videoFileInputRef}
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => onMediaUpload(e.target.files)}
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={mediaUploading}
                      onClick={() =>
                        (formData.type === 'VIDEO'
                          ? videoFileInputRef
                          : mediaFileInputRef
                        ).current?.click()
                      }
                      className="py-4 bg-primary/10 text-primary hover:bg-primary hover:text-black transition rounded-sm flex items-center justify-center gap-2 font-display font-bold text-[10px] uppercase tracking-wider disabled:opacity-40"
                    >
                      <MIcon name="upload_file" className="text-base" />
                      {mediaUploading
                        ? t('intel.editor.uploading')
                        : formData.mediaUrl
                          ? t('intel.editor.replaceFile')
                          : t('intel.editor.uploadFile')}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenLibrary}
                      className="py-4 bg-black/30 text-ash-400 hover:text-bone transition rounded-sm flex items-center justify-center gap-2 font-display font-bold text-[10px] uppercase tracking-wider"
                    >
                      <MIcon name="perm_media" className="text-base" />
                      {t('media.title')}
                    </button>
                  </div>

                  {formData.type === 'VIDEO' && (
                    <div className="flex gap-2">
                      <input
                        value={youtubeInput}
                        onChange={(e) => onYoutubeInput(e.target.value)}
                        className={`${INPUT_CLASS} flex-1 font-mono text-xs py-3`}
                        placeholder="https://youtube.com/watch?v=..."
                      />
                      <button
                        type="button"
                        onClick={onApplyYoutube}
                        className="px-4 bg-red-500/10 text-red-400 hover:bg-red-500 hover:text-bone transition rounded-sm font-display font-bold text-[10px] uppercase tracking-wider shrink-0"
                      >
                        YouTube
                      </button>
                    </div>
                  )}

                  <input
                    value={formData.mediaUrl || ''}
                    onChange={(e) => onUpdateField('mediaUrl', e.target.value)}
                    className={`${INPUT_CLASS} font-mono text-sm`}
                    placeholder={t('intel.editor.urlPlaceholder')}
                  />

                  {formData.mediaUrl && draftRow()}

                  {formData.mediaUrl && formData.type === 'VIDEO' && (
                    <>
                      <div className="text-[10px] font-mono text-ash-500 truncate pt-1 border-t border-border-subtle">
                        {formData.metadata?.videoSource === 'youtube' ? (
                          <span className="text-red-400/80">[YOUTUBE]</span>
                        ) : (
                          <span className="text-primary/80">[UPLOAD]</span>
                        )}{' '}
                        {formData.mediaUrl}
                      </div>
                      {formData.metadata?.videoSource !== 'youtube' && (
                        <div className="aspect-video bg-black overflow-hidden max-h-48">
                          <video
                            src={formData.mediaUrl}
                            controls
                            className="w-full h-full object-contain"
                            preload="metadata"
                          />
                        </div>
                      )}
                      {formData.metadata?.youtubeId && (
                        <div className="aspect-video bg-black overflow-hidden max-h-48">
                          <iframe
                            src={`https://www.youtube.com/embed/${formData.metadata.youtubeId}`}
                            title={t('intel.editor.youtubePreview')}
                            className="w-full h-full"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* 4. Metadados */}
              <div className="border-t border-border-subtle pt-8">
                <p className="text-[10px] font-display font-bold text-ash-400 uppercase tracking-[0.12em] mb-6">
                  {t('intel.editor.systemMetadata')}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <MetaField label={t('intel.editor.npc')}>
                    <input
                      value={formData.metadata?.npc || ''}
                      onChange={(e) => onUpdateMeta('npc', e.target.value)}
                      className={`${INPUT_CLASS} font-display font-bold text-[10px] py-3 px-3`}
                      placeholder={t('intel.editor.npcPlaceholder')}
                    />
                  </MetaField>
                  <MetaField label={t('intel.editor.author')}>
                    <input
                      value={formData.metadata?.artist || ''}
                      onChange={(e) => onUpdateMeta('artist', e.target.value)}
                      className={`${INPUT_CLASS} font-display font-bold text-[10px] py-3 px-3`}
                      placeholder={t('intel.editor.authorPlaceholder')}
                    />
                  </MetaField>
                  <MetaField label={t('intel.editor.chapter')}>
                    <input
                      value={formData.metadata?.chapter || ''}
                      onChange={(e) => onUpdateMeta('chapter', e.target.value)}
                      className={`${INPUT_CLASS} font-display font-bold text-[10px] py-3 px-3`}
                      placeholder={t('intel.editor.chapterPlaceholder')}
                    />
                  </MetaField>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
                  {formData.type === 'AUDIO' && (
                    <MetaField label={t('intel.editor.duration')}>
                      <input
                        type="number"
                        value={formData.metadata?.duration || ''}
                        onChange={(e) => onUpdateMeta('duration', parseInt(e.target.value) || 0)}
                        className={`${INPUT_CLASS} font-mono font-bold text-[10px] py-3 px-3`}
                        placeholder="0"
                      />
                    </MetaField>
                  )}
                  {formData.type === 'VIDEO' && (
                    <>
                      <MetaField label={t('intel.editor.format')}>
                        <select
                          value={formData.metadata?.videoFormat || 'VHS'}
                          onChange={(e) =>
                            onUpdateMeta('videoFormat', e.target.value as VideoFormat)
                          }
                          className={`${SELECT_CLASS} text-primary text-[10px] py-3 px-3`}
                        >
                          <option value="VHS">{t('intel.editor.vhs')}</option>
                          <option value="DVD">{t('intel.editor.dvd')}</option>
                        </select>
                      </MetaField>
                      <MetaField label={t('intel.editor.duration')}>
                        <input
                          type="number"
                          value={formData.metadata?.duration || ''}
                          onChange={(e) =>
                            onUpdateMeta('duration', parseInt(e.target.value) || 0)
                          }
                          className={`${INPUT_CLASS} font-mono font-bold text-[10px] py-3 px-3`}
                          placeholder="0"
                        />
                      </MetaField>
                    </>
                  )}
                  {formData.type === 'VISUAL' && (
                    <MetaField label={t('intel.editor.visualCategory')}>
                      <select
                        value={formData.metadata?.visualCategory || ''}
                        onChange={(e) =>
                          onUpdateMeta('visualCategory', e.target.value || undefined)
                        }
                        className={`${SELECT_CLASS} text-primary text-[10px] py-3 px-3`}
                      >
                        <option value="">{t('intel.editor.selectCategory')}</option>
                        {CATEGORY_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {t(`intel.editor.category.${c}`)}
                          </option>
                        ))}
                      </select>
                    </MetaField>
                  )}
                  <div className="flex items-center gap-4 pt-4 md:pt-6">
                    <label className="flex items-center gap-4 cursor-pointer group">
                      <div className="relative">
                        <input
                          type="checkbox"
                          checked={formData.metadata?.isSecret || false}
                          onChange={(e) => onUpdateMeta('isSecret', e.target.checked)}
                          className="peer hidden"
                        />
                        <div className="w-6 h-6 bg-black/20 rounded-sm peer-checked:bg-primary transition flex items-center justify-center">
                          <MIcon name="check" className="text-black text-sm font-black opacity-0 peer-checked:opacity-100" />
                        </div>
                      </div>
                      <span className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-wider group-hover:text-primary">
                        {t('intel.editor.secretSignal')}
                      </span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-3 sm:p-8 border-t border-border-subtle flex flex-wrap sm:flex-nowrap justify-between sm:justify-end gap-x-2 sm:gap-4 bg-black/40">
              <button
                type="button"
                onClick={onClose}
                className="px-3 sm:px-8 py-4 text-[10px] font-display font-bold text-ash-500 hover:text-bone uppercase tracking-[0.12em]"
              >
                {t('intel.editor.abort')}
              </button>
              <button
                type="button"
                onClick={() => setPreviewOpen((v) => !v)}
                aria-pressed={previewOpen}
                className="px-3 sm:px-6 py-4 text-[10px] font-display font-bold text-ash-400 hover:text-primary uppercase tracking-[0.12em] flex items-center justify-center gap-2 sm:mr-auto"
              >
                <MIcon name="visibility" className="text-base" />
                {t('intel.editor.previewAsPlayer', { defaultValue: 'Ver como jogador' })}
              </button>
              <button
                type="button"
                onClick={onSave}
                disabled={saving}
                title={t('intel.editor.saveShortcutHint', { defaultValue: '⌘S ou ⌘Enter' })}
                className="bg-primary hover:bg-primary-container text-black w-full sm:w-auto px-12 py-4 rounded-sm font-display font-bold text-[11px] tracking-wider uppercase transition active:translate-y-px glow-orange shadow-lg flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <MIcon name={editingItem ? 'sync' : 'save'} className="text-base" />
                {editingItem ? t('intel.editor.submitEdit') : t('intel.editor.submitNew')}
              </button>
            </div>
          </div>
        </div>
      )}
    </OverlayPortal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="group">
      <label className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] mb-2 block group-focus-within:text-primary transition-colors">
        {label}
      </label>
      {children}
      <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
    </div>
  );
}

function MetaField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="group">
      <label className="text-[10px] font-display font-bold text-ash-500 uppercase block mb-2 tracking-wider group-focus-within:text-primary">
        {label}
      </label>
      {children}
      <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
    </div>
  );
}
