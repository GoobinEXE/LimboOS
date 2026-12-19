import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Campaign } from '../../data/campaigns';
import type { NpcContact } from '../../types/npcSms';
import CampaignBindingPicker from './CampaignBindingPicker';
import MIcon from './MIcon';
import { IMAGE_ACCEPT } from '../../lib/uploadPrep';
import { useImagePick } from '../hooks/useImagePick';
import { previewFromImage } from './assets/previews';
import { useAssetLightbox } from './assets/AssetLightbox';
import OverlayPortal from './OverlayPortal';
import { NpcContactPreview } from './intel/IntelPlayerPreview';

export const npcFieldClass =
  'w-full bg-black/50 text-[11px] font-bold uppercase px-3 py-2.5 text-bone outline-none rounded-sm';
export const npcLabelClass = 'text-[10px] font-black uppercase tracking-wider text-ash-500 mb-1.5 block';

const fieldClass = npcFieldClass;
const labelClass = npcLabelClass;

interface NpcContactEditorModalProps {
  contact: NpcContact;
  isEdit: boolean;
  saving: boolean;
  uploadProgress: number | null;
  avatarFile: File | null;
  campaigns: Campaign[];
  onChange: (contact: NpcContact) => void;
  onAvatarFile: (file: File | null) => void;
  onClose: () => void;
  onSave: () => void;
}

/** Formulário do contato de NPC (catálogo em Conteúdo e página da missão). */
export default function NpcContactEditorModal({
  contact,
  isEdit,
  saving,
  uploadProgress,
  avatarFile,
  campaigns,
  onChange,
  onAvatarFile,
  onClose,
  onSave,
}: NpcContactEditorModalProps) {
  const { t } = useTranslation('admin');
  const { openAsset, lightbox } = useAssetLightbox();
  const [previewOpen, setPreviewOpen] = useState(false);
  const avatarPick = useImagePick(onAvatarFile);
  // Uma URL por arquivo escolhido, revogada ao trocar e ao desmontar.
  const [avatarObjectUrl, setAvatarObjectUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!avatarFile) {
      setAvatarObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(avatarFile);
    setAvatarObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);
  const avatarSrc = avatarFile ? avatarObjectUrl : contact.avatarUrl;

  return (
    <OverlayPortal open onClose={onClose}>
    {lightbox}
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-surface-scrim p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="bg-seam w-full max-w-lg rounded-card shadow-panel relative">
        {previewOpen && <NpcContactPreview contact={contact} onClose={() => setPreviewOpen(false)} />}
        <div className="px-6 py-4 border-b border-border flex justify-between items-center bg-black/40">
          <h3 className="text-xs font-black uppercase tracking-[0.1em] text-bone">
            {isEdit ? t('npcSms.editContact') : t('npcSms.createContact')}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen((v) => !v)}
              aria-pressed={previewOpen}
              title={t('intel.editor.previewAsPlayer', { defaultValue: 'Ver como jogador' })}
              className="text-ash-500 hover:text-primary"
            ><MIcon name="visibility" /></button>
            <button type="button" onClick={() => !saving && onClose()} className=" text-ash-500"><MIcon name="close" /></button>
          </div>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex gap-4">
            <div className="shrink-0 space-y-2">
              <div className="w-16 h-16 rounded-lg overflow-hidden bg-black flex items-center justify-center">
                {avatarSrc ? (
                  <button
                    type="button"
                    onClick={() => {
                      // Mostra o arquivo escolhido no formulário, ainda não salvo.
                      const url = avatarSrc!;
                      openAsset(
                        [previewFromImage({ id: 'npc-avatar', title: contact.name || t('npcSms.avatar'), url, typeLabel: t('npcSms.avatar'), icon: 'person' })],
                        'npc-avatar'
                      );
                    }}
                    aria-label={t('assetsE.enlargeNamed', { title: t('npcSms.avatar') })}
                    className="block w-full h-full cursor-zoom-in"
                  >
                    <img
                      src={avatarSrc}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </button>
                ) : (
                  <MIcon name="person" className="text-ash-500" />
                )}
              </div>
              <label className="block cursor-pointer text-[10px] font-black uppercase tracking-wider text-secondary px-2 py-1.5 text-center rounded-sm">
                {avatarPick.converting ? t('media.queue.converting') : t('npcSms.avatar')}
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  className="hidden"
                  disabled={avatarPick.converting}
                  onChange={avatarPick.onChange}
                />
              </label>
              {uploadProgress != null && (
                <p className="text-[10px] text-ash-500 font-mono">{Math.round(uploadProgress)}%</p>
              )}
            </div>
            <div className="flex-1 space-y-3">
              <div>
                <label className={labelClass}>ID</label>
                <input
                  className={fieldClass}
                  disabled={isEdit}
                  value={contact.id}
                  placeholder="NIL_ECHO"
                  onChange={(e) => onChange({ ...contact, id: e.target.value })}
                />
              </div>
              <div>
                <label className={labelClass}>{t('npcSms.name')}</label>
                <input
                  className={fieldClass}
                  value={contact.name}
                  onChange={(e) => onChange({ ...contact, name: e.target.value })}
                />
              </div>
              <div>
                <label className={labelClass}>{t('npcSms.number')}</label>
                <input
                  className={fieldClass}
                  value={contact.number}
                  placeholder="(11) 92003-0100"
                  onChange={(e) => onChange({ ...contact, number: e.target.value })}
                />
              </div>
              <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-ash-400">
                <input
                  type="checkbox"
                  checked={contact.enabled}
                  onChange={(e) =>
                    onChange({ ...contact, enabled: e.target.checked })
                  }
                />
                {t('npcSms.active')}
              </label>
            </div>
          </div>
          <div className="border-t border-border-subtle pt-4">
            <CampaignBindingPicker
              label={t('npcSms.campaigns')}
              hint={t('npcSms.campaignsGlobalHint')}
              value={contact.campaignIds}
              campaigns={campaigns}
              onChange={(next) => onChange({ ...contact, campaignIds: next })}
            />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-border flex gap-3 bg-black/40">
          <button
            type="button"
            disabled={saving}
            onClick={() => onClose()}
            className="flex-1 px-4 py-3 text-[10px] font-black uppercase tracking-wider text-ash-500 bg-[#333] rounded-sm"
          >
            {t('npcSms.cancel')}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onSave}
            title={t('saveShortcutHint')}
            className="flex-1 px-4 py-3 text-[10px] font-black uppercase tracking-wider bg-primary text-black rounded-sm disabled:opacity-40"
          >
            {saving ? '…' : t('npcSms.save')}
          </button>
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
}
