// Placeholder. From phase 3 this compiles the ink files in story/ and runs
// the automatic reader over every night. For now there is no story to check.
import { readdirSync } from 'node:fs';

const inkFiles = readdirSync(new URL('../story/', import.meta.url)).filter((f) => f.endsWith('.ink'));
if (inkFiles.length > 0) {
  console.error(`story:check: found ${inkFiles.length} ink file(s) but the checker is not written yet.`);
  process.exit(1);
}
console.log('story:check: no ink files yet (story arrives in phase 3). Nothing to check.');
