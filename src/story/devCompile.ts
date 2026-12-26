/** Dev server only: compile a night from the raw .ink files that Vite serves. */
import { compileInk, titleOf } from './compileCore';
import { hashText, nightFile, type StoryManifest } from './loader';
import { NightRunner } from './runner';

const files = import.meta.glob('/story/**/*.ink', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

let sources: Promise<Map<string, string>> | null = null;
function readAll(): Promise<Map<string, string>> {
  return (sources ??= (async () => {
    const out = new Map<string, string>();
    await Promise.all(
      Object.entries(files).map(async ([path, load]) => {
        out.set(path.replace(/^\/story\//, ''), await load());
      }),
    );
    return out;
  })());
}

export async function compileNightInBrowser(night: number): Promise<string | null> {
  const all = await readAll();
  const main = `${nightFile(night)}.ink`;
  if (!all.has(main)) return null;
  const { json, issues } = compileInk(main, (name) => {
    const text = all.get(name);
    if (text === undefined) throw new Error(`INCLUDE not found: ${name}`);
    return text;
  });
  if (issues.length) console.warn(`[ink] ${main}:\n  ${issues.join('\n  ')}`);
  return json;
}

export async function manifestInBrowser(): Promise<StoryManifest | null> {
  const all = await readAll();
  const nights: StoryManifest['nights'] = [];
  let defaults: StoryManifest['defaults'] | null = null;
  for (let n = 1; n <= 12; n++) {
    const src = all.get(`${nightFile(n)}.ink`);
    if (src === undefined) continue;
    // Every night includes the same state.ink, so one compile gives the defaults.
    if (defaults === null) {
      const json = await compileNightInBrowser(n);
      if (json) defaults = new NightRunner(json).defaults();
    }
    nights.push({ night: n, title: titleOf(src), file: `${nightFile(n)}.json`, hash: hashText(src) });
  }
  if (nights.length === 0 || defaults === null) return null;
  return { schema: Number(defaults['story_schema'] ?? 1), nights, defaults };
}
