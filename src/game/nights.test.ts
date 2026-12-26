/**
 * Every night that has been written, played in order through the real flow
 * machine with a mock world: the contract between the story files and the
 * game holds for all of them, not only night 1.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nightFile } from '../story/loader';
import { orderForScreen } from './game';
import { autoplay, makeRig, seeded, silent, talkative, untilNightEnd, type Policy } from './testkit';

const written: number[] = [];
for (let n = 1; n <= 12; n++) if (existsSync(resolve(process.cwd(), 'story', `${nightFile(n)}.ink`))) written.push(n);
const inOrder = written.filter((n, i) => n === i + 1);
const LIMIT = Number((globalThis as { NIGHTS_LIMIT?: number }).NIGHTS_LIMIT ?? 12);

/**
 * Later nights let Tari seat people and ask them to wait again, for as long as
 * the player likes. A bot must not: the second time it is offered exactly the
 * same things, it rings the bell if it can, and otherwise tries the next thing.
 */
function bounded(policy: Policy): Policy {
  const seen = new Map<string, number>();
  return (set, game) => {
    const key = `${game.night}|${set.kind}|${set.choices.map((c) => `${c.kind}:${c.id}:${c.label}`).join('|')}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    if (n === 0) return policy(set, game);
    const shown = orderForScreen(set);
    const bell = set.kind === 'hotspots' ? shown.find((c) => c.id === 'bell') : undefined;
    return bell ?? shown[n % shown.length]!;
  };
}

async function playAll(basePolicy: Policy): Promise<{ ended: number[]; problems: string[] }> {
  const policy = bounded(basePolicy);
  const rig = makeRig({ nights: inOrder });
  const problems: string[] = [];
  const ended: number[] = [];
  rig.game.events.on('nightEnd', (n) => ended.push(n.night));
  autoplay(rig, policy);
  let done = untilNightEnd(rig, 20_000);
  await rig.game.newGame(0);
  for (;;) {
    await done;
    for (const p of rig.game.storyProblems) problems.push(p);
    const next = rig.game.nextCard;
    if (!next || !next.available || next.nextNight === null || next.nextNight > LIMIT) return { ended, problems };
    done = untilNightEnd(rig, 20_000);
    expect(await rig.game.beginNextNight()).toBe(true);
  }
}

describe(`all written nights in order (${inOrder.join(', ')})`, () => {
  it.each([
    ['talkative', talkative],
    ['silent', silent],
    ['seeded 7', seeded(7)],
    ['seeded 99', seeded(99)],
  ] as const)('plays through every night: %s', async (_name, policy) => {
    const r = await playAll(policy);
    expect(r.problems).toEqual([]);
    expect(r.ended).toEqual(inOrder);
  }, 240_000);

  const hasEpilogue = existsSync(resolve(process.cwd(), 'story', 'epilogue.ink'));

  it.runIf(hasEpilogue && inOrder.includes(12))('after night 12 comes the epilogue when the story says it is open, and otherwise the ending card', async () => {
    for (const open of [true, false]) {
      const rig = makeRig({ nights: [1, 12, 13] });
      const stop = autoplay(rig, bounded(silent));
      await rig.game.newGame(0);
      let done = untilNightEnd(rig, 20_000);
      expect(await rig.game.debugNight(12)).toBe(true);
      // The three values epilogue_open() reads (state.ink), set just before the night ends.
      rig.game.events.on('phase', ({ phase }) => {
        if (phase !== 'lastbeat' || rig.game.night !== 12) return;
        rig.game.debugSetVar('looked_again_note', open);
        rig.game.debugSetVar('made_promise', open);
        rig.game.debugSetVar('left_alone', false);
      });
      await done;
      const card = rig.game.nextCard!;
      expect(card.night).toBe(12);
      expect(card.nextTitle).not.toBe('');
      if (!open) {
        expect(card.nextNight).toBeNull();
        stop();
        continue;
      }
      expect(card).toMatchObject({ nextNight: 13, available: true });
      expect(rig.saves.getContinue()).toMatchObject({ night: 13, nightTitle: 'Exact Change' });
      done = untilNightEnd(rig, 20_000);
      expect(await rig.game.beginNextNight()).toBe(true);
      await done;
      expect(rig.game.storyProblems).toEqual([]);
      expect(rig.game.nextCard).toMatchObject({ night: 13, nextNight: null, nextTitle: 'The Last Ferry', available: false });
      stop();
    }
  }, 120_000);
});
