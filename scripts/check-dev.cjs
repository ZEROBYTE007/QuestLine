// Run before Vite so a missing dependency after a pull has a useful error
// even when the dev server itself hasn't been installed yet.
const { existsSync } = require('node:fs')
const { join } = require('node:path')
const { dependencies } = require('../package.json')

const devServer = ['vite', '@vitejs/plugin-react', '@tailwindcss/vite', 'tailwindcss', 'vite-plugin-pwa']
const missing = [...Object.keys(dependencies), ...devServer].filter(name => {
  // Some packages only export subpaths, so resolving their root can fail.
  return !require.resolve.paths(name).some(dir => existsSync(join(dir, name, 'package.json')))
})

if (missing.length) {
  console.error('Questline is missing required packages:', missing.join(', '))
  console.error('From the Questline folder, run these commands in order:\n\n  npm ci\n  npm run dev\n')
  process.exitCode = 1
}
