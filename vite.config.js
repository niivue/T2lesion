import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: {
    open: 'index.html',
  },
  // pre-bundling loses the dcm2niix worker
  optimizeDeps: {
    exclude: ['@niivue/dcm2niix']
  }
})
