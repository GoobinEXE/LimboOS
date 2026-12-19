import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { subscribeToQrRedirects, saveQrRedirect, deleteQrRedirect } from '../../store/firestore';
import { activityLogger } from '../../services/ActivityLogger';
import { useModal } from './ConfirmModal';
import { useToast } from './ToastProvider';
import { useListControls } from '../hooks/useListControls';
import { format } from 'date-fns';
import Screw from '../../components/player/Screw';
import { intelService } from '../../services/IntelService';
import { intelRegistry } from '../../data/intel_registry';
import type { IntelItem } from '../../types/intel';
import { previewFromIntel } from './assets/previews';
import AssetThumb from './assets/AssetThumb';
import { useAssetLightbox } from './assets/AssetLightbox';
import { matchesIntelScope, type CampaignScope } from '../lib/campaignResources';
import MIcon from './MIcon';

interface QrRedirect {
  sourceId: string;
  targetId: string;
  updatedAt: any;
  reason?: string;
}

export default function RedirectsPanel({
  embedded = false,
  campaignScope = 'all',
}: {
  embedded?: boolean;
  /** Filtro de missão de Conteúdo: vale pela intel de destino (destino inexistente só em "todas"). */
  campaignScope?: CampaignScope;
}) {
  const { t } = useTranslation('admin');
  const [redirects, setRedirects] = useState<QrRedirect[]>([]);
  const [loading, setLoading] = useState(true);
  const list = useListControls<QrRedirect, 'default'>({ storageKey: 'redirects', defaultSort: 'default', sorters: { default: null } });
  const search = list.query;
  const setSearch = list.setQuery;
  const [newSourceId, setNewSourceId] = useState('');
  const [newTargetId, setNewTargetId] = useState('');
  const [newReason, setNewReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const { showAlert, showConfirm, modal } = useModal();
  const toast = useToast();
  const [intelItems, setIntelItems] = useState<IntelItem[]>(() => intelRegistry.getAll());

  useEffect(() => intelService.subscribeToIntelRegistry(setIntelItems), []);

  /** Destino do QR resolvido para o título da intel (o mestre não precisa decorar ids). */
  const intelById = useMemo(() => {
    const map = new Map<string, IntelItem>();
    intelItems.forEach((item) => map.set(item.id, item));
    return map;
  }, [intelItems]);
  const { openAsset, lightbox } = useAssetLightbox();
  /** Miniatura clicável da intel de um id (origem ou destino); nada quando o id não aponta para intel. */
  const intelThumb = (id: string) => {
    const item = intelById.get(id);
    if (!item) return null;
    const preview = previewFromIntel(item);
    return <AssetThumb preview={preview} size="md" onOpen={() => openAsset([preview], preview.id)} />;
  };
  const targetMatch = newTargetId.trim() ? intelById.get(newTargetId.trim()) : undefined;

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToQrRedirects((data) => {
      setRedirects(data as QrRedirect[]);
      setLoading(false);
    });
    return unsub;
  }, []);

  const handleAddRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSourceId || !newTargetId) return;
    setIsSaving(true);
    try {
      // A campanha do redirect é a do item de destino (quem vê o QR vê o item).
      const targetCampaign = intelRegistry.get(newTargetId.trim())?.campaignId ?? null;
      await saveQrRedirect(newSourceId.trim(), newTargetId.trim(), newReason.trim(), targetCampaign);
      activityLogger.logAdmin('mestre', 'qr_redirect_add', `Criou redirecionamento: ${newSourceId} -> ${newTargetId}`, { sourceId: newSourceId, targetId: newTargetId });
      setNewSourceId('');
      setNewTargetId('');
      setNewReason('');
      showAlert(t('common.success'), t('redirects.saved'));
    } catch (err) {
      console.error('Error saving redirect:', err);
      showAlert(t('common.error'), t('redirects.saveFail'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (r: QrRedirect) => {
    const { sourceId } = r;
    const ok = await showConfirm(
      t('redirects.removeTitle'),
      t('redirects.removeBody', { sourceId }),
      t('redirects.removeAction'),
    );
    if (!ok) return;
    try {
      await deleteQrRedirect(sourceId);
      activityLogger.logAdmin('mestre', 'qr_redirect_remove', `Removeu redirecionamento: ${sourceId}`, { sourceId });
      toast.info(t('redirects.removed'), {
        durationMs: 8000,
        action: {
          label: t('common.undo'),
          onClick: async () => {
            try {
              await saveQrRedirect(r.sourceId, r.targetId, r.reason, intelRegistry.get(r.targetId)?.campaignId ?? null);
              activityLogger.logAdmin('mestre', 'qr_redirect_add', `Restaurou redirecionamento: ${r.sourceId} -> ${r.targetId}`, { sourceId: r.sourceId, targetId: r.targetId });
            } catch (err) {
              console.error('Error restoring redirect:', err);
              showAlert(t('common.error'), t('redirects.restoreFail'));
            }
          },
        },
      });
      // Real-time listener handles state update
    } catch (err) {
      console.error('Error deleting redirect:', err);
      showAlert(t('common.error'), t('redirects.removeFail'));
    }
  };

  const filteredRedirects = redirects.filter(r => {
    if (campaignScope !== 'all') {
      const target = intelById.get(r.targetId);
      if (!target || !matchesIntelScope(target, campaignScope)) return false;
    }
    return (r.sourceId || '').toLowerCase().includes(search.toLowerCase()) || 
    (r.targetId || '').toLowerCase().includes(search.toLowerCase()) ||
    (intelById.get(r.targetId)?.title || '').toLowerCase().includes(search.toLowerCase()) ||
    (r.reason || '').toLowerCase().includes(search.toLowerCase());
  });

  return (
    <section className="space-y-8">
      {modal}
      {lightbox}
      {!embedded && (
      <div className="flex items-center gap-4">
        <div className="w-1.5 h-7 rounded-inset bg-phosphor-500 animate-led" />
        <h2 className="font-black uppercase tracking-wider text-lg text-bone">
          {t('redirects.heading')}
        </h2>
        <span className="text-[10px] font-bold text-ash-500 tracking-wider uppercase">
          {t('redirects.activeCount', { n: redirects.length })}
        </span>
      </div>
      )}
      {embedded && (
        <p className="text-[10px] font-display font-bold text-ash-500 uppercase tracking-wider">
          {t('redirects.embeddedHint', { n: redirects.length })}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Form Column */}
        <div className="lg:col-span-1">
          <div className="bg-seam p-8 rounded-card machined-edge space-y-8 relative overflow-hidden">
            <div className="flex items-center gap-3 border-b border-border-subtle pb-6">
              <MIcon name="add_link" className="text-phosphor-500 text-2xl" />
              <h3 className="font-black text-xs uppercase tracking-wider text-bone">{t('redirects.inject')}</h3>
            </div>
            
            <form onSubmit={handleAddRedirect} className="space-y-6 relative z-10">
              <div className="space-y-2">
                <label className="block text-[10px] font-black uppercase tracking-[0.1em] text-ash-500">{t('redirects.sourceId')}</label>
                <input
                  type="text"
                  required
                  value={newSourceId}
                  onChange={(e) => setNewSourceId(e.target.value)}
                  placeholder={t('redirects.sourcePlaceholder')}
                  className="w-full bg-black/40 text-[11px] font-mono font-bold uppercase tracking-wider outline-none text-phosphor-400 px-4 py-3 rounded-sm transition"
                />
              </div>
              <div className="space-y-2">
                <label className="block text-[10px] font-black uppercase tracking-[0.1em] text-ash-500">{t('redirects.targetId')}</label>
                <input
                  type="text"
                  required
                  value={newTargetId}
                  onChange={(e) => setNewTargetId(e.target.value)}
                  placeholder={t('redirects.targetPlaceholder')}
                  list="qr-intel-targets"
                  autoComplete="off"
                  className="w-full bg-black/40 text-[11px] font-mono font-bold tracking-wider outline-none text-primary px-4 py-3 rounded-sm transition focus:bg-accent-10"
                />
                <datalist id="qr-intel-targets">
                  {intelItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </datalist>
                {targetMatch && <div className="pt-1">{intelThumb(targetMatch.id)}</div>}
                {newTargetId.trim() ? (
                  <p
                    className={`flex items-center gap-1.5 text-[11px] ${
                      targetMatch ? 'text-phosphor-400' : 'text-amber-300/90'
                    }`}
                    role="status"
                  >
                    <MIcon name={targetMatch ? 'check_circle' : 'help'} className="text-sm" />
                    {targetMatch ? targetMatch.title : t('redirects.targetUnknown')}
                  </p>
                ) : (
                  <p className="text-xs leading-relaxed text-ash-500">{t('redirects.targetHint')}</p>
                )}
              </div>
              <div className="space-y-2">
                <label className="block text-[10px] font-black uppercase tracking-[0.1em] text-ash-500">{t('redirects.notes')}</label>
                <textarea
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  placeholder={t('redirects.notePlaceholder')}
                  rows={2}
                  className="w-full bg-surface-sunken text-xs leading-relaxed text-bone px-4 py-3 outline-none rounded-sm resize-none transition"
                />
              </div>
              <button
                type="submit"
                disabled={isSaving}
                className="w-full bg-phosphor-600 hover:bg-phosphor-500 text-bone py-4 font-black text-[10px] uppercase tracking-[0.12em] transition rounded-sm active:translate-y-px disabled:opacity-40"
              >
                {isSaving ? t('redirects.syncing') : t('redirects.linkAction')}
              </button>
            </form>

            <div className="bg-surface-sunken p-5 rounded-card machined-edge">
              <p className="text-xs text-ash-500 leading-relaxed">
                <span className="text-phosphor-500 font-bold">LOG:</span> {t('redirects.help')}
              </p>
            </div>
          </div>
        </div>

        {/* List Column */}
        <div className="lg:col-span-2">
          <div className="bg-seam rounded-card machined-edge flex flex-col min-h-[500px] overflow-hidden">
            <div className="p-6 border-b-4 border-seam bg-black/40 flex items-center justify-between">
              <h3 className="font-black text-[10px] uppercase tracking-[0.12em] text-ash-500">{t('redirects.activeGrid')}</h3>
              <div className="relative">
                 <MIcon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-ash-700 text-xs" />
                 <input
                   type="text"
                   placeholder={t('redirects.search')}
                   value={search}
                   onChange={(e) => setSearch(e.target.value)}
                   className="bg-black/60 text-[10px] font-black uppercase tracking-wider focus:ring-1 focus:ring-phosphor-500 placeholder:text-ash-900 text-bone px-10 py-2 w-56 rounded-sm transition"
                 />
              </div>
            </div>
            
            <div className="flex-1 overflow-y-auto bg-black/20 custom-scrollbar">
              {loading ? (
                <div className="p-24 text-center">
                  <MIcon name="sync" className="text-3xl text-phosphor-900 animate-spin block mb-4" />
                  <p className="font-black text-xs text-ash-700 tracking-[0.12em]">{t('redirects.loading')}</p>
                </div>
              ) : filteredRedirects.length === 0 ? (
                <div className="p-24 text-center text-ash-500">
                  <MIcon name="link_off" className="text-6xl block mb-4 text-ash-700" />
                  <p className="font-black text-sm uppercase tracking-[0.12em]">{t('redirects.empty')}</p>
                </div>
              ) : (
                <div className="divide-y divide-white/5">
                  {filteredRedirects.map((r) => (
                    <div key={r.sourceId} className="p-6 hover:bg-primary/5 transition group">
                      <div className="flex items-center justify-between gap-6">
                        <div className="flex items-center gap-8 flex-1">
                          <div className="flex flex-col gap-2">
                            <p className="text-[10px] font-black text-ash-700 uppercase tracking-wider">{t('redirects.origin')}</p>
                            {intelThumb(r.sourceId)}
                            <code className="text-[11px] font-mono bg-black px-4 py-2 text-phosphor-400 transition rounded-sm font-black">
                              {r.sourceId}
                            </code>
                          </div>
                          <div className="pt-4">
                             <MIcon name="double_arrow" className="text-ash-800 text-2xl group-hover:text-primary transition-colors" />
                          </div>
                          <div className="flex flex-col gap-2">
                            <p className="text-[10px] font-black text-ash-700 uppercase tracking-wider">{t('redirects.destination')}</p>
                            {intelThumb(r.targetId)}
                            <code className="text-[11px] font-mono bg-black px-4 py-2 text-primary transition rounded-sm font-black group-hover:bg-accent-10">
                              {r.targetId}
                            </code>
                            <p
                              className={`text-[11px] truncate max-w-[14rem] ${
                                intelById.has(r.targetId) ? 'text-ash-300' : 'text-amber-300/90'
                              }`}
                            >
                              {intelById.get(r.targetId)?.title || t('redirects.targetUnknown')}
                            </p>
                          </div>
                          <div className="flex-1 min-w-0 ml-4 pt-4">
                            {r.reason && (
                              <p className="text-[10px] text-ash-500 font-bold uppercase tracking-tight truncate group-hover:text-ash-300" title={r.reason}>"{r.reason}"</p>
                            )}
                            <p className="text-[10px] font-black text-ash-800 mt-2 uppercase tracking-wider">
                              {t('redirects.synced')} {r.updatedAt?.toDate ? format(r.updatedAt.toDate(), 'dd/MM/yy HH:mm') : '---'}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() => handleDelete(r)}
                          className="w-10 h-10 flex items-center justify-center text-ash-800 hover:text-red-500 hover:bg-red-500/10 transition opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 pointer-coarse:text-ash-500 rounded-sm"
                          title={t('redirects.deleteTitle')}
                        ><MIcon name="delete" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            
            <div className="bg-black/40 border-t-4 border-seam p-6 px-10 flex justify-between items-center shrink-0">
               <div className="flex items-center gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-phosphor-500 animate-led shadow-[0_0_5px_rgba(86,185,75,0.6)]" />
                  <span className="text-[10px] font-black uppercase tracking-[0.1em] text-ash-500">{t('redirects.integrity')}</span>
               </div>
               <span className="text-[10px] font-black text-ash-800 uppercase tracking-wider">RM-REDIRECT-SYS-v4</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
