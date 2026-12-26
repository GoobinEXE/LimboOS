import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv, type PluginOption, type UserConfig} from 'vite';

export default defineConfig(async ({mode}): Promise<UserConfig> => {
  const env = loadEnv(mode, '.', '');
  // Emuladores locais (Auth, Firestore, Functions, Storage) entram na CSP só quando ligados.
  const emulatorSrc =
    (env.VITE_USE_EMULATORS ?? process.env.VITE_USE_EMULATORS) === 'true' ? ' http://127.0.0.1:* http://localhost:*' : '';
  const plugins: PluginOption[] = [react(), tailwindcss()];
  // Análise de bundle: só carrega o visualizer quando ANALYZE=true (npm run analyze).
  if (process.env.ANALYZE === 'true') {
    const {visualizer} = await import('rollup-plugin-visualizer');
    plugins.push(visualizer({filename: 'dist-stats/stats.html', gzipSize: true, brotliSize: true}));
  }
  return {
    plugins,
    build: {
      chunkSizeWarningLimit: 1000,
      target: 'esnext',
      minify: 'esbuild',
      rollupOptions: {
        output: {
          manualChunks: {
            firebase: ['firebase/app', 'firebase/firestore', 'firebase/auth', 'firebase/storage'],
            vendor: ['react', 'react-dom', 'react-router-dom'],
            animations: ['motion'],
            scanner: ['qr-scanner', 'react-qr-code']
          }
        }
      }
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      headers: {
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        // CSP alinhada ao Firebase + Google Fonts; 'unsafe-inline' cobre o loader em index.html.
        'Content-Security-Policy': [
          "default-src 'self'",
          // apis.google.com ≠ *.googleapis.com — necessário para Google Auth (gapi).
          // www.google.com / www.recaptcha.net: reCAPTCHA do cadastro (src/components/auth/RecaptchaBox.tsx).
          "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://*.googleapis.com https://*.gstatic.com https://*.firebaseio.com https://*.firebaseapp.com https://www.google.com https://www.recaptcha.net",
          // qr-scanner usa Web Worker via blob: — sem isso o Safari mobile não decodifica QR.
          "worker-src 'self' blob:",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com data:",
          "img-src 'self' data: blob: https:" + emulatorSrc,
          "media-src 'self' blob: https:" + emulatorSrc,
          "frame-src https://www.google.com https://recaptcha.google.com https://www.recaptcha.net https://open.spotify.com https://accounts.google.com https://apis.google.com https://*.firebaseapp.com" + emulatorSrc,
          "connect-src 'self' ws: wss: https://apis.google.com https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://*.cloudfunctions.net wss://*.firebaseio.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebaseinstallations.googleapis.com https://firebasestorage.googleapis.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://api.pwnedpasswords.com https://www.google.com https://www.recaptcha.net" + emulatorSrc,
          "frame-ancestors 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; '),
      },
    },
  };
});
