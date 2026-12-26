import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Info, LogOut, Map as MapIcon, MonitorCog, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import AboutDialog from '../../../components/AboutDialog';
import AccountSecurityDialog from '../../../components/auth/AccountSecurityDialog';
import { setAppLanguage, type AppLanguage } from '../../../i18n';
import { usePlayerSession } from '../../context/PlayerProviders';
import BottomSheet from '../BottomSheet';
import { Slab } from '../ui';

const LANGUAGES: { value: AppLanguage; label: string }[] = [
  { value: 'pt-BR', label: 'Português' },
  { value: 'en', label: 'English' },
];

function Option({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" className="cell sw" onClick={onClick}>
      <Icon size={22} strokeWidth={1.75} className="ic" aria-hidden />
      {label}
    </button>
  );
}

/** Opções do agente e da conta, fora da vista na Ficha. */
export default function MenuPanel({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation('standard');
  const { t: tc } = useTranslation('common');
  const { playerData, setScreen, handleCharacterSwitch, handleLogout, isAdminOperator, openAdminConsole } = usePlayerSession();
  const [dialog, setDialog] = useState<'security' | 'about' | null>(null);
  const language: AppLanguage = i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'pt-BR';

  return (
    <>
      <BottomSheet id="std-menu" from="side" title={t('menu.title')} onClose={onClose}>
        <div className="stack">
          <Slab>
            <Option icon={FileText} label={t('menu.dossier')} onClick={() => setScreen('agentDossier')} />
            <div className="two">
              <Option icon={MapIcon} label={t('menu.changeMission')} onClick={() => setScreen('campaignSelection')} />
              <Option icon={Users} label={t('menu.changeAgent')} onClick={handleCharacterSwitch} />
            </div>
          </Slab>
          <Slab>
            <Option icon={ShieldCheck} label={t('menu.security')} onClick={() => setDialog('security')} />
            <Option icon={Info} label={tc('about.title')} onClick={() => setDialog('about')} />
            {isAdminOperator ? <Option icon={MonitorCog} label={t('menu.console')} onClick={openAdminConsole} /> : null}
          </Slab>
          <Slab aria-label={tc('language.label')}>
            <div className="two">
              {LANGUAGES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  lang={option.value}
                  className="cell opt"
                  aria-pressed={language === option.value}
                  onClick={() => void setAppLanguage(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </Slab>
          <Slab>
            <Option icon={LogOut} label={t('menu.logout')} onClick={() => void handleLogout()} />
          </Slab>
        </div>
      </BottomSheet>
      <AboutDialog open={dialog === 'about'} onClose={() => setDialog(null)} />
      <AccountSecurityDialog open={dialog === 'security'} onClose={() => setDialog(null)} displayName={playerData?.masterName ?? ''} />
    </>
  );
}
