import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// MULTI_IDE_OUT_DIR is set by the multi-IDE build runner so each build lands in its own folder.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: process.env.MULTI_IDE_OUT_DIR ?? 'dist',
    emptyOutDir: true,
  },
});
