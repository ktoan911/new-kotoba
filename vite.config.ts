import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { apiDevServer } from './api/_lib/devServer.ts'

const YEAR_SECONDS = 365 * 24 * 60 * 60

export default defineConfig({
  base: './',
  plugins: [
    react(),
    // `npm run dev` only: /api/* answered by the Vercel Functions in api/, env from .env.local.
    apiDevServer(),
    VitePWA({
      registerType: 'prompt',
      // src/pwa/registerSW.ts registers through virtual:pwa-register: no inline script (CSP script-src 'self').
      injectRegister: false,
      // The icons are already in globPatterns; listing them again only duplicates precache entries.
      includeManifestIcons: false,
      manifest: {
        name: 'Kotoba mỗi ngày',
        short_name: 'Kotoba',
        lang: 'vi',
        theme_color: '#4f46e5',
        background_color: '#f4f5fb',
        display: 'standalone',
        icons: [
          { src: 'icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,txt}'],
        // Keep the full Mazii dictionary (4.5 MiB of JSON) available on the very first offline lookup.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // dict/: phase 2 dictionary shards, fetched on demand. splash/: iOS fetches its one launch image at install.
        globIgnores: ['**/node_modules/**/*', 'dict/**', 'splash/**'],
        navigateFallback: 'index.html',
        // Thông báo đẩy: the push and notificationclick handlers (public/push-sw.js).
        importScripts: ['push-sw.js'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-css' },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-files',
              expiration: { maxEntries: 30, maxAgeSeconds: YEAR_SECONDS },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
})
