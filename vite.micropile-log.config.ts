import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  root: resolve('micropile-log'),
  base: '/Micropile-Hub/micropile-log/',
  server: { fs: { allow: [resolve('.')] } },
  build: {
    outDir: resolve('dist/micropile-log'),
    emptyOutDir: true,
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'icons/*.png', 'logo.png'],
      manifest: {
        name: 'BASEco Micropile Log',
        short_name: 'Micropile Log',
        description: 'BASEco field log for micropile installation. St. George, Utah.',
        lang: 'en',
        dir: 'ltr',
        id: '/Micropile-Hub/micropile-log/',
        theme_color: '#F77F4B',
        background_color: '#FFFFFF',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/Micropile-Hub/micropile-log/',
        scope: '/Micropile-Hub/micropile-log/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: 'index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        cacheId: 'micropile-log-v10',
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
})
