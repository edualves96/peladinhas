import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// The demo build (`npm run build:demo`) runs without a server and is served from
// https://edualves96.github.io/peladinhas/, so everything lives under /peladinhas/.
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo'
  const base = demo ? '/peladinhas/' : '/'

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        injectRegister: false,
        injectManifest: {
          // Only Latin font files: Portuguese (and later English) never need the Greek/Cyrillic ones.
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}', '**/*-latin-*.woff2'],
        },
        manifest: {
          id: base,
          name: demo ? 'Peladinhas (demo)' : 'Peladinhas',
          short_name: 'Peladinhas',
          description: 'Organiza a tua peladinha: quem vai, onde e quanto custa.',
          lang: 'pt-PT',
          start_url: base,
          scope: base,
          display: 'standalone',
          // Any orientation: the app also has a wide layout for computers and tablets.
          orientation: 'any',
          categories: ['sports', 'social'],
          background_color: '#0B0E13',
          theme_color: '#0B0E13',
          icons: [
            { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        devOptions: { enabled: false },
      }),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    build: {
      // One app bundle is fine for now (it is precached once); revisit when screens grow.
      chunkSizeWarningLimit: 800,
    },
  }
})
