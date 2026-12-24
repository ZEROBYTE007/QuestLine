import {build} from 'vite'
import {transform} from 'esbuild'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'
import {Script} from 'node:vm'
const mime={ttf:'font/ttf',glb:'model/gltf-binary',svg:'image/svg+xml',webp:'image/webp',png:'image/png'}
const asset=name=>'data:'+mime[name.split('.').pop()]+';base64,'+fs.readFileSync('public/'+name).toString('base64')
const portable={name:'inline-public-assets',enforce:'pre',
// A file:// page can create a classic blob worker even when the browser
// rejects module workers on an opaque origin. Keep the PDF parser off-thread.
async load(id) {
  if (!id.endsWith('/pdfjs-dist/build/pdf.worker.min.mjs?raw')) return
  const source = fs.readFileSync(id.split('?')[0], 'utf8')
  const worker = await transform(source, {
    format: 'iife', minify: true, define: { 'import.meta.url': 'self.location.href' }
  })
  return 'export default ' + JSON.stringify(worker.code)
},
transform(source,id){
if(!/\.[jt]sx?$/.test(id)||id.includes('node_modules'))return
if(id.endsWith('/companionAssets.ts')){
  const assets=Object.fromEntries(fs.readdirSync('public/companions').filter(f=>/\.(glb|svg|webp)$/.test(f)).map(f=>[f,asset('companions/'+f)]))
  if(Object.keys(assets).length!==90||!source.includes('{} /* embeddedCompanions */'))throw Error('Incomplete companion assets')
  return source.replace('{} /* embeddedCompanions */',()=>JSON.stringify(assets))
}
return source.replaceAll('./face.png',asset('face.png')).replaceAll('./laurel.png',asset('laurel.png'))
}}
const result=await build({configFile:false,define:{'import.meta.env.VITE_ONLINE_ENABLED':'"false"','import.meta.env.QUESTLINE_STANDALONE':'true'},plugins:[portable,react(),tailwind()],resolve:{alias:{'@':process.cwd()}},logLevel:'error',build:{write:false,assetsInlineLimit:2000000,cssCodeSplit:false,modulePreload:false,rollupOptions:{output:{inlineDynamicImports:true,format:'iife',name:'Questline'}}}})
const code=result.output.find(f=>f.isEntry).code
if(code.split('data:model/gltf-binary;base64,').length !== 31) throw Error('Missing embedded cat models')
new Script(code)
const css=result.output.find(f=>f.fileName.endsWith('.css')).source.replaceAll('/wordmark.ttf',asset('wordmark.ttf')).replaceAll('/summit.webp',asset('summit.webp'))
const html=fs.readFileSync('index.html','utf8').replace(/<link rel="manifest"[^>]+>/,'').replace('./icon.svg',asset('icon.svg')).replace('./apple-icon.png',asset('apple-icon.png')).replace('</head>',()=>'<style>'+css+'</style></head>').replace(/<script [^>]+><\/script>/,()=>'<script>'+code.replace(/<\/script/gi,'<\\/script')+'</script>')
if(css.includes('/assets/')||css.includes('/companions.png')||code.includes('/cat-')||!code.includes('Open Fullscreen Chat'))throw Error('Check assets')
const output = process.argv.includes('--preview') ? 'build/Questline-Companions.html' : 'dist/Questline-V5.8.html'
fs.mkdirSync(path.dirname(output),{recursive:true})
fs.writeFileSync(output,html)
console.log('Standalone ready', html.length)
