import type { Dispatch, SetStateAction, RefObject } from 'react';
import type { Campaign, PlayerDeviceType } from '../data/campaigns';
import type { IntelManager, IntelBase } from '../services/IntelEngine';
import type {
  MasterAccount,
  CharacterData,
  PlayerData,
  PlayerStats,
  AppScreen,
  LimboGlobalState,
  GalleryImage,
  WalkmanStatus,
  DisplayMode,
  Group,
} from '../types/player';
import type { IntelTransfer } from '../types/table';
import type { CampaignFeatures } from '../types/workspace';
import type { Toast } from '../components/ToastNotification';
import type { DeviceCapabilities } from './hooks/useActiveCampaign';
import type { PlayerSyncError } from '../services/PlayerSyncService';
import type { HistoryOverlay } from './lib/screenHistoryModel';

/** Pedido de entrega com a mesa de onde saiu, que o cancelamento precisa informar. */
export type SentTransfer = IntelTransfer & { groupId: string };

export interface PlayerSessionValue {
  masterAccount: MasterAccount | null | undefined;
  setMasterAccount: Dispatch<SetStateAction<MasterAccount | null | undefined>>;
  playerData: PlayerData | null;
  setPlayerData: Dispatch<SetStateAction<PlayerData | null>>;
  localStats: PlayerStats | null;
  screen: AppScreen;
  setScreen: Dispatch<SetStateAction<AppScreen>>;
  limboStatus: LimboGlobalState;
  activeCampaign: Campaign | null;
  /** Todas as mesas do agente na pasta. */
  agentGroups: Group[];
  groupsReady: boolean;
  /** Mesas do agente que jogam a missão ativa; a primeira define o aparelho. */
  tables: Group[];
  activeTable: Group | null;
  /** Pedidos de entrega do agente nas mesas da missão ativa, do mais novo ao mais antigo. */
  sentTransfers: SentTransfer[];
  device: PlayerDeviceType;
  /** Falso enquanto a missão e a mesa não chegaram: a tela mostra o carregamento. */
  deviceReady: boolean;
  /** Módulos opcionais da missão com as exceções da mesa. */
  features: CampaignFeatures;
  intelManager: IntelManager | null;
  visualGalleryImages: GalleryImage[];
  isNokiaTheme: boolean;
  showNokiaShell: boolean;
  deviceCapabilities: DeviceCapabilities;
  handleCharacterSelect: (char: CharacterData) => Promise<void>;
  handleCharacterSwitch: () => void;
  handleLogout: () => Promise<void>;
  handleLogin: (acc: MasterAccount) => void;
  updateSpotify: (url: string) => Promise<void>;
  updatePhone: (num: string) => Promise<void>;
  selectCampaign: (campaign: Campaign) => Promise<void>;
  /** Voltar de verdade (entrada anterior desta sessão); sem histórico, vai para `fallback`. */
  goBack: (fallback: AppScreen) => void;
  /** Fecha um mini-app voltando à última tela que não é mini-app (reserva: player). */
  exitMiniApp: () => void;
  openOverlay: (overlay: HistoryOverlay) => void;
  closeOverlay: (overlay: HistoryOverlay) => void;
  /** Admin jogando com `?mode=play`. */
  isAdminOperator: boolean;
  openAdminConsole: () => void;
  /** Último erro de assinatura do Firestore; `null` quando a sincronização está saudável. */
  syncError: PlayerSyncError | null;
  /** Reassinatura em curso depois de "Tentar de novo". */
  syncRetrying: boolean;
  /** Cancela os listeners e assina de novo. */
  retrySync: () => void;
}

export interface PlayerPlaybackValue {
  walkmanStatus: WalkmanStatus;
  setWalkmanStatus: Dispatch<SetStateAction<WalkmanStatus>>;
  currentIntel: IntelBase | null;
  volume: number;
  setVolume: Dispatch<SetStateAction<number>>;
  displayMode: DisplayMode;
  isPlaying: boolean;
  activeEvidence: IntelBase | null;
  setActiveEvidence: Dispatch<SetStateAction<IntelBase | null>>;
  isMuted: boolean;
  /** Fita bufferizando há mais de 300 ms (A4). */
  isBuffering: boolean;
  seekBy: (deltaSeconds: number) => void;
  nokiaBackVisible: boolean;
  setNokiaBackVisible: Dispatch<SetStateAction<boolean>>;
  toasts: Toast[];
  addToast: (toast: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;
  handleQrDetected: (code: string) => Promise<void>;
  handleIntelSelect: (intel: IntelBase) => void;
  handleEject: () => void;
  handleScanClick: () => void;
  handleCancelScan: () => void;
  handleSetIsPlaying: (playing: boolean) => void;
  handleRewind: () => void;
  handleVideoEnded: () => void;
  handleModeChange: (dir: 'up' | 'down') => void;
  handleProfileOpen: () => void;
  handleTerminalOpen: () => void;
  handleMacOpen: () => void;
  handleToggleMute: () => void;
  registerNokiaBackHandler: (handler: (() => boolean) | null) => void;
  handleNokiaBack: () => void;
  playerDataRef: RefObject<PlayerData | null>;
}
