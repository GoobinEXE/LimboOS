import { useTranslation } from 'react-i18next';
import { ChevronRight, Ellipsis } from 'lucide-react';
import type { CharacterData } from '../../../types/player';
import { usePlayerSession } from '../../context/PlayerProviders';
import { useIsDesktopViewport } from '../../hooks/useDesktopPlayerShortcuts';
import { usePresenceSummary } from '../presence';
import type { StandardAreaProps } from '../types';
import { DangerPips, Field, FitText, Portrait } from '../ui';
import RecordView from './RecordView';
import TableView, { missionFacts } from './TableView';

/** Campos que valem para qualquer sistema. */
export function AgentFields({ character: { agentStatus, dangerLevel, agentId } }: { character: CharacterData }) {
  const { t } = useTranslation('standard');
  return (
    <div className="three">
      <Field label={t('field.status')}>{agentStatus ? t(`status.${agentStatus}`) : null}</Field>
      <Field label={t('field.danger')}>
        {dangerLevel ? <>{t('dangerOf', { n: dangerLevel })}<DangerPips value={dangerLevel} /></> : null}
      </Field>
      <Field label={t('field.agent')}>{agentId ? <span className="num">{agentId}</span> : null}</Field>
    </div>
  );
}

interface IdentityProps {
  character: CharacterData;
  onDossier: () => void;
  onMenu: () => void;
}

/** Foto pequena à esquerda; codinome e os campos do agente ao lado, no mesmo bloco. */
export function Identity({ character, onDossier, onMenu }: IdentityProps) {
  const { t } = useTranslation('standard');
  const { codinome: name, profilePhotoUrl } = character;
  return (
    <section className="slab idm" aria-label={t('field.agent')}>
      <button type="button" className="cell face" onClick={onDossier} aria-label={t('openDossier', { name })}>
        <Portrait url={profilePhotoUrl} name={name} />
      </button>
      <div className="cell code">
        <span className="min-w-0"><FitText text={name} min={24} max={40} /></span>
        <button type="button" className="act" onClick={onMenu} aria-haspopup="dialog" aria-label={t('menu.open')}>
          <Ellipsis className="ic" aria-hidden />
        </button>
      </div>
      <AgentFields character={character} />
    </section>
  );
}

/** Ficha do agente. Em tela larga a identidade fica na coluna fixa com os colegas embaixo. */
export default function SheetArea({ roster, onPanel, onDossier, onChat }: StandardAreaProps) {
  const { t } = useTranslation('standard');
  const { playerData, activeCampaign } = usePlayerSession();
  const wide = useIsDesktopViewport(720);
  const online = usePresenceSummary(roster.flatMap(({ mates }) => mates).filter(({ state }) => state !== 'away'));
  if (!playerData) return null;
  const record = <RecordView profile={playerData} onPanel={onPanel} />;
  if (wide) {
    return (
      <div className="stack fic">
        <TableView roster={roster} onChat={onChat} colleagues={false} />
        {record}
      </div>
    );
  }

  const table = [roster.map(({ name }) => name).join(', '), online].filter(Boolean).join(' · ');
  const facts = activeCampaign ? missionFacts(activeCampaign) : '';

  return (
    <div className="stack fic">
      <Identity character={playerData.character} onDossier={onDossier} onMenu={() => onPanel('menu')} />
      <button type="button" className="slab" onClick={() => onPanel('table')} aria-haspopup="dialog">
        <span className="cell door">
          <span className="min-w-0">
            <span className="lab">{t('field.mission')}</span>
            <b>{activeCampaign?.name ?? t('tableArea.noMission')}</b>
            {facts ? <small>{facts}</small> : null}
            {table ? <small>{table}</small> : null}
          </span>
          <ChevronRight className="ic" aria-hidden />
        </span>
      </button>
      {record}
    </div>
  );
}
