/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { publicPages } from './site/plugin.ts'
import { PUBLIC_PAGES } from './src/lib/addresses.ts'

// The demo build (`npm run build:demo`) runs without a server and is served from
// https://edualves96.github.io/peladinhas/, so everything lives under /peladinhas/ (the
// GitHub repo keeps the app's old name, and its Pages address comes from it).
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo'
  const base = demo ? '/peladinhas/' : '/'

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      publicPages(demo),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        injectRegister: false,
        injectManifest: {
          // Only Latin font files: Portuguese (and later English) never need the Greek/Cyrillic ones.
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}', '**/*-latin-*.woff2'],
          // Downloaded when they open, and no use without a connection: the map, which is bigger than the rest
          // of the app, and the dashboard, which only the people who run it can open. Nor the pages that aren't the app, with their pictures:
          // one of those would stop every update, because lib/rightFile.ts takes them for a broken copy of it.
          globIgnores: ['assets/MapView-*', 'assets/maplibre-*', 'assets/GestorArea-*', 'imagens/**', ...PUBLIC_PAGES.map((path) => `${path.slice(1)}.html`)],
          // Matches nothing, so every file gets a fingerprint of its content. An update then always
          // asks the server, never the browser's own copy, which could be a wrong answer it kept.
          dontCacheBustURLsMatching: /(?!)/,
        },
        manifest: {
          id: base,
          name: demo ? '5aside (demo)' : '5aside',
          short_name: '5aside',
          description: 'Vê quem vai ao jogo, faz equipas equilibradas e divide o preço do campo. Também organiza torneios de futebol 5.',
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
          // Shown by Android before installing. The pictures come with the public pages, which the demo doesn't have.
          screenshots: demo
            ? []
            : [
                { src: 'imagens/jogo.webp', sizes: '780x1280', type: 'image/webp', form_factor: 'narrow', label: 'Quem vai ao jogo' },
                { src: 'imagens/equipas.webp', sizes: '780x1280', type: 'image/webp', form_factor: 'narrow', label: 'Equipas equilibradas' },
                { src: 'imagens/torneio.webp', sizes: '780x1280', type: 'image/webp', form_factor: 'narrow', label: 'A página de um torneio' },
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
    test: {
      // As on GitHub, where there's no .env.local. Without this, a test that needs the server passes here and fails there.
      env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' },
      // Tests see every stylesheet as empty, but src/design.test.ts checks the colours in this one.
      css: { include: [/src\/styles\.css/] },
    },
  }
})
