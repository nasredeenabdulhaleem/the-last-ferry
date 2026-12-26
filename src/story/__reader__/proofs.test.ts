// Story proofs. The work is done by tools/reader (plain JavaScript, also used
// by `npm run story:check` and `npm run story:read`); this file is only the
// door vitest comes in by. See tools/reader/README.md.
import { describe, expect, it } from 'vitest';
import { miniProofs, miniRead, realProofs, realStory } from '../../../tools/reader/testkit.mjs';

const LONG = 300_000;

// The reader itself, on a small made-up story with the real game's shape.
// These run whether or not the real nights exist.
describe('the automatic reader (on its own small story)', () => {
  it('reads a sound story from night 1 to the last scene without a finding', () => {
    const r = miniRead();
    expect(r.errors).toEqual([]);
    expect(r.complete).toBe(r.games);
    expect(Object.keys(r.endings).sort()).toEqual(['Everybody Out', 'Morning', 'The Empty Jetty', 'Three Seats']);
    expect(r.epilogues).toBeGreaterThan(0);
  }, LONG);

  it('reports a dead end', () => {
    expect(miniRead({ deadEnd: true }, 13).codes).toContain('dead-end');
  }, LONG);

  it('reports a score that goes back', () => {
    const codes = miniRead({ badValue: true }, 26).codes;
    expect(codes).toContain('value-went-back');
  }, LONG);

  it('reports a night that reads ink memory across a save', () => {
    expect(miniRead({ visitCount: true }, 26).codes).toContain('resume');
  }, LONG);

  it('finds a witness for every ending and for every single choice', () => {
    const p = miniProofs({}, { nights: [7, 11] });
    expect(p.failures).toEqual([]);
    expect(p.endings).toEqual({ Morning: true, 'Everybody Out': true, 'Three Seats': true, 'The Empty Jetty': true, epilogue: true });
    expect(p.checked).toBeGreaterThan(15);
    expect(p.ok).toBe(p.checked);
  }, LONG);

  it('names the one choice that blocks Morning in a story broken on purpose', () => {
    const p = miniProofs({ blocker: true }, { nights: [11] });
    expect(p.blocked).toEqual(['night11 dawn:rest']);
    expect(p.undecided).toEqual([]);
  }, LONG);
});

// The real story. Skipped, loudly, while a night is missing; strict as soon as
// all twelve nights and the epilogue exist, or at once with REQUIRE_ALL=1.
const story = realStory();
if (!story.strict) console.warn(`\n\n  ${'!'.repeat(100)}\n  ${story.message}\n  ${'!'.repeat(100)}\n`);

describe('the story (real ink)', () => {
  it.skipIf(!story.strict)('has all twelve nights and the epilogue, and they compile', () => {
    expect([...story.missing, ...story.broken]).toEqual([]);
  });

  it.skipIf(!story.strict)('reaches all four endings and the true last scene, and no single choice blocks Morning', () => {
    const p = realProofs();
    // Every line below is a counterexample or an unreachable ending, in words.
    expect(p.failures).toEqual([]);
    expect(p.endings).toEqual({ Morning: true, 'Everybody Out': true, 'Three Seats': true, 'The Empty Jetty': true, epilogue: true });
    expect(p.rough).toBe(true);
    expect(p.checked).toBeGreaterThan(0);
    expect(p.blocked).toEqual([]);
    expect(p.undecided).toEqual([]);
  }, LONG);
});
