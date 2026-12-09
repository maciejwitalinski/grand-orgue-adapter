import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// W dev mode Vite proxy'uje /api na serwer Electrona (port 3000),
// więc UI woła względne ścieżki i działa tak samo w dev i na produkcji.
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
  },
});