import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const previa = process.env.PREVIA === '1';
export default defineConfig({
  root: 'web', plugins: [react()], base: previa ? './' : '/',
  define: { __PREVIA__: JSON.stringify(previa) },
  build: { outDir: previa ? '../.previa' : '../dist', emptyOutDir: true, chunkSizeWarningLimit: 900, ...(previa ? { assetsInlineLimit: 1e8, cssCodeSplit: false, rolldownOptions: { output: { codeSplitting: false } } } : {}) },
  server: { fs: { allow: ['..'] }, proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false } } },
});
