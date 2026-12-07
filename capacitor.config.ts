import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Shell nativo (iOS/Android) do LimboOS.
 *
 * O appId tem registro próprio no projeto Firebase hub-rpg-5f3e2 ("LimboOS iOS" e
 * "LimboOS Android"). Os arquivos do app Flutter legado em mobile/ não servem aqui.
 * GoogleService-Info.plist e google-services.json ficam fora do git (.gitignore).
 */
const config: CapacitorConfig = {
  appId: 'com.darkroom.limboos',
  appName: 'LimboOS',
  webDir: 'backend/dist',
  // Mesma cor da abertura (#090A0C): o WebView não mostra um quadro vazio
  // de outra cor entre a tela nativa e a logo web.
  backgroundColor: '#090A0C',
  ios: {
    contentInset: 'never',
    backgroundColor: '#090A0C',
  },
  android: {
    backgroundColor: '#090A0C',
  },
  plugins: {
    SplashScreen: {
      // Sem auto-hide a splash só sai pelo hide() de src/lib/native/nativeShell.ts
      // (primeiro quadro, primeiro erro ou 2,5 s); launchShowDuration seria ignorado.
      launchAutoHide: false,
      backgroundColor: '#090A0C',
      showSpinner: false,
    },
    Keyboard: {
      // iOS: só o <body> encolhe (vh/dvh não mudam, o walkman não se espreme) e
      // src/lib/native/keyboard.ts rola o campo focado para a vista.
      resize: 'body',
      // Android: com a status bar sobre o WebView o sistema não redimensiona sozinho.
      resizeOnFullScreen: true,
    },
    StatusBar: {
      // DARK = texto claro, para o fundo escuro do app; o conteúdo usa safe-area-inset-*.
      overlaysWebView: true,
      style: 'DARK',
    },
    SystemBars: {
      // index.html já declara viewport-fit=cover; evita salto de layout no Android.
      initialViewportFitValueHint: 'cover',
    },
    FirebaseMessaging: {
      // Lista vazia: com o app aberto o aviso vira toast do jogo, sem banner do sistema.
      presentationOptions: [],
    },
    LocalNotifications: {
      // Só é usada com o app aberto numa tela sem avisos próprios (PushService); ali o
      // aviso precisa aparecer como banner do sistema.
      presentationOptions: ['banner', 'list', 'sound'],
      smallIcon: 'ic_stat_limbo',
      iconColor: '#FF8C00',
    },
    FirebaseAuthentication: {
      // O SDK web continua sendo a fonte da sessão; o plugin só obtém a credencial.
      skipNativeAuth: true,
      providers: ['google.com', 'apple.com'],
    },
  },
  experimental: {
    ios: {
      spm: {
        swiftToolsVersion: '6.1',
        // Só o SDK do Google Sign-In; o do Facebook fica fora do binário.
        packageTraits: {
          '@capacitor-firebase/authentication': ['Google'],
        },
        // Evita colisão de identidade de pacote SwiftPM (capawesome-team/capacitor-firebase#959).
        packageOptions: {
          '@capacitor-firebase/authentication': { symlink: true },
          '@capacitor-firebase/messaging': { symlink: true },
          '@capacitor-firebase/app-check': { symlink: true },
        },
      },
    },
  },
};

export default config;
