/** For tests only: compile a night from the .ink files on disk. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileInk } from './compileCore';
import { createNightLoader, nightFile, type NightLoader } from './loader';
import { NightRunner } from './runner';

const storyDir = resolve(process.cwd(), 'story');
const cache = new Map<string, string>();

export function readStoryFile(name: string): string {
  return readFileSync(resolve(storyDir, name), 'utf8');
}

export function compileNightFromDisk(night: number): string {
  const main = `${nightFile(night)}.ink`;
  const hit = cache.get(main);
  if (hit) return hit;
  const { json, issues } = compileInk(main, readStoryFile);
  if (!json || issues.length) throw new Error(`${main} did not compile:\n${issues.join('\n')}`);
  cache.set(main, json);
  return json;
}

/** A loader that knows only the nights given (default: night 1). */
export function diskNightLoader(nights: readonly number[] = [1]): NightLoader {
  return createNightLoader(
    async (night) => (nights.includes(night) ? compileNightFromDisk(night) : null),
    async () => {
      const first = nights[0] ?? 1;
      const defaults = new NightRunner(compileNightFromDisk(first)).defaults();
      return { schema: Number(defaults['story_schema'] ?? 1), nights: [], defaults };
    },
  );
}
