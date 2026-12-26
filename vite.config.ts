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
      // A sound file is never folded into the program as text, however small (Vite does that under
      // 4 kB): a one-word recorded line must stay a file of its own, fetched when it is spoken, or
      // hundreds of them would ride in the first download.
      assetsInlineLimit: (file: string) => (/\.(mp3|ogg|m4a|wav)$/.test(file) ? false : undefined),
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
              // The table of recorded voice lines (one address a line, a few thousand of them; the
              // recordings themselves are fetched one by one as they are spoken) changes only when
              // voices are added: its own file too, so it is not downloaded again with every game fix.
              { name: 'voices', test: /src[\\/]audio[\\/]voiceGlob\.ts$/, priority: 2 },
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
