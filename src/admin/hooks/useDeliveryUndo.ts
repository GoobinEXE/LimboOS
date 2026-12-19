import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { activityLogger } from '../../services/ActivityLogger';
import { intelService } from '../../services/IntelService';
import { userService } from '../../services/UserService';
import { useToast } from '../components/ToastProvider';
import type { DeliveryReceipt } from '../components/IntelDistributionDrawer';

/** Toast com "Desfazer" depois de entregar documento ou conquista (push já enviado não é recolhido). */
export function useDeliveryUndo() {
  const { t } = useTranslation('admin');
  const toast = useToast();

  return useCallback(
    (receipt: DeliveryReceipt | undefined, campaignId?: string | null) => {
      if (!receipt || receipt.ids.length === 0) return;
      const agents = new Set(receipt.ids.map((r) => `${r.uid}_${r.characterId}`)).size;
      const undo = async () => {
        try {
          for (const { uid, characterId, docId } of receipt.ids) {
            if (receipt.kind === 'intel') await intelService.revokeIntel(uid, characterId, docId);
            else await userService.revokeUserAchievement(uid, characterId, docId);
          }
          activityLogger.logAdmin(
            'mestre',
            'delivery_undo',
            `Desfez entrega de ${receipt.kind === 'intel' ? 'intel' : 'conquista'} para ${agents} agente(s)`,
            { kind: receipt.kind, ids: receipt.ids, ...(campaignId ? { campaignId } : {}) },
          );
          toast.success(t('live.undo.done', { n: agents }));
        } catch (err) {
          console.error('[useDeliveryUndo] undo failed:', err);
          toast.error(t('live.undo.fail'));
        }
      };
      toast.success(t('live.undo.delivered', { n: agents }), {
        durationMs: 8000,
        action: { label: t('common.undo'), onClick: undo },
      });
    },
    [t, toast],
  );
}
