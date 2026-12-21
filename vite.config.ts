import { defineConfig } from 'vitest/config'

export default defineConfig({
  // GitHub Pages serves the site from /<repo-name>/.
  base: '/cubefield/',
  // Three.js alone is ~520 kB minified; the default 500 kB warning would always fire.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    passWithNoTests: true,
  },
})
