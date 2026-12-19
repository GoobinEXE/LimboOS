import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'motion/react';
import { Info, LogOut } from 'lucide-react';
import AboutDialog from '../../components/AboutDialog';
import LanguageSelector from '../../components/LanguageSelector';
import OverlayPortal from './OverlayPortal';
import { drawerLeft, overlayFade } from '../lib/motion';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import MIcon from './MIcon';

interface AdminNavDrawerProps {
  open: boolean;
  onClose: () => void;
  userEmail?: string | null;
  playAsAgentHref: string;
  onPlayAsAgent: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  onLogout: () => void;
  /** Pedidos de entrega entre jogadores à espera do mestre, em todas as mesas. */
  pendingTransfers?: number;
  pendingTransfersHref?: string;
}

const ITEM =
  'w-full h-12 flex items-center gap-3 px-3 rounded-inset text-left font-display font-bold text-[13px] transition-colors active:bg-white/[0.04]';

/**
 * Menu do console abaixo de `lg`: pasta, conta e ações que no computador ficam no
 * cabeçalho. Os destinos estão na barra de abas (`AdminTabBar`).
 */
export default function AdminNavDrawer({
  open,
  onClose,
  userEmail,
  playAsAgentHref,
  onPlayAsAgent,
  onLogout,
  pendingTransfers = 0,
  pendingTransfersHref,
}: AdminNavDrawerProps) {
  const { t } = useTranslation('admin');
  const { t: tCommon } = useTranslation('common');
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <>
      <OverlayPortal open={open} onClose={onClose} withExitAnimation>
        <AnimatePresence>
          {open && (
            <motion.div
              key="admin-nav-scrim"
              variants={overlayFade}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="lg:hidden fixed inset-0 z-[60] bg-surface-scrim"
              onClick={onClose}
            >
              <motion.div
                variants={drawerLeft}
                role="dialog"
                aria-modal="true"
                aria-label={t('navDrawer.label')}
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-y-0 left-0 w-[min(19rem,85vw)] bg-surface-container-low border-r border-seam flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
              >
                <div className="h-14 border-b border-seam flex items-center justify-between pl-5 pr-2 shrink-0">
                  <div className="flex items-baseline gap-2 whitespace-nowrap">
                    <span className="w-1.5 h-4 bg-accent self-center" aria-hidden />
                    <span className="text-lg font-bold tracking-tight text-bone font-display leading-none">
                      {t('sidebar.brand')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label={t('header.closeMenu')}
                    className="lmb-btn lmb-btn-ghost lmb-btn-icon text-[20px]"
                  ><MIcon name="close" /></button>
                </div>

                <div className="px-5 py-4 border-b border-seam space-y-2">
                  {userEmail && <p className="text-[13px] text-bone truncate">{userEmail}</p>}
                  <WorkspaceSwitcher />
                </div>

                <div className="flex-1 overflow-y-auto overscroll-contain px-2 py-3">
                  {pendingTransfers > 0 && pendingTransfersHref && (
                    <Link to={pendingTransfersHref} onClick={onClose} className={`${ITEM} bg-accent-10 text-primary`}>
                      <MIcon name="swap_horiz" className="text-[20px]" />
                      {t('table.transfers.waiting', { count: pendingTransfers })}
                    </Link>
                  )}
                  <a
                    href={playAsAgentHref}
                    onClick={(e) => {
                      onClose();
                      onPlayAsAgent(e);
                    }}
                    className={`${ITEM} text-primary`}
                  >
                    <MIcon name="sports_esports" className="text-[20px]" />
                    {t('header.playAsAgent')}
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      setAboutOpen(true);
                    }}
                    className={`${ITEM} text-ash-300`}
                  >
                    <Info size={20} aria-hidden />
                    {tCommon('about.title')}
                  </button>
                  <div className="h-12 flex items-center justify-between px-3 text-ash-300">
                    <span className="flex items-center gap-3 font-display font-bold text-[13px]" aria-hidden>
                      <MIcon name="public" className="text-[20px]" />
                      {tCommon('language.label')}
                    </span>
                    <LanguageSelector variant="admin" />
                  </div>
                </div>

                <div className="px-2 py-2 border-t border-seam">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLogout();
                    }}
                    className={`${ITEM} text-red-400`}
                  >
                    <LogOut size={20} aria-hidden />
                    {t('header.logoutTitle')}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </OverlayPortal>
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </>
  );
}
