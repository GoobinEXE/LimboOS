import React from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'motion/react';
import Screw from '../../../components/player/Screw';
import OverlayPortal from '../OverlayPortal';
import { ADMIN_SPRING } from '../../lib/motion';
import MIcon from '../MIcon';
import { copyText } from '../../../lib/clipboard';

interface IntelExportDrawerProps {
  open: boolean;
  exportJSON: string;
  itemCount: number;
  onClose: () => void;
  onCopied: () => void;
}

export default function IntelExportDrawer({
  open,
  exportJSON,
  itemCount,
  onClose,
  onCopied,
}: IntelExportDrawerProps) {
  const { t } = useTranslation('admin');
  return (
    <OverlayPortal open={open} onClose={onClose} withExitAnimation>
      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-[120] flex justify-end bg-surface-scrim"
            onClick={onClose}
          >
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={ADMIN_SPRING}
              className="bg-surface-container-low border-l border-primary/20 w-full max-w-4xl shadow-panel flex flex-col h-full relative overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <Screw className="top-4 left-4" />
              <Screw className="top-4 right-4 -rotate-90" />
              <Screw className="bottom-4 left-4 -rotate-90" />
              <Screw className="bottom-4 right-4" />

              <div className="p-8 border-b border-primary/10 flex justify-between items-center bg-black/40 relative z-10">
                <div className="mt-2">
                  <h3 className="font-display font-bold text-2xl text-bone uppercase tracking-tighter">
                    {t('intel.export.titleLead')} <span className="text-primary">{t('intel.export.titleAccent')}</span>
                  </h3>
                  <p className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-wider mt-1">
                    {t('intel.export.subtitle', { n: itemCount })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-3 text-ash-500 hover:text-bone rounded-sm"
                ><MIcon name="close" /></button>
              </div>

              <div className="flex-1 overflow-y-auto p-8 bg-black/20 custom-scrollbar relative z-10">
                <pre className="bg-black/60 p-8 text-[11px] font-mono text-primary/70 whitespace-pre-wrap break-all rounded-sm leading-relaxed">
                  {exportJSON}
                </pre>
              </div>

              <div className="p-8 border-t border-primary/10 flex justify-end gap-6 bg-black/40 relative z-10 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void copyText(exportJSON);
                    onCopied();
                  }}
                  className="w-full sm:w-auto bg-primary text-black px-12 py-4 text-[11px] font-display font-bold uppercase tracking-wider hover:bg-primary-container transition rounded-sm active:translate-y-px glow-orange shadow-lg flex items-center justify-center gap-3"
                >
                  <MIcon name="content_copy" className="text-base" />
                  {t('intel.export.copy')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </OverlayPortal>
  );
}
