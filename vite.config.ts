import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative base supports HTTPS hosting in an AppMint/Android WebView subpath.
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', assetsDir: 'assets', sourcemap: false, emptyOutDir: true, manifest: true },
  server: { host: '0.0.0.0' },
  preview: { host: '0.0.0.0' },
});
