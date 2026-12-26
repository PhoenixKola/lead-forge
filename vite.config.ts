import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = import.meta.dirname;

export default defineConfig({
  root: path.join(root, 'web'),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@shared': path.join(root, 'shared'), '@': path.join(root, 'web', 'src') },
  },
  worker: { format: 'es' },
  build: { outDir: path.join(root, 'web', 'dist'), emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${process.env.PORT || 4173}` },
  },
});
