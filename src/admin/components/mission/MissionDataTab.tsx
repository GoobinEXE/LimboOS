import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizeDevice, type Campaign } from '../../../data/campaigns';
import { MediaAsset } from '../../../types/media';
import MediaSelectorModal from '../MediaSelectorModal';
import MIcon from '../MIcon';
import { previewFromImage } from '../assets/previews';
import { useAssetLightbox } from '../assets/AssetLightbox';
import { useSaveShortcut } from '../../hooks/useSaveShortcut';

interface MissionDataTabProps {
  campaign: Partial<Campaign>;
  isNew: boolean;
  onChange: (campaign: Partial<Campaign>) => void;
  onSave: (e: React.FormEvent) => void;
  /** Descarta o rascunho (na criação, também volta à lista). */
  onDiscard: () => void;
  discardLabel: string;
  discardDisabled?: boolean;
  saving?: boolean;
}

export default function MissionDataTab({
  campaign,
  isNew,
  onChange,
  onSave,
  onDiscard,
  discardLabel,
  discardDisabled = false,
  saving = false,
}: MissionDataTabProps) {
  const { t } = useTranslation('admin');
  const [isMediaSelectorOpen, setIsMediaSelectorOpen] = useState(false);
  const { openAsset, lightbox } = useAssetLightbox();
  const formRef = useRef<HTMLFormElement>(null);
  // ⌘S e ⌘Enter: requestSubmit valida o formulário e ignora enquanto salva
  useSaveShortcut(true, () => {
    if (!saving) formRef.current?.requestSubmit();
  });

  const handleMediaSelect = (asset: MediaAsset) => {
    onChange({ ...campaign, imageUrl: asset.url });
  };

  return (
    <>
      {lightbox}
      <MediaSelectorModal
        isOpen={isMediaSelectorOpen}
        onClose={() => setIsMediaSelectorOpen(false)}
        onSelect={handleMediaSelect}
        title={t('missions.data.selectCover')}
        allowedTypes={['image']}
      />

      <form ref={formRef} onSubmit={onSave} className="space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="space-y-6">
            <div className="group">
              <label className="block text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] mb-2 group-focus-within:text-primary transition-colors">
                {t('missions.data.slug')}
              </label>
              <input
                type="text"
                value={campaign.id || ''}
                onChange={(e) => onChange({ ...campaign, id: e.target.value })}
                className="w-full bg-surface-container-lowest border-none text-bone px-4 py-4 text-[11px] font-mono outline-none rounded-sm uppercase shadow-inner"
                placeholder={t('missions.data.slugPlaceholder')}
                required
                disabled={!isNew}
              />
              <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
            </div>
            <div className="group">
              <label className="block text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] mb-2 group-focus-within:text-primary transition-colors">
                {t('missions.data.name')}
              </label>
              <input
                type="text"
                value={campaign.name || ''}
                onChange={(e) => onChange({ ...campaign, name: e.target.value })}
                className="w-full bg-surface-container-lowest border-none text-bone px-4 py-4 text-[11px] font-display font-bold outline-none rounded-sm uppercase shadow-inner"
                required
              />
              <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
            </div>
            <div className="group">
              <label className="block text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] mb-2 group-focus-within:text-primary transition-colors">
                {t('missions.data.rpgSystem')}
              </label>
              <input
                type="text"
                value={campaign.rpgSystem || ''}
                onChange={(e) => onChange({ ...campaign, rpgSystem: e.target.value })}
                className="w-full bg-surface-container-lowest border-none text-bone px-4 py-4 text-[11px] font-display font-bold outline-none rounded-sm uppercase shadow-inner"
              />
              <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="group">
                <label className="block text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] mb-2 group-focus-within:text-primary transition-colors">
                  {t('missions.data.year')}
                </label>
                <input
                  type="text"
                  value={campaign.year || ''}
                  onChange={(e) => onChange({ ...campaign, year: e.target.value })}
                  className="w-full bg-surface-container-lowest border-none text-bone px-4 py-4 text-[11px] font-display font-bold outline-none rounded-sm uppercase shadow-inner"
                />
                <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
              </div>
              <div className="group">
                <label className="block text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] mb-2 group-focus-within:text-primary transition-colors">
                  {t('logs.type.auth')}
                </label>
                <select
                  value={campaign.status || 'Ativa'}
                  onChange={(e) =>
                    onChange({ ...campaign, status: e.target.value as Campaign['status'] })
                  }
                  className="w-full bg-surface-container-lowest border-none text-primary text-[10px] font-display font-bold px-4 py-4 outline-none rounded-sm uppercase cursor-pointer shadow-inner appearance-none"
                >
                  <option value="Ativa">{t('missions.status.active')}</option>
                  <option value="Arquivada">{t('missions.status.archived')}</option>
                  <option value="Bloqueada">{t('missions.status.blocked')}</option>
                </select>
                <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
              </div>
            </div>
            <div className="group">
              <label className="block text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] mb-2 group-focus-within:text-primary transition-colors">
                {t('missions.data.playerType')}
              </label>
              <select
                value={normalizeDevice(campaign.playerType)}
                onChange={(e) =>
                  onChange({ ...campaign, playerType: e.target.value as Campaign['playerType'] })
                }
                className="w-full bg-surface-container-lowest border-none text-primary text-[10px] font-display font-bold px-4 py-4 outline-none rounded-sm uppercase cursor-pointer shadow-inner appearance-none"
              >
                <option value="standard">{t('missions.data.standard')}</option>
                <option value="walkman">{t('missions.data.walkman')}</option>
                <option value="nokia">{t('missions.data.nokia')}</option>
              </select>
              <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
            </div>
          </div>

          <div className="space-y-6">
            <div className="group">
              <label className="block text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] mb-2 group-focus-within:text-primary transition-colors">
                {t('missions.data.description')}
              </label>
              <textarea
                value={campaign.description || ''}
                onChange={(e) => onChange({ ...campaign, description: e.target.value })}
                className="w-full h-28 bg-surface-container-lowest border-none text-bone px-4 py-4 text-[11px] font-sans outline-none resize-none rounded-sm shadow-inner leading-relaxed"
              />
              <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
            </div>
            <div className="group">
              <label className="block text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] mb-2 group-focus-within:text-primary transition-colors">
                {t('missions.data.location')}
              </label>
              <input
                type="text"
                value={campaign.location || ''}
                onChange={(e) => onChange({ ...campaign, location: e.target.value })}
                className="w-full bg-surface-container-lowest border-none text-bone px-4 py-4 text-[11px] font-display font-bold outline-none rounded-sm uppercase shadow-inner"
              />
              <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
            </div>
            <div className="group">
              <label className="block text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.1em] mb-2 group-focus-within:text-primary transition-colors">
                {t('missions.data.cover')}
              </label>

              {campaign.imageUrl && (
                <div className="relative mb-4 rounded-sm overflow-hidden group/preview bg-accent-10">
                  <button
                    type="button"
                    onClick={() =>
                      openAsset(
                        [
                          previewFromImage({
                            id: 'mission-cover',
                            title: campaign.name || t('missions.data.cover'),
                            url: campaign.imageUrl!,
                            typeLabel: t('missions.data.cover'),
                            icon: 'image',
                          }),
                        ],
                        'mission-cover'
                      )
                    }
                    aria-label={t('assetsE.enlargeNamed', { title: t('missions.data.cover') })}
                    className="block w-full cursor-zoom-in"
                  >
                  <img
                    src={campaign.imageUrl}
                    alt={t('missions.data.coverAlt')}
                    className="w-full h-32 object-cover opacity-60 group-hover/preview:opacity-80 transition-opacity"
                    onError={(e) => {
                      e.currentTarget.src =
                        'https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=800&auto=format&fit=crop';
                    }}
                  />
                  </button>
                  <div className="absolute inset-0 bg-linear-to-t from-black/60 to-transparent pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => onChange({ ...campaign, imageUrl: '' })}
                    className="absolute top-2 right-2 w-7 h-7 bg-black/70 rounded-sm flex items-center justify-center text-red-500/70 hover:text-red-500 transition hover:bg-red-500/10"
                  >
                    <MIcon name="close" className="text-sm" />
                  </button>
                  <p className="absolute bottom-2 left-3 pointer-events-none text-[10px] font-display font-bold text-bone/50 uppercase tracking-wider">
                    {t('missions.data.coverActive')}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setIsMediaSelectorOpen(true)}
                className="w-full bg-surface-container-lowest/50 hover:bg-primary/5 rounded-sm py-8 flex flex-col items-center gap-2 transition group/upload cursor-pointer"
              >
                <MIcon name="perm_media" className="text-3xl text-ash-500 group-hover/upload:text-primary/60 transition-colors" />
                <span className="text-[10px] font-display font-bold text-ash-500 group-hover/upload:text-primary/50 uppercase tracking-wider transition-colors">
                  {t('missions.data.coverSelect')}
                </span>
              </button>

              <div className="flex items-center gap-3 mt-3">
                <div className="h-px flex-1 bg-white/5" />
                <span className="text-[10px] font-display font-bold text-ash-700 uppercase tracking-wider">
                  {t('missions.data.coverUrl')}
                </span>
                <div className="h-px flex-1 bg-white/5" />
              </div>
              <input
                type="text"
                value={campaign.imageUrl || ''}
                onChange={(e) => onChange({ ...campaign, imageUrl: e.target.value })}
                className="w-full bg-surface-container-lowest border-none text-bone px-4 py-3 text-[11px] font-mono outline-none rounded-sm shadow-inner mt-2"
                placeholder="https://..."
              />
              <div className="h-0.5 w-full bg-primary scale-x-0 origin-left transition-transform duration-(--duration-base) ease-limbo group-focus-within:scale-x-100" />
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row justify-end gap-4 pt-8 border-t border-border-subtle">
          <button
            type="button"
            onClick={onDiscard}
            disabled={discardDisabled || saving}
            className="px-8 py-4 text-[10px] font-display font-bold text-ash-500 hover:text-bone uppercase tracking-[0.12em] transition disabled:opacity-40 disabled:hover:text-ash-500"
          >
            {discardLabel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="bg-primary hover:bg-primary-container text-black px-12 py-4 rounded-sm font-display font-bold text-[11px] tracking-wider uppercase transition active:translate-y-px glow-orange shadow-lg flex items-center justify-center gap-3 disabled:opacity-50"
          >
            <MIcon name="save" className="text-base" />
            {saving ? t('common.savingDots') : t('missions.data.save')}
          </button>
        </div>
      </form>
    </>
  );
}
