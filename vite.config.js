import {defineConfig} from 'vite'
import {readFile} from 'node:fs/promises'
import {modelPaths,snowTexture} from './src/world/catalog.js'

// Keep original model packs in public for authoring. Ship only game assets.
export default defineConfig({
  build:{copyPublicDir:false},
  plugins:[{name:'frostfront-game-assets',apply:'build',async generateBundle(){
    const paths=[...Object.values(modelPaths).map(p=>p+'.glb'),snowTexture]
    for(const path of paths){
      const fileName='assets/'+path
      this.emitFile({type:'asset',fileName,source:await readFile(new URL('./public/'+fileName,import.meta.url))})
    }
  }}]
})
