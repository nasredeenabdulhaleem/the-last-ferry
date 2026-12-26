import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// BASE_PATH is set by the deploy workflow to the GitHub Pages sub-path
// (for example "/the-last-ferry/"). The default "./" keeps every asset URL
// relative, so the same build also works from any folder or a local preview.
export default defineConfig(({ mode }) => {
  const base = loadEnv(mode, '.', 'BASE_PATH').BASE_PATH || './';
  return {
    base,
    plugins: [
      {
        // three's DRACOLoader carries its own copies of the Draco decoder as assets. The game
        // always fetches the decoder from public/draco (setDecoderPath), so those copies
        // (about 1.3 MB) are never asked for: leave them out of the build.
        name: 'drop-unused-draco',
        apply: 'build' as const,
        generateBundle(_options: unknown, bundle: Record<string, unknown>) {
          for (const file of Object.keys(bundle)) if (/(^|\/)draco_(decoder|wasm_wrapper)-/.test(file)) delete bundle[file];
        },
      },
    ],
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 1500,
    },
    server: { host: true },
    test: {
      include: ['src/**/*.test.ts'],
      environment: 'node',
    },
  };
});
