import React from 'react';
import { useTranslation } from 'react-i18next';
import { Campaign } from '../../../data/campaigns';
import { Group, MasterAccount, CharacterData } from '../../../types/player';
import { campaignAdminService } from '../../../services/CampaignAdminService';
import MIcon from '../MIcon';

interface MissionAccessTabProps {
  campaign: Campaign;
  groups: Group[];
  allCharacters: { account: MasterAccount; character: CharacterData }[];
  onCharacterAssigned?: (uid: string, charId: string, campaignId: string) => void;
  onCharacterUnassigned?: (uid: string, charId: string) => void;
  showAlert: (title: string, message: string) => void;
}

export default function MissionAccessTab({
  campaign,
  groups,
  allCharacters,
  onCharacterAssigned,
  onCharacterUnassigned,
  showAlert,
}: MissionAccessTabProps) {
  const { t } = useTranslation('admin');
  const handleUnlockForGroup = async (groupId: string, unlock: boolean) => {
    try {
      await campaignAdminService.unlockForGroup(groupId, campaign.id, unlock);
      showAlert(t('common.success'), unlock ? t('missions.access.unlockedSquad') : t('missions.access.removed'));
    } catch (err) {
      console.error(err);
      showAlert(t('common.error'), t('missions.access.fail'));
    }
  };

  const handleUnlockForCharacter = async (uid: string, charId: string, unlock: boolean) => {
    try {
      await campaignAdminService.unlockForCharacter(uid, charId, campaign.id, unlock);
      showAlert(t('common.success'), unlock ? t('missions.access.unlockedAgent') : t('missions.access.removed'));
    } catch (err) {
      console.error(err);
      showAlert(t('common.error'), t('missions.access.fail'));
    }
  };

  const handleAssignGroup = async (groupId: string) => {
    try {
      await campaignAdminService.assignToGroup(groupId, campaign.id);
      showAlert(t('common.success'), t('groupMissions.toast.assigned'));
    } catch (err) {
      console.error(err);
      showAlert(t('common.error'), t('groupMissions.toast.assignFail'));
    }
  };

  const handleAssignCharacter = async (uid: string, charId: string) => {
    try {
      await campaignAdminService.assignToCharacter(uid, charId, campaign.id);
      onCharacterAssigned?.(uid, charId, campaign.id);
      showAlert(t('common.success'), t('missions.access.agentAssigned'));
    } catch (err) {
      console.error(err);
      showAlert(t('common.error'), t('groupMissions.toast.assignFail'));
    }
  };

  const handleUnassignGroup = async (groupId: string) => {
    try {
      await campaignAdminService.unassignFromGroup(groupId);
      showAlert(t('common.success'), t('groupMissions.toast.removedField'));
    } catch (err) {
      console.error(err);
      showAlert(t('common.error'), t('groupMissions.toast.removeFail'));
    }
  };

  const handleUnassignCharacter = async (uid: string, charId: string) => {
    try {
      await campaignAdminService.unassignFromCharacter(uid, charId);
      onCharacterUnassigned?.(uid, charId);
      showAlert(t('common.success'), t('missions.access.agentRemoved'));
    } catch (err) {
      console.error(err);
      showAlert(t('common.error'), t('groupMissions.toast.removeFail'));
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-white/5" />
        <span className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-[0.12em]">
          {t('missions.access.title')}
        </span>
        <div className="h-px flex-1 bg-white/5" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <p className="text-[10px] text-ash-500 font-display font-bold uppercase tracking-wider">
            {t('missions.access.authorizeSquad')}
          </p>
          <select
            className="w-full bg-surface-container-lowest text-[10px] font-display font-bold text-primary p-3 outline-none rounded-sm transition appearance-none cursor-pointer shadow-inner focus:bg-accent-10"
            onChange={(e) => e.target.value && handleUnlockForGroup(e.target.value, true)}
            value=""
          >
            <option value="">{t('missions.access.authorizeSquadOption')}</option>
            {groups
              .filter((g) => !(g.unlockedCampaigns || []).includes(campaign.id))
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
          </select>
        </div>
        <div className="space-y-2">
          <p className="text-[10px] text-ash-500 font-display font-bold uppercase tracking-wider">
            {t('missions.access.authorizeAgent')}
          </p>
          <select
            className="w-full bg-surface-container-lowest text-[10px] font-display font-bold text-primary p-3 outline-none rounded-sm transition appearance-none cursor-pointer shadow-inner focus:bg-accent-10"
            onChange={(e) => {
              if (!e.target.value) return;
              const [uid, charId] = e.target.value.split('|');
              handleUnlockForCharacter(uid, charId, true);
            }}
            value=""
          >
            <option value="">{t('missions.access.authorizeAgentOption')}</option>
            {allCharacters
              .filter((c) => !(c.character.unlockedCampaigns || []).includes(campaign.id))
              .map((c) => (
                <option
                  key={`${c.account.uid}_${c.character.id}`}
                  value={`${c.account.uid}|${c.character.id}`}
                >
                  {c.character.codinome}
                </option>
              ))}
          </select>
        </div>
      </div>

      <div className="space-y-4">
        <p className="text-[10px] text-ash-500 font-display font-bold uppercase tracking-wider border-b border-border-subtle pb-2">
          {t('missions.access.authorized')}
        </p>
        <div className="flex flex-wrap gap-2">
          {groups
            .filter((g) => (g.unlockedCampaigns || []).includes(campaign.id))
            .map((g) => (
              <div
                key={g.id}
                className="flex items-center gap-2 bg-primary/5 rounded-sm pr-1"
              >
                <span className="text-[10px] font-display font-bold text-primary/80 px-2 py-1 uppercase tracking-wider">
                  {t('missions.access.squadShort')} {g.name}
                </span>
                <button
                  onClick={() => handleUnlockForGroup(g.id, false)}
                  className="p-1 text-primary/40 hover:text-red-500 text-xs"
                ><MIcon name="close" /></button>
              </div>
            ))}
          {allCharacters
            .filter((c) => (c.character.unlockedCampaigns || []).includes(campaign.id))
            .map((c) => (
              <div
                key={c.character.id}
                className="flex items-center gap-2 bg-white/5 rounded-sm pr-1"
              >
                <span className="text-[10px] font-display font-bold text-ash-400 px-2 py-1 uppercase tracking-wider">
                  {t('missions.access.agentShort')} {c.character.codinome}
                </span>
                <button
                  onClick={() =>
                    handleUnlockForCharacter(c.account.uid, c.character.id, false)
                  }
                  className="p-1 text-bone/20 hover:text-red-500 text-xs"
                ><MIcon name="close" /></button>
              </div>
            ))}
          {groups.filter((g) => (g.unlockedCampaigns || []).includes(campaign.id)).length === 0 &&
            allCharacters.filter((c) =>
              (c.character.unlockedCampaigns || []).includes(campaign.id)
            ).length === 0 && (
              <p className="text-[10px] text-ash-500 uppercase tracking-wider">
                {t('missions.access.none')}
              </p>
            )}
        </div>
      </div>

      <div className="space-y-4">
        <p className="text-[10px] text-phosphor-500/50 font-display font-bold uppercase tracking-wider border-b border-phosphor-500/10 pb-2">
          {t('missions.access.active')}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <select
            className="w-full bg-phosphor-500/5 text-[10px] font-display font-bold text-phosphor-500 p-3 outline-none rounded-sm transition appearance-none cursor-pointer"
            onChange={(e) => e.target.value && handleAssignGroup(e.target.value)}
            value=""
          >
            <option value="">{t('missions.access.assignSquad')}</option>
            {groups
              .filter((g) => g.campaignId !== campaign.id)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
          </select>
          <select
            className="w-full bg-phosphor-500/5 text-[10px] font-display font-bold text-phosphor-500 p-3 outline-none rounded-sm transition appearance-none cursor-pointer"
            onChange={(e) => {
              if (!e.target.value) return;
              const [uid, charId] = e.target.value.split('|');
              handleAssignCharacter(uid, charId);
            }}
            value=""
          >
            <option value="">{t('missions.access.assignAgent')}</option>
            {allCharacters
              .filter((c) => c.character.campaignId !== campaign.id)
              .map((c) => (
                <option
                  key={`${c.account.uid}_${c.character.id}`}
                  value={`${c.account.uid}|${c.character.id}`}
                >
                  {c.character.codinome}
                </option>
              ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          {groups
            .filter((g) => g.campaignId === campaign.id)
            .map((g) => (
              <div
                key={g.id}
                className="flex items-center gap-1 bg-phosphor-500/10 text-phosphor-500 rounded-sm pr-1 animate-led"
              >
                <span className="text-[10px] font-display font-bold px-3 py-1 uppercase tracking-wider">
                  {t('missions.access.operating')} {g.name}
                </span>
                <button
                  onClick={() => handleUnassignGroup(g.id)}
                  className="p-1 text-phosphor-500/40 hover:text-red-500 text-xs"
                  title={t('missions.access.removeFromField')}
                ><MIcon name="close" /></button>
              </div>
            ))}
          {allCharacters
            .filter((c) => c.character.campaignId === campaign.id)
            .map((c) => (
              <div
                key={c.character.id}
                className="flex items-center gap-1 bg-phosphor-500/10 text-phosphor-500 rounded-sm pr-1 animate-led"
              >
                <span className="text-[10px] font-display font-bold px-3 py-1 uppercase tracking-wider">
                  {t('missions.access.operating')} {c.character.codinome}
                </span>
                <button
                  onClick={() => handleUnassignCharacter(c.account.uid, c.character.id)}
                  className="p-1 text-phosphor-500/40 hover:text-red-500 text-xs"
                  title={t('missions.access.removeFromField')}
                ><MIcon name="close" /></button>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
