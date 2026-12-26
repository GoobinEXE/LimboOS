import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, ChevronLeft, Pencil } from 'lucide-react';
import { updateCodinome, uploadProfilePhoto } from '../../store/firestore';
import type { PlayerData } from '../../types/player';
import { usePlayerSession } from '../context/PlayerProviders';
import { useNotificationPrefs } from '../hooks/useNotificationPrefs';
import AchievementList from './sections/AchievementList';
import { Playlist, Tally } from './sections/RecordView';
import { AgentFields } from './sections/SheetArea';
import { missionFacts } from './sections/TableView';
import { Field, FitText, Portrait, Slab } from './ui';
import './standard.css';

const PHOTO_TYPES = 'image/jpeg,image/png,image/webp,image/gif';
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const NAME_MAX = 40;

/** Dossiê do layout padrão: onde o jogador troca a foto e o codinome e revê o registro completo. */
export default function StandardDossier({ profile, onClose }: { profile: PlayerData; onClose: () => void }) {
  const { t } = useTranslation('standard');
  const { activeCampaign } = usePlayerSession();
  const { character } = profile;

  return (
    <div className="std full">
      <header className="phead">
        <button type="button" className="act" onClick={onClose} aria-label={t('back')}>
          <ChevronLeft size={22} aria-hidden />
        </button>
        <h2>{t('dossierArea.title')}</h2>
      </header>
      <div className="pbody">
        <div className="stack">
          <Slab aria-label={t('field.agent')}>
            <Photo profile={profile} />
            <Name profile={profile} />
            <AgentFields character={character} />
            <Field label={t('field.mission')}>
              {activeCampaign ? activeCampaign.name : t('tableArea.noMission')}
              {activeCampaign && missionFacts(activeCampaign) ? <small>{missionFacts(activeCampaign)}</small> : null}
            </Field>
          </Slab>
          <Tally profile={profile} />
          <Playlist profile={profile} />
          <Notifications />
        </div>
        <section aria-label={t('record.achievements')}>
          <AchievementList profile={profile} title={t('record.achievements')} />
        </section>
      </div>
    </div>
  );
}

function Photo({ profile: { uid, activeCharacterId, character } }: { profile: PlayerData }) {
  const { t } = useTranslation('standard');
  const { t: tp } = useTranslation('player');
  const input = useRef<HTMLInputElement>(null);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = uploaded ?? character.profilePhotoUrl;

  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Sem limpar, escolher de novo o mesmo arquivo depois de uma falha não dispara nada.
    event.target.value = '';
    if (!file || busy) return;
    if (!PHOTO_TYPES.split(',').includes(file.type) || file.size > PHOTO_MAX_BYTES) {
      setError(t('dossierArea.photoLimit'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setUploaded((await uploadProfilePhoto(uid, activeCharacterId, file)).url);
    } catch (err) {
      console.error('[StandardDossier] foto:', err);
      setError(tp('profile.photoFail'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="cell dphoto">
        <span className="face"><Portrait url={url} name={character.codinome} /></span>
        <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
          <Camera size={20} strokeWidth={1.75} aria-hidden />
          {t(busy ? 'dossierArea.uploading' : url ? 'dossierArea.changePhoto' : 'dossierArea.addPhoto')}
        </button>
        <input ref={input} type="file" accept={PHOTO_TYPES} hidden onChange={(e) => void upload(e)} />
      </div>
      {error ? <p className="cell alert" role="alert">{error}</p> : null}
    </>
  );
}

function Name({ profile: { uid, activeCharacterId, character } }: { profile: PlayerData }) {
  const { t } = useTranslation('standard');
  const { t: tp } = useTranslation('player');
  const { t: tc } = useTranslation('common');
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = saved ?? character.codinome;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const next = draft?.trim();
    if (!next || next === name) {
      setDraft(null);
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      await updateCodinome(uid, activeCharacterId, next);
      setSaved(next);
      setDraft(null);
    } catch (err) {
      console.error('[StandardDossier] codinome:', err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (draft === null) {
    return (
      <button type="button" className="cell code edit" onClick={() => setDraft(name)} aria-label={tp('dossier.editCodename')}>
        <span className="min-w-0"><FitText text={name} min={24} max={44} /></span>
        <Pencil size={20} strokeWidth={1.75} aria-hidden />
      </button>
    );
  }
  return (
    <form
      className="cell rename"
      onSubmit={(e) => void save(e)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        // Cancela a edição; sem parar aqui, o atalho global fecharia o dossiê.
        e.stopPropagation();
        setDraft(null);
      }}
    >
      <label className="lab" htmlFor="std-codename">{t('dossierArea.codename')}</label>
      <input
        id="std-codename"
        className="field-in"
        value={draft}
        maxLength={Math.max(NAME_MAX, name.length)}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
      />
      {failed ? <p role="alert">{tp('profile.saveNameFail')}</p> : null}
      <div className="flex gap-2">
        <button type="submit" className="btn solid" disabled={busy || !draft.trim()}>{tc('save')}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => setDraft(null)}>{tc('cancel')}</button>
      </div>
    </form>
  );
}

function Notifications() {
  const { t } = useTranslation('player');
  const { available, permission, channels, toggle, enable } = useNotificationPrefs();
  if (!available) return null;
  return (
    <Slab aria-label={t('push.prefs.title')}>
      <div className="cell bar"><h2>{t('push.prefs.title')}</h2></div>
      {permission === 'denied' ? <p className="cell note">{t('push.prefs.denied')}</p> : null}
      {permission === 'prompt' ? (
        <div className="cell empty">
          <button type="button" className="btn solid" onClick={() => void enable()}>{t('push.prefs.enable')}</button>
        </div>
      ) : null}
      {channels.map(({ category, enabled }) => (
        <button key={category} type="button" role="switch" aria-checked={enabled} className="cell flip" onClick={() => toggle(category)}>
          {t(`push.prefs.${category}`)}
          <i aria-hidden />
        </button>
      ))}
      <p className="cell note">{t('push.prefs.newsNote')}</p>
    </Slab>
  );
}
