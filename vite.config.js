import { defineConfig } from 'vite';

// The game entry lives in game/; the repo root is the GitHub Pages site (landing page),
// so `npm run build` writes the playable build to play/ (committed, served at /play/).
// Relative base keeps it working from any sub-path.
export default defineConfig({
  root: 'game',
  publicDir: '../public',
  base: './',
  build: { outDir: '../play', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});
