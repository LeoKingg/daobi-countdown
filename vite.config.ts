import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appName = process.env.APP || 'daobi-countdown';
const appRoot = path.resolve(__dirname, 'apps', appName);

export default defineConfig({
  root: appRoot,
  base: './',
  resolve: {
    alias: {
      '@dy/shared-rng': path.resolve(__dirname, 'packages/shared-rng/src/index.ts'),
      '@dy/shared-audio': path.resolve(__dirname, 'packages/shared-audio/src/index.ts'),
      '@dy/shared-poster': path.resolve(__dirname, 'packages/shared-poster/src/index.ts'),
      '@dy/shared-monetization': path.resolve(
        __dirname,
        'packages/shared-monetization/src/index.ts'
      ),
      '@dy/shared-platform': path.resolve(
        __dirname,
        'packages/shared-platform/src/index.ts'
      ),
    },
  },
  build: {
    target: 'es2022',
    outDir: path.resolve(appRoot, 'dist'),
    assetsDir: 'assets',
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 5173,
    host: true,
  },
});
