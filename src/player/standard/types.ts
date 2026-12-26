import type { LucideIcon } from 'lucide-react';
import type { IntelBase } from '../../services/IntelEngine';
import type { AppScreen, PlayerData } from '../../types/player';
import type { CampaignFeatures } from '../../types/workspace';
import type { useSmsInbox } from '../hooks/useSmsInbox';
import type { useTableChat } from '../hooks/useTableChat';
import type { TableRoster } from '../hooks/useTableRoster';

export type StandardTab = 'sheet' | 'archive';

/** Folhas que abrem por cima das áreas. Módulo com tela própria acrescenta o id dele aqui. */
export type StandardPanel = 'audio' | 'messages' | 'chat' | 'notes' | 'table' | 'achievements' | 'menu';

export type SmsInbox = ReturnType<typeof useSmsInbox>;
export type TableChat = ReturnType<typeof useTableChat>;

/** Item do arquivo com a data em que chegou ao agente. */
export interface ReceivedIntel {
  intel: IntelBase;
  /** ms; null em item antigo sem carimbo. */
  receivedAt: number | null;
}

export interface StandardModuleContext {
  features: CampaignFeatures;
  playerData: PlayerData;
  sms: SmsInbox;
  chat: TableChat;
  openPanel: (panel: StandardPanel) => void;
  openScreen: (screen: AppScreen) => void;
}

/**
 * Módulo opcional do Arquivo. Para acrescentar um, inclua o item em `modules.ts`: a faixa se
 * reorganiza sozinha e, sem módulo disponível, ela some.
 */
export interface StandardModule {
  id: string;
  icon: LucideIcon;
  /** Chave em `standard:module.*`. */
  labelKey: string;
  isAvailable: (ctx: StandardModuleContext) => boolean;
  open: (ctx: StandardModuleContext) => void;
  /** Contagem do que espera leitura; também acende a marca da aba Arquivo. */
  badge?: (ctx: StandardModuleContext) => number;
}

/** O que o casco entrega às duas áreas. Sessão e playback vêm dos hooks do jogador. */
export interface StandardAreaProps {
  /** Do mais novo ao mais antigo. */
  items: ReceivedIntel[];
  /** Abre no leitor ou, se for áudio, carrega e toca. */
  onOpenIntel: (intel: IntelBase) => void;
  /** Ausente quando a mesa não permite entrega. */
  onTransfer?: (intel: IntelBase) => void;
  onPanel: (panel: StandardPanel) => void;
  onDossier: () => void;
  onScan: () => void;
  modules: StandardModuleContext;
  /** Colegas das mesas da missão ativa. */
  roster: TableRoster[];
  /** Abre a conversa da mesa ou a direta com um colega. */
  onChat: (conversationId: string) => void;
}
