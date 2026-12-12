import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:5000', '/media': 'http://localhost:5000' },
  },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: { output: { manualChunks(id) { if (/node_modules\/(recharts|d3-|victory-vendor|decimal\.js-light|internmap|es-toolkit|immer|reselect|redux|react-redux|@reduxjs)/.test(id)) return 'charts'; } } },
  },
});
