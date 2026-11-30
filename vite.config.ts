import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// `base: './'` keeps the build usable both on GitHub Pages project sites
// (/pointeuse/) and on a custom domain at the root, without rebuilding.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'Pointeuse',
        short_name: 'Pointeuse',
        description: 'Suivi du temps de travail, hors connexion, synchronisé avec Google Sheets.',
        lang: 'fr',
        start_url: './index.html',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0f172a',
        theme_color: '#0f172a',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,json,png,svg,webmanifest,woff2}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        // Ne jamais mettre en cache les appels Google : les données doivent venir du réseau.
        navigateFallbackDenylist: [/^\/google/],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/(accounts\.google\.com|oauth2\.googleapis\.com|sheets\.googleapis\.com|www\.googleapis\.com)\//,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
});
