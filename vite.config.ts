import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// BASE_PATH is set by the deploy workflow to the GitHub Pages sub-path
// (for example "/the-last-ferry/"). The default "./" keeps every asset URL
// relative, so the same build also works from any folder or a local preview.
export default defineConfig(({ mode }) => {
  const base = loadEnv(mode, '.', 'BASE_PATH').BASE_PATH || './';
  return {
    base,
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 900,
    },
    server: { host: true },
    test: {
      include: ['src/**/*.test.ts'],
      environment: 'node',
    },
  };
});
