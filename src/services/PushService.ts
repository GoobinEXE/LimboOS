import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import type { Notification } from '@capacitor-firebase/messaging';
import { auth, db } from '../lib/firebase';
import { getPlatform, isNative } from '../lib/native/platform';
import type { NotificationPrefs } from '../types/player';
import { openInternalPath } from '../lib/native/deepLinks';

export type PushPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface PushTapData {
  characterId?: string;
  wsId?: string;
  screen?: string;
  category?: string;
  /** 'player' quando o próprio jogador causou a entrega (desbloqueio, conquista). */
  source?: string;
  /** Vaga do Oráculo cujo resultado saiu (screen 'oracle'). */
  slotCode?: string;
  /** Aviso da caixa (screen 'notices' ou 'update'). */
  noticeId?: string;
}

export interface ForegroundNotification {
  title: string;
  body: string;
  data: PushTapData;
}

type TapListener = (data: PushTapData) => void;
/**
 * Tela que mostra avisos próprios. Devolve false quando o aviso não é com ela; aí o
 * próximo ouvinte tenta e, se ninguém tratar, sai a notificação do sistema.
 */
type ForegroundListener = (notification: ForegroundNotification) => boolean | void;
type MessagingModule = typeof import('@capacitor-firebase/messaging');

const ASK_LATER_KEY = 'limboos.push.askAfter';
const ASK_LATER_MS = 7 * 86_400_000;
const PUSH_MOMENT_KEY = 'limboos.push.moment';
export const PUSH_MOMENT_EVENT = 'limboos:push-moment';
const DETACH_TIMEOUT_MS = 1500;
/** Mesmo id de backend/functions/push.js. */
const ANDROID_CHANNEL_ID = 'limboos_transmissoes';
/** Avisos do app (atualização, serviço, novidades), separados para silenciar à parte. */
const ANDROID_SYSTEM_CHANNEL_ID = 'limboos_sistema';
export const OPEN_NOTICES_EVENT = 'limboos:open-notices';
export const OPEN_UPDATE_EVENT = 'limboos:open-update';

/**
 * Push no app nativo. No navegador todo método é inerte e o plugin nem é baixado.
 * O aparelho fica em users/{uid}/devices/{deviceId}. As regras exigem badge 0 em toda
 * escrita do cliente, então registrar o aparelho também zera o contador.
 */
class PushService {
  private static instance: PushService;
  private uid: string | null = null;
  private deviceId: string | null = null;
  private activeCharacterId: string | null = null;
  private listenersReady = false;
  private tapListener: TapListener | null = null;
  private foregroundListeners: ForegroundListener[] = [];
  private pendingTap: PushTapData | null = null;
  private localIdSeq = Math.floor(Math.random() * 1_000_000);

  public static getInstance(): PushService {
    if (!PushService.instance) PushService.instance = new PushService();
    return PushService.instance;
  }

  private messaging(): Promise<MessagingModule> {
    return import('@capacitor-firebase/messaging');
  }

  private async resolveDeviceId(): Promise<string> {
    if (!this.deviceId) {
      const { Device } = await import('@capacitor/device');
      this.deviceId = (await Device.getId()).identifier;
    }
    return this.deviceId;
  }

  private async deviceRef() {
    if (!this.uid) return null;
    return doc(db, 'users', this.uid, 'devices', await this.resolveDeviceId());
  }

  private async saveToken(token: string): Promise<void> {
    const ref = await this.deviceRef();
    if (!ref) return;
    const { App } = await import('@capacitor/app');
    const [info, existing] = await Promise.all([App.getInfo(), getDoc(ref)]);
    await setDoc(ref, {
      token,
      platform: getPlatform(),
      appVersion: info.version,
      appBuild: info.build,
      locale: navigator.language,
      activeCharacterId: this.activeCharacterId,
      enabled: true,
      badge: 0,
      updatedAt: serverTimestamp(),
      ...(existing.exists() ? {} : { createdAt: serverTimestamp() }),
    }, { merge: true });
  }

  /** Liga os ouvintes no boot do app nativo, antes de qualquer tela e sem conta. */
  public init(): void {
    if (!isNative()) return;
    void this.setupListeners().catch((err) => console.warn('[Push] init:', err));
  }

