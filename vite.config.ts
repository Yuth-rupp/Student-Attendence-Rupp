import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Vite 6 still injects `/@vite/client` and defaults `hmrPort` to `24678` in
 * middleware mode even when `server.hmr === false`, causing an unhandled
 * `WebSocket closed without opened.` rejection behind the preview proxy.
 * Keep `/@vite/client` exports (e.g. `updateStyle`) intact while skipping
 * the disabled HMR WebSocket connection in dev mode.
 */
function disableHmrWebSocketPlugin(): Plugin {
  let hmrDisabled = false;
  return {
    name: 'disable-hmr-websocket',
    apply: 'serve',
    enforce: 'post',
    configResolved(config) {
      hmrDisabled = config.server.hmr === false;
    },
    transform(code, id) {
      if (!hmrDisabled) return null;
      const normalizedId = id.replace(/\\/g, '/');
      if (normalizedId.includes('pwa-entry-point-loaded')) {
        const patched = code.replace(
          /import\.meta\.hot\.send\([^)]*\);?/g,
          '/* HMR disabled: skip dev SW HMR message */'
        );
        return patched !== code ? { code: patched, map: null } : null;
      }
      if (!normalizedId.endsWith('/vite/dist/client/client.mjs') && !normalizedId.includes('@vite/client')) {
        return null;
      }
      const patched = code
        .replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR disabled: skip dev WebSocket connection */'
        )
        .replace(
          'ws.send(JSON.stringify(data));',
          'ws?.send(JSON.stringify(data));'
        )
        .replace(
          'throw new Error("send was called before connect");',
          'return;'
        );
      return patched !== code ? { code: patched, map: null } : null;
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    disableHmrWebSocketPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: {
        enabled: false,
      },
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'Rollcall',
        short_name: 'Rollcall',
        description:
          'Attendance in one tap. Bilingual college attendance app with live roll strips, rotating QR check-in, timetable clash detection, and leave approvals.',
        theme_color: '#5B3DF5',
        background_color: '#F7F8FC',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        categories: ['education', 'productivity'],
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@firebase/firestore') || id.includes('node_modules/firebase/firestore')) {
            return 'vendor-firebase-firestore';
          }
          if (id.includes('node_modules/@firebase/auth') || id.includes('node_modules/firebase/auth')) {
            return 'vendor-firebase-auth';
          }
          if (id.includes('node_modules/firebase/') || id.includes('node_modules/@firebase/')) {
            return 'vendor-firebase-core';
          }
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: false,
  },
});
