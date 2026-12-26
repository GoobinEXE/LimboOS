import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAchievementCatalog } from '../../hooks/useAchievementCatalog';
import { extractSpotifyEmbedUrl } from '../../lib/spotify';
import { generateRandomUSPhoneNumber } from '../../lib/phoneNumber';
import type { PlayerData } from '../../types/player';

interface ProfileActionsOptions {
  profile: PlayerData;
  onUpdateSpotify?: (url: string) => void;
  onUpdatePhoneNumber?: (phoneNumber: string) => void;
}

/** Estado e ações do perfil, comuns a todos os aparelhos. */
export function useProfileActions({ profile, onUpdateSpotify, onUpdatePhoneNumber }: ProfileActionsOptions) {
  const { t } = useTranslation('player');
  const { achievements } = useAchievementCatalog();
  const [aboutOpen, setAboutOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [isEditingSpotify, setIsEditingSpotify] = useState(false);
  const [spotifyInput, setSpotifyInput] = useState(profile.character.spotifyPlaylistUrl || '');
  const [spotifyError, setSpotifyError] = useState('');

  const embedUrl = extractSpotifyEmbedUrl(profile.character.spotifyPlaylistUrl || '');

  const changeSpotifyInput = (value: string) => {
    setSpotifyInput(value);
    setSpotifyError('');
  };

  const handleSaveSpotify = () => {
    const trimmed = spotifyInput.trim();
    if (trimmed && !extractSpotifyEmbedUrl(trimmed)) {
      setSpotifyError(t('profile.deck.error'));
      return;
    }
    setSpotifyError('');
    onUpdateSpotify?.(trimmed);
    setIsEditingSpotify(false);
  };

  const handleCancelEdit = () => {
    setSpotifyInput(profile.character.spotifyPlaylistUrl || '');
    setSpotifyError('');
    setIsEditingSpotify(false);
  };

  const startEditingSpotify = () => {
    setIsEditingSpotify(true);
    setSpotifyInput(profile.character.spotifyPlaylistUrl || '');
  };

  const handleGeneratePhone = () => onUpdatePhoneNumber?.(generateRandomUSPhoneNumber());

  return {
    achievementsTotal: achievements.length,
    aboutOpen,
    setAboutOpen,
    securityOpen,
    setSecurityOpen,
    embedUrl,
    isEditingSpotify,
    spotifyInput,
    spotifyError,
    changeSpotifyInput,
    handleSaveSpotify,
    handleCancelEdit,
    startEditingSpotify,
    handleGeneratePhone,
  };
}
