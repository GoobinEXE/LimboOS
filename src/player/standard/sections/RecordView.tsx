import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useAchievementCatalog } from '../../../hooks/useAchievementCatalog';
import { achievementManager, isAchievementEarned } from '../../../services/AchievementManager';
import type { PlayerData } from '../../../types/player';
import { usePlayerSession } from '../../context/PlayerProviders';
import { useProfileActions } from '../../hooks/useProfileActions';
import type { StandardPanel } from '../types';
import { Field, Slab } from '../ui';

const EARNED_SHOWN = 3;

/** Registro do agente: contagens, conquistas, telefone e playlist, do mais ao menos relevante. */
export default function RecordView({ profile, onPanel }: { profile: PlayerData; onPanel: (panel: StandardPanel) => void }) {
  const { t } = useTranslation('standard');
  const { features, updatePhone } = usePlayerSession();
  const actions = useProfileActions({ profile, onUpdatePhoneNumber: updatePhone });
  const { character, achievementIds } = profile;
  const earned = achievementManager
    .getAll()
    .filter((item) => isAchievementEarned(achievementIds, item.id, character.campaignId));

  return (
    <div className="stack rec">
      <Tally profile={profile} />

      <Slab aria-label={t('record.achievements')}>
        <div className="cell bar">
          <h2>{t('record.achievements')}</h2>
          <button type="button" className="link" onClick={() => onPanel('achievements')}>{t('record.seeAll')}</button>
        </div>
        {earned.length === 0 ? (
          <p className="cell note">{t('record.noAchievements')}</p>
        ) : (
          earned.slice(0, EARNED_SHOWN).map((item) => (
            <div key={item.id} className="cell won">
              <b>{item.title}</b>
              <span>{item.description}</span>
            </div>
          ))
        )}
      </Slab>

      {features.sms ? (
        <Slab aria-label={t('record.phone')}>
          {character.phoneNumber ? (
            <Field label={t('record.phone')}><span className="num">{character.phoneNumber}</span></Field>
          ) : (
            <div className="cell empty">
              <p>{t('record.phoneEmpty')}</p>
              <button type="button" className="btn" onClick={actions.handleGeneratePhone}>{t('record.phoneGenerate')}</button>
            </div>
          )}
        </Slab>
      ) : null}

      <Playlist profile={profile} />
    </div>
  );
}

export function Tally({ profile }: { profile: PlayerData }) {
  const { t } = useTranslation('standard');
  const { visualGalleryImages } = usePlayerSession();
  const { achievements } = useAchievementCatalog();
  return (
    <Slab aria-label={t('record.label')}>
      <div className="three tally">
        <Field label={t('record.items')}>{profile.unlockedIntelIds.length}</Field>
        <Field label={t('record.achievements')}>{`${profile.achievementIds.length}/${achievements.length}`}</Field>
        <Field label={t('record.images')}>{visualGalleryImages.length}</Field>
      </div>
    </Slab>
  );
}

export function Playlist({ profile }: { profile: PlayerData }) {
  const { t } = useTranslation('standard');
  const { t: tp } = useTranslation('player');
  const { t: tc } = useTranslation('common');
  const { updateSpotify } = usePlayerSession();
  const actions = useProfileActions({ profile, onUpdateSpotify: updateSpotify });
  const playlistId = useId();
  return (
    <Slab aria-label={t('record.playlist')}>
      <div className="cell bar">
        <h2>{t('record.playlist')}</h2>
        {!actions.isEditingSpotify ? (
          <button type="button" className="link" onClick={actions.startEditingSpotify}>
            {t(actions.embedUrl ? 'record.playlistEdit' : 'record.playlistConnect')}
          </button>
        ) : null}
      </div>
      {actions.isEditingSpotify ? (
        <form className="cell empty" onSubmit={(e) => { e.preventDefault(); actions.handleSaveSpotify(); }}>
          <label className="lab" htmlFor={playlistId}>{tp('profile.deck.label')}</label>
          <input
            id={playlistId}
            type="url"
            className="field-in"
            value={actions.spotifyInput}
            onChange={(e) => actions.changeSpotifyInput(e.target.value)}
            placeholder={tp('profile.deck.placeholder')}
            aria-invalid={actions.spotifyError ? true : undefined}
            autoFocus
          />
          {actions.spotifyError ? <p role="alert">{actions.spotifyError}</p> : null}
          <p>{tp('profile.deck.hint')}</p>
          <div className="flex gap-2">
            <button type="submit" className="btn solid">{tc('save')}</button>
            <button type="button" className="btn" onClick={actions.handleCancelEdit}>{tc('cancel')}</button>
          </div>
        </form>
      ) : actions.embedUrl ? (
        <div className="cell">
          <iframe
            src={actions.embedUrl}
            width="100%"
            height="152"
            frameBorder="0"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            className="block"
            title={t('record.playlistFrame')}
          />
        </div>
      ) : null}
    </Slab>
  );
}
