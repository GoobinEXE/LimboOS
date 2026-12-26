import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useIntlLocale } from '../../../i18n/dateLocale';
import { resolveDevice, resolveFeatures } from '../../../lib/tableSettings';
import type { CampaignFeatures } from '../../../types/workspace';
import { adminPath } from '../../lib/adminNavigation';
import MIcon from '../MIcon';
import SessionGlobalsPanel from '../SessionGlobalsPanel';
import SystemLogPanel from '../SystemLogPanel';
import SegmentedControl from './SegmentedControl';
import { usePatchTable, type TableView } from './tableView';

const FEATURES: (keyof CampaignFeatures)[] = ['bios', 'limbo', 'win95', 'terminal', 'mac', 'diskRepair', 'sms'];
type FeatureChoice = 'follow' | 'on' | 'off';

const heading = 'font-display text-sm font-bold text-bone';

export default function TableSessionTab({ table }: { table: TableView }) {
  const { t } = useTranslation('admin');
  const { group, members } = table;
  const filterUids = useMemo(() => [...new Set(members.map((m) => m.uid))], [members]);

  return (
    <div className="space-y-8">
      {group.campaignId ? (
        <section className="space-y-3">
          <h3 className={heading}>{t('live.controls')}</h3>
          <SessionGlobalsPanel campaignId={group.campaignId} />
        </section>
      ) : (
        <p className="text-[13px] text-ash-400">
          {t('table.sessionTab.noMission')}{' '}
          <Link to={adminPath.squad(group.id, 'ajustes')} className="text-primary hover:underline">
            {t('table.settings.pickMission')}
          </Link>
        </p>
      )}
      <TableApps table={table} />
      <SessionDates table={table} />
      {filterUids.length > 0 && (
        <section className="space-y-3">
          <h3 className={heading}>{t('table.sessionTab.log')}</h3>
          <SystemLogPanel compact filterUids={filterUids} />
        </section>
      )}
    </div>
  );
}

/** Exceções da mesa por cima dos mini-apps da missão. "Segue" tira a chave do mapa. */
function TableApps({ table: { group, campaign } }: { table: TableView }) {
  const { t } = useTranslation('admin');
  const patchTable = usePatchTable(group);
  const [saving, setSaving] = useState(false);
  const effective = resolveFeatures(campaign, group);

  const visible = FEATURES.filter((key) => key !== 'sms' || resolveDevice(campaign, group) === 'standard');

  const choose = async (key: keyof CampaignFeatures, choice: FeatureChoice) => {
    const features = { ...(group.features ?? {}) };
    if (choice === 'follow') delete features[key];
    else features[key] = choice === 'on';
    setSaving(true);
    await patchTable({ features }, `mini-app ${key}: ${choice}`);
    setSaving(false);
  };

  return (
    <section className="space-y-3">
      <h3 className={heading}>{t('table.sessionTab.apps')}</h3>
      <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {visible.map((key) => {
          const own = group.features?.[key];
          const on = effective[key];
          return (
            <li key={key} className="flex flex-col gap-2.5 rounded-card bg-surface-container-low p-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-bone">{t(`apps.feature.${key}`)}</p>
                {key === 'sms' && <p className="text-[12px] text-ash-500">{t('apps.featureHint.sms')}</p>}
                <p className={`flex items-center gap-1.5 text-[12px] ${on ? 'text-phosphor-400' : 'text-ash-500'}`}>
                  <span className={`lmb-led ${on ? '' : 'text-ash-600'}`} aria-hidden />
                  {t(on ? 'table.sessionTab.appOn' : 'table.sessionTab.appOff')}
                </p>
              </div>
              <SegmentedControl<FeatureChoice>
                value={own === undefined ? 'follow' : own ? 'on' : 'off'}
                options={[
                  { value: 'follow', label: t('table.sessionTab.follow') },
                  { value: 'on', label: t('table.sessionTab.on') },
                  { value: 'off', label: t('table.sessionTab.off') },
                ]}
                onChange={(choice) => void choose(key, choice)}
                ariaLabel={t(`apps.feature.${key}`)}
                disabled={saving}
                className="sm:w-64"
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function toIsoDay(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function SessionDates({ table: { group, now } }: { table: TableView }) {
  const { t } = useTranslation('admin');
  const intlLocale = useIntlLocale();
  const patchTable = usePatchTable(group);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const sessions = useMemo(() => [...(group.sessions ?? [])].sort().reverse(), [group.sessions]);
  const today = toIsoDay(new Date(now));

  const formatDay = (value: string) => {
    const match = ISO_DAY.exec(value);
    if (!match) return value;
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString(intlLocale, {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const save = async (next: string[], log: string) => {
    setSaving(true);
    const ok = await patchTable({ sessions: next }, log);
    setSaving(false);
    return ok;
  };
  const add = async (date: string) => {
    if (!date || sessions.includes(date)) return;
    if (await save([...(group.sessions ?? []), date], `sessão marcada em ${date}`)) setDraft('');
  };

  return (
    <section className="space-y-3">
      <h3 className={heading}>{t('squads.sessions')}</h3>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add(draft);
        }}
      >
        <input
          type="date"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={t('table.sessionTab.date')}
          className="lmb-field w-auto! min-w-40 flex-1 sm:flex-none"
        />
        <button type="submit" disabled={!draft || sessions.includes(draft) || saving} className="lmb-btn">
          {t('table.sessionTab.addDate')}
        </button>
        {!sessions.includes(today) && (
          <button type="button" disabled={saving} onClick={() => void add(today)} className="lmb-btn lmb-btn-primary">
            <MIcon name="event_available" className="text-base" />
            {t('table.sessionTab.today')}
          </button>
        )}
      </form>
      {sessions.length === 0 ? (
        <p className="text-[13px] text-ash-400">{t('table.sessionTab.noDates')}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {sessions.map((date) => (
            <li key={date} className={`flex items-center rounded-control pl-3 text-[12px] ${date === today ? 'bg-accent-10 text-primary' : 'bg-surface-container text-ash-300'}`}>
              {formatDay(date)}
              <button
                type="button"
                disabled={saving}
                onClick={() => void save((group.sessions ?? []).filter((s) => s !== date), `sessão de ${date} removida`)}
                aria-label={t('table.sessionTab.removeDate', { date: formatDay(date) })}
                className="flex h-9 w-9 items-center justify-center rounded-control text-ash-500 transition-colors hover:text-red-400 pointer-coarse:h-11 pointer-coarse:w-11"
              >
                <MIcon name="close" className="text-sm" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
