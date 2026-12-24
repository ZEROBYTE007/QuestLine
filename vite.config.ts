import {defineConfig, loadEnv} from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import {VitePWA} from 'vite-plugin-pwa'
const rootDir=decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1')
// Keep standalone releases in dist, but never precache a previous build's assets.
const emitted = new Set<string>()
// Amplify supplies these two public values at build time and in local run.
// Only allowlist the endpoint and publishable client key. Never expose the full environment.
const amplify = loadEnv('', rootDir, 'AMPLIFY_BACKEND_')
const awsUrl = amplify.AMPLIFY_BACKEND_URL?.replace(/\/$/, '')
const awsKey = amplify.AMPLIFY_BACKEND_PUBLISHABLE_KEY
// Catch misconfigured build inputs before shipping a credential in a public asset.
// The service authenticates requests. This guard only checks the declared key type.
function publicSettings(url: string, key: string) {
  if (/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url)) return key === 'hpk_v1.local'
  if (!/^https:\/\/[a-z0-9-]+\.backend\.amplify\.app$/.test(url)) return false
  try {
    const payload = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(payload))['https://amplifygen3.aws/claims/apikey_type'] === 'publishable'
  } catch {
    return false
  }
}
if ((awsUrl || awsKey) && !publicSettings(awsUrl || '', awsKey || '')) throw Error('Invalid Amplify public configuration')
export default defineConfig({
  define: {
    'import.meta.env.VITE_QL_AWS_URL': JSON.stringify(awsUrl || ''),
    'import.meta.env.VITE_QL_AWS_KEY': JSON.stringify(awsKey || ''),
    ...(awsUrl ? { 'import.meta.env.VITE_ONLINE_ENABLED': JSON.stringify('true') } : {}),
  },
  base: awsUrl ? '/' : './',
  build: { ...(awsUrl ? { outDir: 'build/aws', emptyOutDir: true } : { emptyOutDir: false }), rollupOptions: { maxParallelFileOps: 32 } },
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
