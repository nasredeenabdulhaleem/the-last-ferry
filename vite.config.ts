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
      chunkSizeWarningLimit: 800,
      rolldownOptions: {
        output: {
          // The two libraries change far less often than the game: each gets its own file, so a
          // returning player's browser keeps them when only the game has changed, and the three
          // files download side by side. The debug overlay, its story panels and the sound audition
          // are separate files already (dynamic imports in src/main.ts) and load only with ?debug=1.
          codeSplitting: {
            groups: [
              { name: 'three', test: /node_modules[\\/]three[\\/]/, priority: 2 },
              { name: 'ink', test: /node_modules[\\/]inkjs[\\/]/, priority: 2 },
            ],
          },
        },
      },
    },
    server: { host: true },
    test: {
      include: ['src/**/*.test.ts'],
      environment: 'node',
    },
  };
});
