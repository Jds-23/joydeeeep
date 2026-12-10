import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills'


// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
    nodePolyfills({
      include: ['events'],
    }),
  ],
  // sqlite-wasm finds its own .wasm file; prebundling would move it away
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  server: {
    // `wrangler dev` serves the model proxy; run it alongside `vite`
    proxy: { '/api': 'http://localhost:8788', '/auth': 'http://localhost:8788' },
  },
})
