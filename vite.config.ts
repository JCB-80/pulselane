import { defineConfig } from 'vite';

const proxy = { '/api/league': 'http://127.0.0.1:18890' };
export default defineConfig({
  base: './',
  server: { proxy },
  preview: { proxy },
  build: { outDir: 'dist', assetsDir: 'assets', sourcemap: false, target: 'es2020' },
});
