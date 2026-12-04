import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'motion/react';
import { MediaFolder } from '../../../types/media';
import OverlayPortal from '../OverlayPortal';
import Screw from '../../../components/player/Screw';
import MIcon from '../MIcon';

interface MediaFolderAssignModalProps {
  open: boolean;
  folders: MediaFolder[];
  selectedIds: string[];
  assetTitle: string;
  onClose: () => void;
  onSave: (folderIds: string[]) => Promise<void>;
}

export default function MediaFolderAssignModal({
  open,
  folders,
  selectedIds,
  assetTitle,
  onClose,
  onSave,
}: MediaFolderAssignModalProps) {
  const { t } = useTranslation('admin');
  const [draft, setDraft] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const wasOpenRef = useRef(false);

  // Só hidrata o draft ao abrir — não em cada re-render do parent (snapshot Firestore).
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft([...selectedIds]);
    }
    wasOpenRef.current = open;
  }, [open, selectedIds]);

  const toggle = (id: string) => {
    setDraft((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <OverlayPortal open={open} onClose={onClose} withExitAnimation>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-160 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/90"
              onClick={onClose}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-md bg-surface-container-low shadow-panel overflow-hidden"
            >
              <div className="absolute top-2 left-2"><Screw size="xs" /></div>
              <div className="absolute top-2 right-2"><Screw size="xs" /></div>

              <div className="px-6 py-4 border-b border-primary/10 bg-black/20">
                <p className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.12em]">
                  {t('media.folders.assign')}
                </p>
                <h3 className="font-display font-bold text-bone uppercase tracking-wider text-sm truncate mt-1">
                  {assetTitle}
                </h3>
              </div>

              <div className="max-h-72 overflow-y-auto custom-scrollbar p-2">
                {folders.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[10px] font-display font-bold text-ash-500 uppercase tracking-wider">
                    {t('media.folders.none')}
                  </p>
                ) : (
                  folders.map((folder) => {
                    const checked = draft.includes(folder.id);
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => toggle(folder.id)}
                        className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                          checked
                            ? 'bg-primary/10 text-primary'
                            : 'text-ash-400 hover:bg-primary/5 hover:text-primary'
                        }`}
                      >
                        <MIcon name={checked ? 'check_box' : 'check_box_outline_blank'} className="text-lg" />
                        <MIcon name={folder.campaignId ? 'flag' : 'folder'} className="text-base opacity-50" />
                        <span className="flex-1 text-[10px] font-display font-bold uppercase tracking-wider truncate">
                          {folder.name}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="px-6 py-4 border-t border-primary/10 bg-black/20 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-[10px] font-display font-bold text-ash-500 hover:text-bone uppercase tracking-wider"
                >
                  {t('accounts.cancel')}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="px-5 py-2 bg-primary text-black text-[10px] font-display font-bold uppercase tracking-wider hover:bg-primary-container disabled:opacity-50"
                >
                  {saving ? t('common.saving') : t('common.save')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </OverlayPortal>
  );
}
