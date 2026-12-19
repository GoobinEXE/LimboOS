import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Group } from '../../../types/player';
import { AdminScopeProvider, useAdminScope } from '../../context/AdminScopeContext';
import type { TableInventory } from '../../hooks/useTableInventory';
import IntelDistributionDrawer, { type DeliveryReceipt } from '../IntelDistributionDrawer';
import LiveDeliverDrawer from '../LiveDeliverDrawer';
import SmsDistributionDrawer from '../SmsDistributionDrawer';
import type { TableMember } from './tableMembers';
import type { TableDeliverKind } from './tableView';

export interface TableDeliverRequest {
  kind: TableDeliverKind;
  members: TableMember[];
}

interface TableDeliverProps extends TableDeliverRequest {
  group: Group;
  inventory: TableInventory;
  onClose: () => void;
  onDone: (receipt?: DeliveryReceipt) => void;
}

/** Abre a gaveta de entrega do painel com os agentes escolhidos desta mesa, e só eles. */
export default function TableDeliver({ kind, members, group, inventory, onClose, onDone }: TableDeliverProps) {
  const { t } = useTranslation('admin');
  const adminScope = useAdminScope();
  const campaignId = group.campaignId || undefined;
  const targets = useMemo(
    () => members.map(({ uid, characterId, codinome }) => ({ uid, characterId, label: codinome })),
    [members],
  );

  /** Quantos dos alvos já têm cada documento. */
  const ownedCountById = useMemo(() => {
    const counts: Record<string, number> = {};
    members.forEach((m) =>
      inventory.byMember.get(m.key)?.forEach((_, id) => {
        counts[id] = (counts[id] ?? 0) + 1;
      }),
    );
    return counts;
  }, [members, inventory.byMember]);

  if (kind === 'intel' || kind === 'video') {
    return (
      <IntelDistributionDrawer
        title={kind === 'video' ? t('deliver.kind.video') : t('table.docs.deliverTitle')}
        targets={targets}
        character={members.length === 1 ? members[0].character : undefined}
        campaignId={campaignId}
        ownedCountById={ownedCountById}
        broadcastMode={kind === 'video'}
        onClose={onClose}
        onSuccess={onDone}
      />
    );
  }

  if (kind === 'sms') {
    return (
      <SmsDistributionDrawer
        title={t('deliver.kind.sms')}
        subtitle={t('deliver.sms.squadLine', { name: group.name })}
        missionId={campaignId}
        targets={members.map((m) => ({
          uid: m.uid,
          characterId: m.characterId,
          codinome: m.codinome,
          phoneNumber: m.character.phoneNumber,
          groupId: group.id,
          groupName: group.name,
          label: m.codinome,
        }))}
        onClose={onClose}
        onSuccess={() => onDone()}
        logAction="npc_sms_distributed"
        logContext={`Distribuição de torpedos para o grupo ${group.name}`}
      />
    );
  }

  // O aviso push oferece "todos da pasta" ao dono; daqui só se fala com a mesa.
  return (
    <AdminScopeProvider value={{ ...adminScope, isOwner: kind === 'push' ? false : adminScope.isOwner }}>
      <LiveDeliverDrawer
        kind={kind}
        targets={members.map(({ uid, characterId, character, codinome }) => ({ uid, characterId, character, label: codinome }))}
        groupId={group.id}
        missionId={null}
        onClose={onClose}
        onSuccess={onDone}
      />
    </AdminScopeProvider>
  );
}