  private async setupListeners(): Promise<void> {
    if (this.listenersReady) return;
    this.listenersReady = true;
    const { FirebaseMessaging, Importance } = await this.messaging();

    if (getPlatform() === 'android') {
      await FirebaseMessaging.createChannel({
        id: ANDROID_CHANNEL_ID,
        name: 'Transmissões',
        description: 'Entregas e mensagens do mestre',
        importance: Importance.High,
      }).catch((err) => console.warn('[Push] canal Android:', err));
      await FirebaseMessaging.createChannel({
        id: ANDROID_SYSTEM_CHANNEL_ID,
        name: 'Avisos do LimboOS',
        description: 'Atualizações do app e avisos de serviço',
        importance: Importance.Default,
      }).catch((err) => console.warn('[Push] canal de avisos:', err));
    }

    // O Android emite token mesmo sem a permissão: só registra quem autorizou.
    await FirebaseMessaging.addListener('tokenReceived', ({ token }) => {
      void this.getPermission()
        .then((permission) => (permission === 'granted' ? this.saveToken(token) : undefined))
        .catch((err) => console.warn('[Push] token:', err));
    });
    await FirebaseMessaging.addListener('notificationReceived', ({ notification }) => {
      this.emitForeground(notification);
    });
    await FirebaseMessaging.addListener('notificationActionPerformed', ({ notification }) => {
      this.emitTap((notification.data ?? {}) as PushTapData);
    });

    // Aviso que virou notificação local (app aberto numa tela sem avisos próprios).
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      this.emitTap((notification.extra ?? {}) as PushTapData);
    });

    const { App } = await import('@capacitor/app');
    await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void this.clearBadge();
    });
  }

  /**
   * Com o app em primeiro plano o sistema não mostra banner (presentationOptions vazio).
   * A tela aberta trata o aviso do jeito dela; se nenhuma tratar (Oráculo de outra vaga,
   * admin, termos), o aviso sai como notificação do sistema.
   */
  private emitForeground(notification: Notification): void {
    if (!notification.title && !notification.body) return;
    const payload: ForegroundNotification = {
      title: notification.title ?? '',
      body: notification.body ?? '',
      data: (notification.data ?? {}) as PushTapData,
    };
    for (const listener of [...this.foregroundListeners].reverse()) {
      if (listener(payload) !== false) return;
    }
    void this.showSystemNotification(payload).catch((err) => console.warn('[Push] local:', err));
  }

  private async showSystemNotification({ title, body, data }: ForegroundNotification): Promise<void> {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const { display } = await LocalNotifications.checkPermissions();
    if (display !== 'granted') return;
    this.localIdSeq = (this.localIdSeq + 1) % 2_000_000_000;
    await LocalNotifications.schedule({
      notifications: [{
        id: this.localIdSeq,
        title,
        body,
        extra: data,
        channelId: ANDROID_CHANNEL_ID,
        smallIcon: 'ic_stat_limbo',
        iconColor: '#FF8C00',
      }],
    });
  }

  private emitTap(data: PushTapData): void {
    // O resultado do Oráculo abre a própria rota, fora do terminal do jogador.
    if (data.screen === 'oracle' && data.slotCode) {
      openInternalPath(`/oraculo/${encodeURIComponent(data.slotCode)}`);
      return;
    }
    // Avisos do app abrem por cima de qualquer tela (GlobalShell).
    if (data.screen === 'update' || data.screen === 'notices') {
      window.dispatchEvent(new CustomEvent(data.screen === 'update' ? OPEN_UPDATE_EVENT : OPEN_NOTICES_EVENT));
      return;
    }
    if (this.tapListener) this.tapListener(data);
    else this.pendingTap = data;
  }

  /** Toque que abriu o app chega antes da interface: fica guardado até haver quem trate. */
  public onTap(listener: TapListener): () => void {
    this.tapListener = listener;
    if (this.pendingTap) {
      const pending = this.pendingTap;
      this.pendingTap = null;
      listener(pending);
    }
    return () => {
      if (this.tapListener === listener) this.tapListener = null;
    };
  }

  public onForeground(listener: ForegroundListener): () => void {
    this.foregroundListeners.push(listener);
    return () => {
      this.foregroundListeners = this.foregroundListeners.filter((l) => l !== listener);
    };
  }

  public async getPermission(): Promise<PushPermission> {
    if (!isNative()) return 'unsupported';
    const { FirebaseMessaging } = await this.messaging();
    const { receive } = await FirebaseMessaging.checkPermissions();
    if (receive === 'granted' || receive === 'denied') return receive;
    return 'prompt';
  }

  /** Conta entrou: registra o aparelho só se o sistema já autorizou. */
  public async attach(uid: string): Promise<void> {
    if (!isNative()) return;
    this.uid = uid;
    await this.setupListeners();
    if ((await this.getPermission()) === 'granted') await this.registerToken();
  }

  private async registerToken(): Promise<void> {
    const { FirebaseMessaging } = await this.messaging();
    const { token } = await FirebaseMessaging.getToken();
    await this.saveToken(token);
    await FirebaseMessaging.removeAllDeliveredNotifications().catch(() => undefined);
  }

  /** Abre o pedido do sistema. O iOS só mostra uma vez, por isso vem depois da nossa tela. */
  public async requestPermission(): Promise<PushPermission> {
    if (!isNative()) return 'unsupported';
    const { FirebaseMessaging } = await this.messaging();
    await FirebaseMessaging.requestPermissions();
    const permission = await this.getPermission();
    if (permission === 'granted') await this.registerToken();
    return permission;
  }

  public async setActiveCharacter(characterId: string | null): Promise<void> {
    this.activeCharacterId = characterId;
    if (!isNative() || !this.uid) return;
    const ref = await this.deviceRef();
    if (!ref || !(await getDoc(ref)).exists()) return;
    await updateDoc(ref, { activeCharacterId: characterId, badge: 0, updatedAt: serverTimestamp() });
  }

  private async clearBadge(): Promise<void> {
    try {
      const { FirebaseMessaging } = await this.messaging();
      await FirebaseMessaging.removeAllDeliveredNotifications();
      const ref = await this.deviceRef();
      if (ref && (await getDoc(ref)).exists()) {
        await updateDoc(ref, { badge: 0, updatedAt: serverTimestamp() });
      }
    } catch (err) {
      console.warn('[Push] badge:', err);
    }
  }

  /** Antes do signOut, enquanto a conta ainda pode escrever. Sem rede, desiste rápido. */
  public async detach(): Promise<void> {
    if (!isNative() || !this.uid) return;
    const disable = (async () => {
      const ref = await this.deviceRef();
      if (ref && (await getDoc(ref)).exists()) {
        await updateDoc(ref, { enabled: false, badge: 0, updatedAt: serverTimestamp() });
      }
    })().catch((err) => console.warn('[Push] detach:', err));
    await Promise.race([disable, new Promise((resolve) => setTimeout(resolve, DETACH_TIMEOUT_MS))]);
    this.uid = null;
    this.activeCharacterId = null;
  }

  /** Marca o primeiro desbloqueio de intel ou fala de NPC e avisa o prompt de permissão. */
  public markPushMoment(): void {
    try {
      if (localStorage.getItem(PUSH_MOMENT_KEY)) return;
      localStorage.setItem(PUSH_MOMENT_KEY, '1');
    } catch {
      /* sem storage: o evento ainda abre o prompt nesta sessão */
    }
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PUSH_MOMENT_EVENT));
  }

  public hasPushMoment(): boolean {
    try {
      return localStorage.getItem(PUSH_MOMENT_KEY) === '1';
    } catch {
      return false;
    }
  }

  public shouldAsk(): boolean {
    try {
      return Date.now() >= Number(localStorage.getItem(ASK_LATER_KEY) || 0);
    } catch {
      return true;
    }
  }

  public askLater(): void {
    try {
      localStorage.setItem(ASK_LATER_KEY, String(Date.now() + ASK_LATER_MS));
    } catch {
      // Armazenamento bloqueado: o aviso volta na próxima abertura.
    }
  }

  public async loadPrefs(): Promise<NotificationPrefs> {
    const uid = auth.currentUser?.uid;
    if (!uid) return {};
    const snap = await getDoc(doc(db, 'users', uid));
    return (snap.data()?.notificationPrefs ?? {}) as NotificationPrefs;
  }

  public async savePrefs(prefs: NotificationPrefs): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    await updateDoc(doc(db, 'users', uid), { notificationPrefs: prefs });
  }
}

export const pushService = PushService.getInstance();
