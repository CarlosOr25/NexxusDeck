import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      // Proxy para servir imágenes de renders y art_crops desde el backend
      '/storage': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
