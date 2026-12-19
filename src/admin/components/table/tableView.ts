import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { Campaign } from '../../../data/campaigns';
import { activityLogger } from '../../../services/ActivityLogger';
import { groupService } from '../../../services/GroupService';
import type { Group } from '../../../types/player';
import type { TableInventory } from '../../hooks/useTableInventory';
import { useToast } from '../ToastProvider';
import type { TableMember } from './tableMembers';

export type TableDeliverKind = 'intel' | 'achievements' | 'sms' | 'video' | 'push';

/** O que toda aba da página da mesa recebe. `members` já é só quem tem vaga. */
export interface TableView {
  group: Group;
  /** Missão ativa da mesa; null quando não há ou quando não está ao alcance. */
  campaign: Campaign | null;
  campaigns: Campaign[];
  members: TableMember[];
  /** Vagas cujo agente foi arquivado, apagado ou está fora do alcance. */
  unresolved: number;
  inventory: TableInventory;
  now: number;
  deliver: (kind: TableDeliverKind, members: TableMember[]) => void;
}

/** Grava campos da mesa, registra no log e avisa quando falha. Devolve se gravou. */
export function usePatchTable(group: Group) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const { id, name, campaignId } = group;
  return useCallback(
    async (patch: Partial<Group>, logMessage: string): Promise<boolean> => {
      try {
        await groupService.updateGroup(id, patch);
        activityLogger.logAdmin('mestre', 'group_updated', `${name}: ${logMessage}`, {
          groupId: id,
          ...(campaignId ? { campaignId } : {}),
        });
        return true;
      } catch (err) {
        console.error('[Mesa] gravar:', err);
        toast.error(t('table.saveFail'));
        return false;
      }
    },
    [id, name, campaignId, t, toast],
  );
}
