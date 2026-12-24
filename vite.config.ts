import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import {VitePWA} from 'vite-plugin-pwa'
const rootDir=decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1')
// Keep standalone releases in dist, but never precache a previous build's assets.
const emitted = new Set<string>()
export default defineConfig({
  base: './',
  build: { emptyOutDir: false },
  resolve: { alias: { '@': rootDir } },
  // Serve on this computer only. To test from a phone on a trusted network, run `npm run dev -- --host`.
  server: { host: '127.0.0.1', port: 3000 },
  plugins: [
    react(),
    tailwind(),
    {
      name: 'questline-current-assets',
      enforce: 'post',
      generateBundle(_, bundle) {
        emitted.clear()
        for (const file of Object.keys(bundle)) emitted.add(file)
      },
    },
    VitePWA({
      manifest: false,
      registerType: 'autoUpdate',
      workbox: {
        maximumFileSizeToCacheInBytes: 8000000,
        globIgnores: ['**/Questline-V*.html'],
        globPatterns: ['**/*.{js,css,html,woff2,ttf,json,png,webp,svg,glb}'],
        manifestTransforms: [async entries => ({
          manifest: entries.filter(entry => !entry.url.startsWith('assets/') || emitted.has(entry.url)),
        })],
      },
    }),
  ],
})
