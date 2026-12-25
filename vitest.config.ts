import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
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
  test: {
    include: ['apps/*/tests/**/*.test.ts', 'packages/*/tests/**/*.test.ts'],
  },
});
