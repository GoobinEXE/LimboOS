import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageSquare, MessagesSquare } from 'lucide-react';
import { isNetworkError } from '../../../lib/connectivity';
import { tableService } from '../../../services/TableService';
import { usePlayerSession } from '../../context/PlayerProviders';
import { directId } from '../../hooks/useTableChat';
import type { TableRoster } from '../../hooks/useTableRoster';
import type { SentTransfer } from '../../types';
import { PresenceText, usePresenceSummary } from '../presence';
import { initialsOf, Slab } from '../ui';

type OpenChat = (conversationId: string) => void;

/** Missão, colegas e entregas: folha no celular, área da Ficha em tela larga, onde os colegas ficam na coluna. */
export default function TableView({ roster, onChat, colleagues = true }: { roster: TableRoster[]; onChat: OpenChat; colleagues?: boolean }) {
  const { t } = useTranslation('standard');
  const { activeCampaign, sentTransfers, setScreen } = usePlayerSession();
  const deliveries = sentTransfers.filter((transfer) => transfer.status !== 'cancelled');
  const change = () => setScreen('campaignSelection');

  return (
    <div className="stack tbl">
      {activeCampaign ? (
        <Mission key={activeCampaign.id} campaign={activeCampaign} onChange={change} />
      ) : (
        <Slab aria-label={t('field.mission')}>
          <div className="cell empty">
            <p>{t('tableArea.noMission')}</p>
            <button type="button" className="btn" onClick={change}>{t('tableArea.chooseMission')}</button>
          </div>
        </Slab>
      )}
      {colleagues ? roster.map((table) => <Colleagues key={table.id} table={table} onChat={onChat} />) : null}
      {deliveries.length > 0 ? <Deliveries transfers={deliveries} /> : null}
    </div>
  );
}

type Campaign = NonNullable<ReturnType<typeof usePlayerSession>['activeCampaign']>;

/** Sistema, local e ano numa linha só. */
export function missionFacts({ rpgSystem, location, year }: Campaign): string {
  return [rpgSystem, location, year].filter(Boolean).join(' · ');
}

function Mission({ campaign, onChange }: { campaign: Campaign; onChange: () => void }) {
  const { t } = useTranslation('standard');
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  const text = useRef<HTMLParagraphElement>(null);
  const facts = missionFacts(campaign);

  // "Ler tudo" só existe se o recorte esconde algo; a área oculta mede zero e é medida ao aparecer.
  useLayoutEffect(() => {
    const el = text.current;
    if (!el || open) return;
    const measure = () => setClipped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [campaign.description, open]);

  return (
    <Slab className="mis" aria-label={t('field.mission')}>
      <div className="cell t">
        <h2>{campaign.name}</h2>
        {facts ? <p className="facts">{facts}</p> : null}
        {campaign.description ? (
          <div className={`desc${open ? ' open' : ''}`}>
            <p ref={text}>{campaign.description}</p>
            {clipped ? (
              <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
                {t(open ? 'tableArea.collapse' : 'tableArea.readAll')}
              </button>
            ) : null}
          </div>
        ) : null}
        <button type="button" className="btn" onClick={onChange}>{t('tableArea.changeMission')}</button>
      </div>
    </Slab>
  );
}

/** Quem está na sessão, online fora dela ou fora do app; tocar no colega abre a conversa. */
export function Colleagues({ table, onChat }: { table: TableRoster; onChat: OpenChat }) {
  const { t } = useTranslation('standard');
  const summary = usePresenceSummary(table.mates);
  const alone = table.mates.length === 0 && table.unnamed === 0;
  return (
    <Slab aria-label={table.name}>
      <div className="cell crowd">
        <h2>{table.name}</h2>
        {summary ? <p>{summary}</p> : null}
      </div>
      {alone ? (
        <p className="cell note">{t('tableArea.alone')}</p>
      ) : !table.ready ? (
        <p className="cell note" role="status">{t('tableArea.searching')}</p>
      ) : (
        <>
          {table.mates.length > 0 ? (
            <ul className="ppl">
              {table.mates.map((mate) => (
                <li key={mate.characterId}>
                  <button type="button" className="cell mate" onClick={() => onChat(directId(table.id, mate.characterId))}>
                    <span className="av" aria-hidden>{initialsOf(mate.codinome)}</span>
                    <span className="min-w-0">
                      <b>{mate.codinome}</b>
                      <PresenceText mate={mate} />
                    </span>
                    <MessageSquare size={20} strokeWidth={1.75} aria-hidden />
                    <span className="sr">{t('chat.write')}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <button type="button" className="cell sw" onClick={() => onChat(table.id)}>
            <MessagesSquare className="ic" aria-hidden />
            {t('chat.toTable')}
          </button>
          {table.unnamed > 0 ? <p className="cell note">{t('tableArea.unnamed', { count: table.unnamed })}</p> : null}
        </>
      )}
    </Slab>
  );
}

function Deliveries({ transfers }: { transfers: SentTransfer[] }) {
  const { t } = useTranslation('standard');
  const { t: tp } = useTranslation('player');
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ id: string; key: string } | null>(null);

  const cancel = async (transfer: SentTransfer) => {
    setFailure(null);
    setCancelling(transfer.id);
    try {
      await tableService.cancelTransfer(transfer.groupId, transfer.id);
    } catch (err) {
      console.warn('[TableView] cancel:', err);
      const reason = (err as { details?: { reason?: string } } | null)?.details?.reason;
      const key = reason === 'not-pending' ? reason : isNetworkError(err) ? 'offline' : 'generic';
      setFailure({ id: transfer.id, key: `transfer.error.${key}` });
    } finally {
      setCancelling(null);
    }
  };

  return (
    <Slab aria-label={t('tableArea.deliveries')}>
      <div className="cell bar">
        <h2>{t('tableArea.deliveries')}</h2>
      </div>
      {transfers.map((transfer) => (
        <div key={transfer.id} className="cell tr">
          <div className="min-w-0">
            <b>{transfer.intelTitle}</b>
            <span>{t('tableArea.to', { name: transfer.toCodinome })}</span>
            <span>{tp(`transfer.status.${transfer.status}`)}</span>
          </div>
          {transfer.status === 'pending' ? (
            <button
              type="button"
              className="link"
              disabled={cancelling !== null}
              aria-label={tp('transfer.cancelAria', { name: transfer.toCodinome })}
              onClick={() => void cancel(transfer)}
            >
              {t('cancel', { ns: 'common' })}
            </button>
          ) : null}
          {failure?.id === transfer.id ? (
            <p role="alert">{tp(failure.key, { name: transfer.toCodinome })}</p>
          ) : null}
        </div>
      ))}
    </Slab>
  );
}
