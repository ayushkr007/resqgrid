import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// HTTPS turns on automatically when tools/https-check/make-certs.sh has created ../.certs/.
// The phone needs a secure origin for the Service Worker, install prompt and GPS.
// On the laptop, VITE_HTTPS=false serves plain http://localhost:5173 instead: browsers treat
// localhost as secure, and it avoids the certificate warning on a Mac that doesn't trust the CA.
const certDir = fileURLToPath(new URL('../.certs/', import.meta.url));
const certFile = `${certDir}server.crt`;
const keyFile = `${certDir}server.key`;
const https = process.env.VITE_HTTPS !== 'false' && existsSync(certFile) && existsSync(keyFile)
  ? { cert: readFileSync(certFile), key: readFileSync(keyFile) }
  : undefined;

const apiProxy = { '/api': { target: 'http://localhost:4000', changeOrigin: true } };

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // autoUpdate + skipWaiting/clientsClaim: a new worker replaces any older one at once (e.g. the
      // Phase 0 check page's worker on the same address), so offline reload never hits a stale worker.
      registerType: 'autoUpdate',
      injectRegister: false,
      devOptions: { enabled: false },
      includeAssets: ['favicon.svg', 'icons/icon.svg', 'icons/icon-maskable.svg'],
      manifest: {
        name: 'ResQGrid',
        short_name: 'ResQGrid',
        description: 'Cyclone preparedness and community response (SIMULATED DRILL prototype)',
        theme_color: '#0B1530',
        background_color: '#0B1530',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'or',
        icons: [
          { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: '/icons/icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        globIgnores: ['mockServiceWorker.js'],
        runtimeCaching: [
          {
            // Reference data the citizen needs offline. Only GET is cached; POST/PUT never are.
            urlPattern: ({ url, request }) =>
              request.method === 'GET' && /^\/api\/v1\/(alerts\/active|shelters|geo\/villages)/.test(url.pathname),
            handler: 'NetworkFirst',
            method: 'GET',
            options: {
              cacheName: 'resqgrid-api-reference',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 50, maxAgeSeconds: 7 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'resqgrid-fonts', expiration: { maxEntries: 20 } },
          },
        ],
      },
    }),
  ],
  server: { host: '0.0.0.0', port: 5173, strictPort: true, https, proxy: apiProxy },
  preview: { host: '0.0.0.0', port: 5173, strictPort: true, https, proxy: apiProxy },
});
