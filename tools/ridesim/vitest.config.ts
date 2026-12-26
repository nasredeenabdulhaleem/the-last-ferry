import { defineConfig } from 'vitest/config';

/** `npx vitest run --config tools/ridesim/vitest.config.ts`: the ride simulation, kept out of the normal test run. */
export default defineConfig({
  test: { include: ['tools/ridesim/**/*.sim.ts'], environment: 'node', testTimeout: 600_000 },
});
