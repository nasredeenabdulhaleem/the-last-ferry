import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTS, BONES, GESTURES, LAP_RULES, STAGE_MOVES, resolveAct, type ActDef } from './acts';

/** Every `# act:<who>:<action>` in the story, with how often it is used. */
function storyActs(): Map<string, number> {
  const dir = resolve(process.cwd(), 'story');
  const out = new Map<string, number>();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.ink'))) {
    for (const raw of readFileSync(resolve(dir, file), 'utf8').split('\n')) {
      if (raw.trim().startsWith('//')) continue;
      for (const m of raw.matchAll(/#\s*act:([a-z0-9_]+):([a-z0-9_]+)/g)) out.set(`${m[1]}:${m[2]}`, (out.get(`${m[1]}:${m[2]}`) ?? 0) + 1);
    }
  }
  return out;
}

/** People the cast has no model for (a crab, a baby in arms): nothing of theirs can be acted. */
const NO_MODEL = new Set(['crab', 'baby']);

describe('the gesture vocabulary', () => {
  const acts = storyActs();

  it('finds the story', () => {
    expect(acts.size).toBeGreaterThan(300);
  });

  it('answers every action the story uses, fewer than one in ten with the generic gesture', () => {
    const tally = { stage: 0, table: 0, verb: 0, generic: 0, noModel: 0 };
    const generic: string[] = [];
    const guessed: string[] = [];
    let uses = 0;
    for (const [key, n] of acts) {
      const [who, action] = key.split(':') as [string, string];
      uses += n;
      if (NO_MODEL.has(who)) {
        tally.noModel += n;
        continue;
      }
      if (STAGE_MOVES.test(action) && !ACTS.has(action)) {
        tally.stage += n;
        continue;
      }
      const found = resolveAct(action);
      tally[found.via] += n;
      if (found.via === 'generic') generic.push(key);
      if (found.via === 'verb') guessed.push(`${key}->${found.gesture}`);
    }
    console.info(`[acts] ${acts.size} ids, ${uses} uses: ${JSON.stringify(tally)}; guessed from the verb: ${guessed.join(', ') || 'none'}; generic: ${generic.join(', ') || 'none'}`);
    expect((tally.generic + tally.noModel) / uses).toBeLessThan(0.1);
    // Everything the story uses today is chosen by hand, not guessed.
    expect(generic).toEqual([]);
  });

  it('guesses a sensible gesture for ids the story has not used yet', () => {
    expect(resolveAct('give_umbrella').gesture).toBe('give');
    expect(resolveAct('walk_to_market').gesture).toBe('walk_away');
    expect(resolveAct('run_off_again').gesture).toBe('run_off');
    expect(resolveAct('hold_up_lamp').gesture).toBe('hold_up');
    expect(resolveAct('cover_face_again').gesture).toBe('cover_face');
    expect(resolveAct('zzz_unheard_of').via).toBe('generic');
  });

  it('only names bones the rig has, and every walk has somewhere to go', () => {
    const defs: ActDef[] = [...Object.values(GESTURES), ...ACTS.values()];
    for (const d of defs) {
      for (const b of Object.keys(d.bones ?? {})) expect(BONES).toContain(b);
      const wob = d.wobble ? (Array.isArray(d.wobble) ? d.wobble : [d.wobble]) : [];
      for (const w of wob) expect(BONES).toContain(w.bone);
      if (d.move) expect(d.move.dist).toBeGreaterThan(0);
      expect(d.dur).toBeGreaterThan(0);
    }
  });

  it('keeps the face up after the brim is lifted (night 11, the two faces)', () => {
    const d = resolveAct('lift_brim').def;
    expect(d.hold).toBe(true);
    expect(d.bones?.head?.[0]).toBeLessThan(-15);
    // The hand lets go of the brim long before the head comes down.
    expect(d.reachFor).toBeGreaterThan(1);
    expect(d.reachFor).toBeLessThan(d.dur / 2);
  });

  it('hands on only things the story really takes away', () => {
    for (const key of LAP_RULES.carried) {
      expect(LAP_RULES.takes[key]).toBeDefined();
      expect(acts.has(key)).toBe(true);
      // Somebody else's thing: the one who acts is not the one who had it.
      expect(key.split(':')[0]).not.toBe(LAP_RULES.takes[key]);
    }
  });
});
