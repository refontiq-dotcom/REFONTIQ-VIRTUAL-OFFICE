import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/

// Rassemble `three` (et les sous-chemins résolus par le bundler) dans un
// chunk unique partagé et cacheable.
// - Déclarée avant l'appel à `defineConfig`, qui s'exécute au chargement du
//   module : une constante déclarée après serait dans sa zone de temporal
//   dead zone (erreur TS2448 de `tsc -b`).
// - `manualChunks` ici est une fonction car Rolldown (Vite 8) a abandonné
//   l'ancienne forme objet de Rollup.
const threeVendorChunk = (moduleId: string): string | null => {
  const normalized = moduleId.replace(/\\/g, '/')
  if (
    normalized.includes('node_modules/three/') ||
    normalized.endsWith('node_modules/three')
  ) {
    return 'vendor-three'
  }
  return null
}

export default defineConfig({
  plugins: [react()],
  build: {
    // three.js (≈ 700 kB minifié) est isolé dans ce chunk partagé :
    // il est chargé à la demande avec la scène 3D (lazy import de Scene.tsx)
    // et mis en cache par le navigateur au-delà du premier chargement.
    rolldownOptions: {
      output: {
        manualChunks: threeVendorChunk,
      },
    },
    // three.js seul dépasse 500 kB, c'est inhérent à la bibliothèque :
    // on ajuste la limite pour que le signalement ne masque pas les
    // éventuels vrais grossissements du code applicatif.
    chunkSizeWarningLimit: 800,
  },
})
