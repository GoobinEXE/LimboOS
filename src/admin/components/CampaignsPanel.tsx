import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import Screw from '../../components/player/Screw';
import { db } from '../../lib/firebase';
import {
  collection,
  onSnapshot,
  doc,
  setDoc,
  deleteDoc,
  serverTimestamp,
  updateDoc,
  writeBatch,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import { Campaign, campaigns as initialCampaigns } from '../../data/campaigns';
import { Group, MasterAccount, CharacterData } from '../../types/player';
import { activityLogger } from '../../services/ActivityLogger';
import { useModal } from './ConfirmModal';
import { intelRegistry } from '../../data/intel_registry';
import { userService } from '../../services/UserService';
import CampaignInventoryModal from './CampaignInventoryModal';
import MediaSelectorModal from './MediaSelectorModal';
import { MediaAsset } from '../../types/media';

export default function CampaignsPanel() {
  const { showAlert, showConfirm, modal } = useModal();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [persistentItems, setPersistentItems] = useState<string[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [users, setUsers] = useState<MasterAccount[]>([]);
  const [allCharacters, setAllCharacters] = useState<
    { account: MasterAccount; character: CharacterData }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<Partial<Campaign> | null>(null);
  const [isMediaSelectorOpen, setIsMediaSelectorOpen] = useState(false);

  const [showItemsModal, setShowItemsModal] = useState(false);
  const [itemSearch, setItemSearch] = useState('');

  const [showInventoryModal, setShowInventoryModal] = useState<Campaign | null>(null);

  useEffect(() => {
    const unsubCampaigns = onSnapshot(
      collection(db, 'campaigns'),
      (snap) => {
        const list: Campaign[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Campaign));
        if (list.length === 0 && initialCampaigns.length > 0) {
          initializeCampaignsFromData();
        }
        setCampaigns(list);
        setLoading(false);
      },
      (err) => {
        console.warn('[CampaignsPanel] campaigns listener error:', err);
        setCampaigns(initialCampaigns);
        setLoading(false);
      },
    );

    const unsubSettings = onSnapshot(doc(db, 'system', 'campaignSettings'), (snap) => {
      if (snap.exists()) {
        setPersistentItems(snap.data().persistentItemIds || []);
      }
    });

    const unsubGroups = onSnapshot(collection(db, 'groups'), (snap) => {
      const list: Group[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Group));
      setGroups(list);
    });

    // Fetch initial batch of agents (non-realtime for scalability)
    fetchInitialAgents();

    return () => {
      unsubCampaigns();
      unsubSettings();
      unsubGroups();
    };
  }, []);

  const fetchInitialAgents = async () => {
    try {
      // Just fetch the most recent 50 agents to populate selectors
      const result = await userService.fetchUsersPage(50);
      setUsers(result.users as MasterAccount[]);

      const charPromises = result.users.map((u) => userService.fetchCharactersForUser(u.uid));
      const charResults = await Promise.all(charPromises);

      const combined: { account: MasterAccount; character: CharacterData }[] = [];
      result.users.forEach((acc, i) => {
        charResults[i].forEach((char) => {
          if (!char.archived && acc.role !== 'admin') {
            combined.push({ account: acc as MasterAccount, character: char });
          }
        });
      });
      setAllCharacters(combined);
    } catch (err) {
      console.error('Erro ao carregar agentes iniciais:', err);
    }
  };

  const initializeCampaignsFromData = async () => {
    const batch = writeBatch(db);
    initialCampaigns.forEach((c) => {
      batch.set(doc(db, 'campaigns', c.id), c);
    });
    await batch.commit();
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCampaign?.name || !editingCampaign?.id) return;

    try {
      await setDoc(
        doc(db, 'campaigns', editingCampaign.id),
        {
          ...editingCampaign,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      activityLogger.logAdmin(
        'gm.mpg',
        'campaign_saved',
        `Campanha salva: ${editingCampaign.name}`,
      );
      setIsEditing(false);
      setEditingCampaign(null);
    } catch (error) {
      console.error('Erro ao salvar campanha:', error);
      showAlert('Erro', 'Não foi possível salvar a campanha.');
    }
  };

  const handleDeleteCampaign = async (id: string) => {
    const ok = await showConfirm(
      'Apagar Missão',
      'Tem certeza que deseja apagar esta missão?',
      'Apagar',
    );
    if (!ok) return;

    try {
      await deleteDoc(doc(db, 'campaigns', id));
      activityLogger.logAdmin('gm.mpg', 'campaign_deleted', `Campanha removida: ${id}`);
    } catch (error) {
      console.error('Erro ao deletar campanha:', error);
      showAlert('Erro', 'Falha ao remover campanha.');
    }
  };

  const togglePersistentItem = async (itemId: string) => {
    const newList = persistentItems.includes(itemId)
      ? persistentItems.filter((id) => id !== itemId)
      : [...persistentItems, itemId];

    try {
      await setDoc(
        doc(db, 'system', 'campaignSettings'),
        {
          persistentItemIds: newList,
        },
        { merge: true },
      );
      setPersistentItems(newList);
    } catch (error) {
      console.error('Erro ao atualizar itens persistentes:', error);
    }
  };

  const handleUnlockForGroup = async (groupId: string, campaignId: string, unlock: boolean) => {
    try {
      await updateDoc(doc(db, 'groups', groupId), {
        unlockedCampaigns: unlock ? arrayUnion(campaignId) : arrayRemove(campaignId),
      });
      showAlert('Sucesso', unlock ? 'Missão desbloqueada para o grupo.' : 'Acesso removido.');
    } catch (err) {
      console.error(err);
      showAlert('Erro', 'Falha ao gerenciar acesso.');
    }
  };

  const handleAssignGroup = async (groupId: string, campaignId: string) => {
    try {
      await updateDoc(doc(db, 'groups', groupId), { campaignId });
      showAlert('Sucesso', 'Esquadrão enviado para a missão (Ativa).');
    } catch (err) {
      console.error(err);
      showAlert('Erro', 'Falha na atribuição.');
    }
  };

  const handleUnlockForCharacter = async (
    uid: string,
    charId: string,
    campaignId: string,
    unlock: boolean,
  ) => {
    try {
      await updateDoc(doc(db, 'users', uid, 'characters', charId), {
        unlockedCampaigns: unlock ? arrayUnion(campaignId) : arrayRemove(campaignId),
      });
      showAlert('Sucesso', unlock ? 'Missão desbloqueada para o agente.' : 'Acesso removido.');
    } catch (err) {
      console.error(err);
      showAlert('Erro', 'Falha ao gerenciar acesso.');
    }
  };

  const handleAssignCharacter = async (uid: string, charId: string, campaignId: string) => {
    try {
      await updateDoc(doc(db, 'users', uid, 'characters', charId), { campaignId });
      showAlert('Sucesso', 'Agente enviado para a missão (Ativa).');

      setAllCharacters((prev) =>
        prev.map((c) =>
          c.character.id === charId ? { ...c, character: { ...c.character, campaignId } } : c,
        ),
      );
    } catch (err) {
      console.error(err);
      showAlert('Erro', 'Falha na atribuição.');
    }
  };

  if (loading)
    return (
      <div className="p-24 text-center animate-pulse font-display font-bold text-primary text-xs uppercase tracking-[0.4em]">
        Sincronizando Missões...
      </div>
    );

  const allRegistryIntel = intelRegistry.getAll();

  const handleMediaSelect = (asset: MediaAsset) => {
    if (!editingCampaign) return;
    setEditingCampaign({ ...editingCampaign, imageUrl: asset.url });
  };

  return (
    <div className="space-y-8 font-sans">
      {modal}

      <MediaSelectorModal
        isOpen={isMediaSelectorOpen}
        onClose={() => setIsMediaSelectorOpen(false)}
        onSelect={handleMediaSelect}
        title="Selecionar Capa da Missão"
        allowedTypes={['image']}
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-1.5 h-8 bg-primary shadow-[0_0_10px_rgba(255,140,0,0.4)]" />
          <div>
            <h2 className="font-display font-bold uppercase tracking-widest text-lg text-white">
              Centro de Comando
            </h2>
            <p className="text-[10px] font-display font-bold text-industrial-silver/40 uppercase tracking-widest mt-1">
              Gestão de Instâncias e Missões Ativas
            </p>
          </div>
        </div>
        <div className="flex gap-4">
          <button
            onClick={() => setShowItemsModal(true)}
            className="flex items-center gap-3 bg-surface-container-high text-industrial-silver/60 px-6 py-3 rounded-sm font-display font-bold text-[11px] tracking-widest hover:bg-white/5 transition-all border border-white/5 active:scale-95 uppercase"
          >
            <span className="material-symbols-outlined text-base">inventory_2</span>
            Itens Persistentes
          </button>
          <button
            onClick={() => {
              setEditingCampaign({
                id: `new-mission-${Date.now()}`,
                name: '',
                description: '',
                location: '',
                year: '2026',
                rpgSystem: 'Cyberpunk Red',
                status: 'Ativa',
                imageUrl: '',
              });
              setIsEditing(true);
            }}
            className="flex items-center gap-3 bg-primary text-black px-6 py-3 rounded-sm font-display font-bold text-[11px] tracking-widest hover:bg-primary-container transition-all active:scale-95 glow-orange shadow-lg uppercase"
          >
            <span className="material-symbols-outlined text-base">add_circle</span>
            Nova Missão
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {campaigns.map((campaign) => (
          <div
            key={campaign.id}
            className="bg-surface-container-low border border-primary/10 overflow-hidden group hover:border-primary/30 transition-all shadow-2xl relative"
          >
            <div className="h-48 bg-black relative overflow-hidden">
              {campaign.imageUrl ? (
                <img
                  src={campaign.imageUrl}
                  alt={campaign.name}
                  className="w-full h-full object-cover opacity-40 grayscale group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700"
                  onError={(e) => {
                    e.currentTarget.src =
                      'https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=800&auto=format&fit=crop';
                  }}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-industrial-silver/5 bg-surface-container-high">
                  <span className="material-symbols-outlined text-7xl">map</span>
                </div>
              )}
              <div className="absolute inset-0 bg-linear-to-t from-surface-container-low via-surface-container-low/20 to-transparent" />

              <div className="absolute bottom-6 left-6 right-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-2 h-2 rounded-full bg-primary animate-pulse glow-orange" />
                    <p className="text-[10px] font-display font-bold text-primary/70 uppercase tracking-[0.2em]">
                      {campaign.rpgSystem}
                    </p>
                  </div>
                </div>
                <div className="flex justify-between items-end">
                  <h3 className="font-display font-bold text-3xl text-white uppercase tracking-tighter group-hover:text-primary transition-colors leading-none">
                    {campaign.name}
                  </h3>
                  <button
                    onClick={() => setShowInventoryModal(campaign)}
                    className="flex items-center gap-2 bg-primary/20 text-primary border border-primary/30 px-3 py-1.5 rounded-sm hover:bg-primary hover:text-black transition-all font-display font-bold text-[9px] uppercase tracking-widest"
                  >
                    <span className="material-symbols-outlined text-xs">folder_open</span>{' '}
                    Inventário
                  </button>
                </div>
              </div>

              <div className="absolute top-6 right-6 flex gap-2 opacity-0 group-hover:opacity-100 transition-all translate-y-2 group-hover:translate-y-0">
                <button
                  onClick={() => {
                    setEditingCampaign(campaign);
                    setIsEditing(true);
                  }}
                  className="w-10 h-10 bg-black/60 backdrop-blur-md border border-white/10 rounded-sm flex items-center justify-center text-industrial-silver/40 hover:text-primary transition-all active:scale-90"
                >
                  <span className="material-symbols-outlined text-xl">edit_note</span>
                </button>
                <button
                  onClick={() => handleDeleteCampaign(campaign.id)}
                  className="w-10 h-10 bg-black/60 backdrop-blur-md border border-white/10 rounded-sm flex items-center justify-center text-industrial-silver/40 hover:text-red-500 transition-all active:scale-90"
                >
                  <span className="material-symbols-outlined text-xl">delete</span>
                </button>
              </div>
            </div>

            <div className="p-8 space-y-8">
              <p className="text-[12px] text-industrial-silver/50 italic line-clamp-2 leading-relaxed font-sans">
                {campaign.description}
              </p>

              <div className="flex items-center justify-between text-[10px] font-display font-bold text-industrial-silver/30 uppercase border-y border-white/5 py-4 tracking-widest gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-base text-industrial-silver/20">
                    location_on
                  </span>{' '}
                  {campaign.location}
                </div>
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-base text-industrial-silver/20">
                    schedule
                  </span>{' '}
                  {campaign.year}
                </div>
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-base text-industrial-silver/20">
                    devices
                  </span>
                  {campaign.playerType === 'nokia' ? 'NOKIA 2280' : 'WALKMAN'}
                </div>
                <span
                  className={`px-3 py-1 rounded-sm border font-display font-bold ${
                    campaign.status === 'Ativa'
                      ? 'border-emerald-500/20 text-emerald-500 bg-emerald-500/5'
                      : campaign.status === 'Bloqueada'
                        ? 'border-red-500/20 text-red-500 bg-red-500/5'
                        : 'border-white/5 text-industrial-silver/30'
                  }`}
                >
                  {campaign.status.toUpperCase()}
                </span>
              </div>

              <div className="space-y-6 pt-2">
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/5" />
                  <span className="text-[9px] font-display font-bold text-industrial-silver/20 uppercase tracking-[0.3em]">
                    Vínculos de Rede
                  </span>
                  <div className="h-px flex-1 bg-white/5" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-[8px] text-industrial-silver/30 font-display font-bold uppercase tracking-widest">
                      Autorizar Missão para Esquadrão
                    </p>
                    <select
                      className="w-full bg-surface-container-lowest border border-white/5 text-[10px] font-display font-bold text-primary p-3 outline-none rounded-sm focus:border-primary/40 transition-all appearance-none cursor-pointer shadow-inner"
                      onChange={(e) =>
                        e.target.value && handleUnlockForGroup(e.target.value, campaign.id, true)
                      }
                      value=""
                    >
                      <option value="">Autorizar para Esquadrão...</option>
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
                    <p className="text-[8px] text-industrial-silver/30 font-display font-bold uppercase tracking-widest">
                      Autorizar Missão para Agente
                    </p>
                    <select
                      className="w-full bg-surface-container-lowest border border-white/5 text-[10px] font-display font-bold text-primary p-3 outline-none rounded-sm focus:border-primary/40 transition-all appearance-none cursor-pointer shadow-inner"
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const [uid, charId] = e.target.value.split('|');
                        handleUnlockForCharacter(uid, charId, campaign.id, true);
                      }}
                      value=""
                    >
                      <option value="">Autorizar para Agente...</option>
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
                  <p className="text-[8px] text-industrial-silver/30 font-display font-bold uppercase tracking-widest border-b border-white/5 pb-2">
                    Acessos Autorizados (Quem tem acesso)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {groups
                      .filter((g) => (g.unlockedCampaigns || []).includes(campaign.id))
                      .map((g) => (
                        <div
                          key={g.id}
                          className="flex items-center gap-2 bg-primary/5 border border-primary/20 rounded-sm pr-1"
                        >
                          <span className="text-[9px] font-display font-bold text-primary/80 px-2 py-1 uppercase tracking-wider">
                            ESQ: {g.name}
                          </span>
                          <button
                            onClick={() => handleUnlockForGroup(g.id, campaign.id, false)}
                            className="p-1 text-primary/40 hover:text-red-500 material-symbols-outlined text-xs"
                          >
                            close
                          </button>
                        </div>
                      ))}
                    {allCharacters
                      .filter((c) => (c.character.unlockedCampaigns || []).includes(campaign.id))
                      .map((c) => (
                        <div
                          key={c.character.id}
                          className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-sm pr-1"
                        >
                          <span className="text-[9px] font-display font-bold text-industrial-silver/60 px-2 py-1 uppercase tracking-wider">
                            AGT: {c.character.codinome}
                          </span>
                          <button
                            onClick={() =>
                              handleUnlockForCharacter(
                                c.account.uid,
                                c.character.id,
                                campaign.id,
                                false,
                              )
                            }
                            className="p-1 text-white/20 hover:text-red-500 material-symbols-outlined text-xs"
                          >
                            close
                          </button>
                        </div>
                      ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <p className="text-[8px] text-emerald-500/50 font-display font-bold uppercase tracking-widest border-b border-emerald-500/10 pb-2">
                    Missão Ativa (Em Campo)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <select
                      className="w-full bg-emerald-500/5 border border-emerald-500/20 text-[10px] font-display font-bold text-emerald-500 p-3 outline-none rounded-sm focus:border-emerald-500/40 transition-all appearance-none cursor-pointer"
                      onChange={(e) =>
                        e.target.value && handleAssignGroup(e.target.value, campaign.id)
                      }
                      value=""
                    >
                      <option value="">Designar Esquadrão para Campo...</option>
                      {groups
                        .filter((g) => g.campaignId !== campaign.id)
                        .map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                    </select>
                    <select
                      className="w-full bg-emerald-500/5 border border-emerald-500/20 text-[10px] font-display font-bold text-emerald-500 p-3 outline-none rounded-sm focus:border-emerald-500/40 transition-all appearance-none cursor-pointer"
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const [uid, charId] = e.target.value.split('|');
                        handleAssignCharacter(uid, charId, campaign.id);
                      }}
                      value=""
                    >
                      <option value="">Designar Agente para Campo...</option>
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
                        <span
                          key={g.id}
                          className="text-[9px] font-display font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 px-3 py-1 rounded-sm uppercase tracking-wider animate-pulse"
                        >
                          OPERANDO: {g.name}
                        </span>
                      ))}
                    {allCharacters
                      .filter((c) => c.character.campaignId === campaign.id)
                      .map((c) => (
                        <span
                          key={c.character.id}
                          className="text-[9px] font-display font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 px-3 py-1 rounded-sm uppercase tracking-wider animate-pulse"
                        >
                          OPERANDO: {c.character.codinome}
                        </span>
                      ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Modal de Edição de Campanha */}
      {isEditing && (
        <div className="fixed inset-0 z-100 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md">
          <div className="bg-surface-container-low border border-primary/30 w-full max-w-2xl rounded-sm shadow-2xl overflow-hidden relative">
            <div className="absolute -top-3 left-6 bg-primary px-2 py-0.5 text-[10px] font-display font-bold text-black tracking-widest uppercase">
              {editingCampaign?.id?.includes('new')
                ? 'INSTALAÇÃO-DE-MISSÃO'
                : 'RECONFIGURAÇÃO-DE-SETOR'}
            </div>

            <div className="bg-black/40 p-8 flex justify-between items-center border-b border-white/5">
              <div className="mt-2">
                <h3 className="text-white font-display font-bold text-2xl uppercase tracking-tighter">
                  Parâmetros da <span className="text-primary">Instância</span>
                </h3>
                <p className="text-[10px] font-display font-bold text-industrial-silver/40 uppercase tracking-widest mt-1">
                  Definição de diretrizes operacionais e RPG
                </p>
              </div>
              <button
                onClick={() => {
                  setIsEditing(false);
                  setEditingCampaign(null);
                }}
                className="p-3 text-industrial-silver/20 hover:text-white transition-all material-symbols-outlined rounded-sm"
              >
                close
              </button>
            </div>

            <form
              onSubmit={handleSaveCampaign}
              className="p-8 space-y-8 max-h-[75vh] overflow-y-auto custom-scrollbar"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div className="group">
                    <label className="block text-[9px] font-display font-bold text-industrial-silver/40 uppercase tracking-[0.2em] mb-2 group-focus-within:text-primary transition-colors">
                      Identificador Slug
                    </label>
                    <input
                      type="text"
                      value={editingCampaign?.id || ''}
                      onChange={(e) =>
                        setEditingCampaign({ ...editingCampaign, id: e.target.value })
                      }
                      className="w-full bg-surface-container-lowest border-none text-white px-4 py-4 text-[11px] font-mono outline-none rounded-sm uppercase shadow-inner"
                      placeholder="ex: neo-sampa-2099"
                      required
                      disabled={!editingCampaign?.id?.includes('new')}
                    />
                    <div className="h-0.5 w-0 bg-primary transition-all duration-300 group-focus-within:w-full" />
                  </div>
                  <div className="group">
                    <label className="block text-[9px] font-display font-bold text-industrial-silver/40 uppercase tracking-[0.2em] mb-2 group-focus-within:text-primary transition-colors">
                      Nome Operacional
                    </label>
                    <input
                      type="text"
                      value={editingCampaign?.name || ''}
                      onChange={(e) =>
                        setEditingCampaign({ ...editingCampaign, name: e.target.value })
                      }
                      className="w-full bg-surface-container-lowest border-none text-white px-4 py-4 text-[11px] font-display font-bold outline-none rounded-sm uppercase shadow-inner"
                      required
                    />
                    <div className="h-0.5 w-0 bg-primary transition-all duration-300 group-focus-within:w-full" />
                  </div>
                  <div className="group">
                    <label className="block text-[9px] font-display font-bold text-industrial-silver/40 uppercase tracking-[0.2em] mb-2 group-focus-within:text-primary transition-colors">
                      Sistema de Regras
                    </label>
                    <input
                      type="text"
                      value={editingCampaign?.rpgSystem || ''}
                      onChange={(e) =>
                        setEditingCampaign({ ...editingCampaign, rpgSystem: e.target.value })
                      }
                      className="w-full bg-surface-container-lowest border-none text-white px-4 py-4 text-[11px] font-display font-bold outline-none rounded-sm uppercase shadow-inner"
                    />
                    <div className="h-0.5 w-0 bg-primary transition-all duration-300 group-focus-within:w-full" />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="group">
                      <label className="block text-[9px] font-display font-bold text-industrial-silver/40 uppercase tracking-[0.2em] mb-2 group-focus-within:text-primary transition-colors">
                        Ano
                      </label>
                      <input
                        type="text"
                        value={editingCampaign?.year || ''}
                        onChange={(e) =>
                          setEditingCampaign({ ...editingCampaign, year: e.target.value })
                        }
                        className="w-full bg-surface-container-lowest border-none text-white px-4 py-4 text-[11px] font-display font-bold outline-none rounded-sm uppercase shadow-inner"
                      />
                      <div className="h-0.5 w-0 bg-primary transition-all duration-300 group-focus-within:w-full" />
                    </div>
                    <div className="group">
                      <label className="block text-[9px] font-display font-bold text-industrial-silver/40 uppercase tracking-[0.2em] mb-2 group-focus-within:text-primary transition-colors">
                        Acesso
                      </label>
                      <select
                        value={editingCampaign?.status || 'Ativa'}
                        onChange={(e) =>
                          setEditingCampaign({ ...editingCampaign, status: e.target.value as any })
                        }
                        className="w-full bg-surface-container-lowest border-none text-primary text-[10px] font-display font-bold px-4 py-4 outline-none rounded-sm uppercase cursor-pointer shadow-inner appearance-none"
                      >
                        <option value="Ativa">ATIVA</option>
                        <option value="Arquivada">ARQUIVADA</option>
                        <option value="Bloqueada">BLOQUEADA</option>
                      </select>
                      <div className="h-0.5 w-0 bg-primary transition-all duration-300 group-focus-within:w-full" />
                    </div>
                  </div>

                  <div className="group">
                    <label className="block text-[9px] font-display font-bold text-industrial-silver/40 uppercase tracking-[0.2em] mb-2 group-focus-within:text-primary transition-colors">
                      Interface do Jogador (Tema)
                    </label>
                    <select
                      value={editingCampaign?.playerType || 'walkman'}
                      onChange={(e) =>
                        setEditingCampaign({
                          ...editingCampaign,
                          playerType: e.target.value as any,
                        })
                      }
                      className="w-full bg-surface-container-lowest border-none text-primary text-[10px] font-display font-bold px-4 py-4 outline-none rounded-sm uppercase cursor-pointer shadow-inner appearance-none"
                    >
                      <option value="walkman">WALKMAN RETRO</option>
                      <option value="nokia">NOKIA 2280 AZUL</option>
                    </select>
                    <div className="h-0.5 w-0 bg-primary transition-all duration-300 group-focus-within:w-full" />
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="group">
                    <label className="block text-[9px] font-display font-bold text-industrial-silver/40 uppercase tracking-[0.2em] mb-2 group-focus-within:text-primary transition-colors">
                      Descrição do Setor
                    </label>
                    <textarea
                      value={editingCampaign?.description || ''}
                      onChange={(e) =>
                        setEditingCampaign({ ...editingCampaign, description: e.target.value })
                      }
                      className="w-full h-28 bg-surface-container-lowest border-none text-white px-4 py-4 text-[11px] font-sans outline-none resize-none rounded-sm shadow-inner leading-relaxed"
                    />
                    <div className="h-0.5 w-0 bg-primary transition-all duration-300 group-focus-within:w-full" />
                  </div>
                  <div className="group">
                    <label className="block text-[9px] font-display font-bold text-industrial-silver/40 uppercase tracking-[0.2em] mb-2 group-focus-within:text-primary transition-colors">
                      Localização
                    </label>
                    <input
                      type="text"
                      value={editingCampaign?.location || ''}
                      onChange={(e) =>
                        setEditingCampaign({ ...editingCampaign, location: e.target.value })
                      }
                      className="w-full bg-surface-container-lowest border-none text-white px-4 py-4 text-[11px] font-display font-bold outline-none rounded-sm uppercase shadow-inner"
                    />
                    <div className="h-0.5 w-0 bg-primary transition-all duration-300 group-focus-within:w-full" />
                  </div>
                  <div className="group">
                    <label className="block text-[9px] font-display font-bold text-industrial-silver/40 uppercase tracking-[0.2em] mb-2 group-focus-within:text-primary transition-colors">
                      Frequência Visual (Capa)
                    </label>

                    {/* Image preview */}
                    {editingCampaign?.imageUrl && (
                      <div className="relative mb-4 rounded-sm overflow-hidden border border-primary/20 group/preview">
                        <img
                          src={editingCampaign.imageUrl}
                          alt="Preview"
                          className="w-full h-32 object-cover opacity-60 group-hover/preview:opacity-80 transition-opacity"
                          onError={(e) => {
                            e.currentTarget.src =
                              'https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=800&auto=format&fit=crop';
                          }}
                        />
                        <div className="absolute inset-0 bg-linear-to-t from-black/60 to-transparent" />
                        <button
                          type="button"
                          onClick={() => setEditingCampaign({ ...editingCampaign, imageUrl: '' })}
                          className="absolute top-2 right-2 w-7 h-7 bg-black/70 border border-white/10 rounded-sm flex items-center justify-center text-red-500/70 hover:text-red-500 transition-all hover:border-red-500/30"
                        >
                          <span className="material-symbols-outlined text-sm">close</span>
                        </button>
                        <p className="absolute bottom-2 left-3 text-[8px] font-display font-bold text-white/50 uppercase tracking-widest">
                          PREVIEW_ATIVA
                        </p>
                      </div>
                    )}

                    {/* Media Library Selector */}
                    <button
                      type="button"
                      onClick={() => setIsMediaSelectorOpen(true)}
                      className="w-full border-2 border-dashed border-primary/15 hover:border-primary/40 bg-surface-container-lowest/50 hover:bg-primary/5 rounded-sm py-8 flex flex-col items-center gap-2 transition-all group/upload cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-3xl text-industrial-silver/20 group-hover/upload:text-primary/60 transition-colors">
                        perm_media
                      </span>
                      <span className="text-[10px] font-display font-bold text-industrial-silver/30 group-hover/upload:text-primary/50 uppercase tracking-widest transition-colors">
                        Selecionar da Central de Mídia
                      </span>
                      <span className="text-[8px] font-display text-industrial-silver/15 uppercase tracking-wider">
                        Acessar acervo global de imagens
                      </span>
                    </button>

                    {/* URL fallback */}
                    <div className="flex items-center gap-3 mt-3">
                      <div className="h-px flex-1 bg-white/5" />
                      <span className="text-[8px] font-display font-bold text-industrial-silver/15 uppercase tracking-widest">
                        ou cole URL
                      </span>
                      <div className="h-px flex-1 bg-white/5" />
                    </div>
                    <input
                      type="text"
                      value={editingCampaign?.imageUrl || ''}
                      onChange={(e) =>
                        setEditingCampaign({ ...editingCampaign, imageUrl: e.target.value })
                      }
                      className="w-full bg-surface-container-lowest border-none text-white px-4 py-3 text-[11px] font-mono outline-none rounded-sm shadow-inner mt-2"
                      placeholder="https://..."
                    />
                    <div className="h-0.5 w-0 bg-primary transition-all duration-300 group-focus-within:w-full" />
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row justify-end gap-4 pt-8 border-t border-white/5">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditingCampaign(null);
                  }}
                  className="px-8 py-4 text-[10px] font-display font-bold text-industrial-silver/30 hover:text-white uppercase tracking-[0.3em] transition-all"
                >
                  Abortar Missão
                </button>
                <button
                  type="submit"
                  className="bg-primary hover:bg-primary-container text-black px-12 py-4 rounded-sm font-display font-bold text-[11px] tracking-widest uppercase transition-all active:scale-95 glow-orange shadow-lg flex items-center justify-center gap-3"
                >
                  <span className="material-symbols-outlined text-base">save</span>
                  Salvar Configurações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Itens Persistentes */}
      <AnimatePresence>
        {showItemsModal && (
          <div
            className="fixed inset-0 z-[120] flex justify-end bg-black/80 backdrop-blur-sm"
            onClick={() => setShowItemsModal(false)}
          >
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              className="bg-[#222] border-l-8 border-[#1a1a1a] w-full max-w-2xl shadow-2xl flex flex-col h-full relative overflow-hidden font-chakra"
              onClick={(e) => e.stopPropagation()}
            >
              <Screw className="top-4 left-4" />
              <Screw className="top-4 right-4 -rotate-90" />
              <Screw className="bottom-4 left-4 -rotate-90" />
              <Screw className="bottom-4 right-4" />
              <div className="noise-overlay" />
              <div className="scanlines" />

              <div className="p-8 border-b-4 border-[#1a1a1a] flex justify-between items-center bg-black/40 relative z-10">
                <div className="mt-2">
                  <h3 className="font-black text-xl text-white uppercase tracking-widest">
                    Retenção de <span className="text-primary">Recursos</span>
                  </h3>
                  <p className="text-[10px] font-bold text-industrial-silver/40 uppercase tracking-widest mt-1">
                    Itens disponíveis em todas as missões
                  </p>
                </div>
                <button
                  onClick={() => setShowItemsModal(false)}
                  className="p-3 text-industrial-silver/20 hover:text-white transition-all material-symbols-outlined rounded-sm"
                >
                  close
                </button>
              </div>

              <div className="p-6 bg-black/20 border-b-2 border-[#1a1a1a] relative z-10">
                <div className="relative group">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 material-symbols-outlined text-industrial-silver/20 text-base group-focus-within:text-primary transition-colors">
                    search
                  </span>
                  <input
                    type="text"
                    placeholder="LOCALIZAR ITEM NO ACERVO..."
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    className="w-full bg-black/60 border-2 border-[#1a1a1a] text-[11px] font-bold px-12 py-4 text-white outline-none rounded-sm uppercase tracking-widest transition-all shadow-inner focus:ring-1 focus:ring-primary placeholder:text-zinc-700"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-black/10 relative z-10">
                <div className="grid grid-cols-1 gap-2">
                  {allRegistryIntel
                    .filter(
                      (i) =>
                        (i.title || '').toLowerCase().includes(itemSearch.toLowerCase()) ||
                        (i.metadata?.chapter || '')
                          .toLowerCase()
                          .includes(itemSearch.toLowerCase()),
                    )
                    .map((item) => (
                      <button
                        key={item.id}
                        onClick={() => togglePersistentItem(item.id)}
                        className={`flex items-center justify-between p-4 text-left transition-all border-2 rounded-sm group ${
                          persistentItems.includes(item.id)
                            ? 'bg-primary/10 border-primary/30 text-primary shadow-inner'
                            : 'bg-[#1a1a1a] border-[#1a1a1a] text-zinc-500 hover:bg-white/5 hover:text-white hover:border-white/10'
                        }`}
                      >
                        <div className="flex items-center gap-4">
                          <div
                            className={`w-10 h-10 rounded-sm bg-black/40 border-2 flex items-center justify-center transition-all ${persistentItems.includes(item.id) ? 'border-primary/40 text-primary shadow-[0_0_10px_rgba(255,140,0,0.1)]' : 'border-[#1a1a1a] text-zinc-600'}`}
                          >
                            <span className="material-symbols-outlined text-xl">
                              {item.type === 'AUDIO'
                                ? 'album'
                                : item.type === 'TEXT'
                                  ? 'save'
                                  : 'description'}
                            </span>
                          </div>
                          <div>
                            <p className="text-[11px] font-black uppercase tracking-wider">
                              {item.title}
                            </p>
                            <p
                              className={`text-[9px] font-bold uppercase tracking-widest mt-0.5 ${persistentItems.includes(item.id) ? 'text-primary/40' : 'text-zinc-600'}`}
                            >
                              {item.metadata?.chapter || 'REGISTRO GERAL'}
                            </p>
                          </div>
                        </div>
                        {persistentItems.includes(item.id) && (
                          <div className="w-2 h-2 bg-primary rounded-full animate-pulse glow-orange" />
                        )}
                      </button>
                    ))}
                </div>
              </div>

              <div className="p-8 border-t-4 border-[#1a1a1a] flex justify-end bg-black/40 relative z-10 shrink-0">
                <button
                  onClick={() => setShowItemsModal(false)}
                  className="bg-[#333] hover:bg-[#444] text-white px-12 py-4 text-[10px] font-black tracking-widest transition-all rounded-sm uppercase active:scale-95"
                >
                  Concluir Operação
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de Inventário por Campanha */}
      {showInventoryModal && (
        <CampaignInventoryModal
          campaign={showInventoryModal}
          groups={groups}
          allCharacters={allCharacters}
          onClose={() => setShowInventoryModal(null)}
        />
      )}
    </div>
  );
}
