import { describe, expect, it } from 'vitest';
import { INSTRUMENTS, degreeToHz } from './motifs';
import { planBedBar } from './radio';
import { BAR_SECONDS, averageDensity, barRoot, instrumentsForNight, nightIntensity, planBar } from './score';

describe('the score', () => {
  it('is deterministic', () => {
    for (const night of [1, 5, 12]) {
      for (let bar = 0; bar < 20; bar++) expect(planBar(night, bar, 7)).toEqual(planBar(night, bar, 7));
    }
    const a = JSON.stringify(Array.from({ length: 40 }, (_, b) => planBar(9, b, 1)));
    const b = JSON.stringify(Array.from({ length: 40 }, (_, bar) => planBar(9, bar, 2)));
    expect(a).not.toBe(b);
  });

  it('night 1 is almost nothing: a single soft tone now and then', () => {
    let played = 0;
    for (let bar = 0; bar < 400; bar++) {
      const events = planBar(1, bar);
      expect(events.length).toBeLessThanOrEqual(1);
      for (const e of events) {
        expect(e.instrument).toBe('glass');
        expect(e.vel).toBeLessThanOrEqual(0.3);
      }
      played += events.length;
    }
    expect(played).toBeGreaterThan(60);
    expect(played).toBeLessThan(150);
    // On average more than ten seconds of nothing between tones.
    expect((400 * BAR_SECONDS) / played).toBeGreaterThan(10);
  });

  it('grows night by night and is still sparse on night 12', () => {
    const density = Array.from({ length: 12 }, (_, i) => averageDensity(i + 1));
    for (let i = 1; i < 12; i++) expect(density[i], `night ${i + 1}`).toBeGreaterThanOrEqual((density[i - 1] as number) - 0.05);
    expect(density[0]).toBeLessThan(0.35);
    expect(density[5]).toBeGreaterThan((density[0] as number) * 4);
    expect(density[11]).toBeGreaterThan((density[5] as number) * 1.5);
    expect(density[11]).toBeLessThan(9);
    for (let bar = 0; bar < 300; bar++) expect(planBar(12, bar).length).toBeLessThanOrEqual(13);
  });

  it('instruments join in the stated order', () => {
    expect(instrumentsForNight(1)).toEqual(['glass']);
    expect(instrumentsForNight(4)).toContain('pad');
    expect(instrumentsForNight(5)).not.toContain('flute');
    expect(instrumentsForNight(8)).toContain('shaker');
    expect(instrumentsForNight(12)).toEqual(['glass', 'kalimba', 'pad', 'flute', 'shaker', 'lowPluck']);
    for (let night = 1; night <= 12; night++) {
      const allowed = instrumentsForNight(night);
      const used = new Set<string>();
      for (let bar = 0; bar < 200; bar++) for (const e of planBar(night, bar)) used.add(e.instrument);
      for (const u of used) expect(allowed, `night ${night}`).toContain(u);
      if (night >= 2) expect(used.size, `night ${night}`).toBe(allowed.length);
    }
  });

  it('every note is in the bar, in range and playable', () => {
    for (let night = 1; night <= 12; night++) {
      for (let bar = 0; bar < 100; bar++) {
        let last = -1;
        for (const e of planBar(night, bar)) {
          expect(e.beat).toBeGreaterThanOrEqual(last);
          last = e.beat;
          expect(e.beat).toBeLessThan(4);
          expect(INSTRUMENTS).toContain(e.instrument);
          expect(e.vel).toBeGreaterThan(0);
          expect(e.vel).toBeLessThanOrEqual(1);
          expect(e.len).toBeGreaterThan(0);
          const hz = degreeToHz(e.degree, e.octave);
          expect(hz).toBeGreaterThan(55);
          expect(hz).toBeLessThan(2400);
        }
      }
    }
  });

  it('harmony stays home early and moves later', () => {
    for (let bar = 0; bar < 8; bar++) expect(barRoot(3, bar)).toBe(0);
    expect([0, 1, 2, 3].map((b) => barRoot(8, b))).toEqual([0, 0, -1, 3]);
    expect(nightIntensity(1)).toBe(0);
    expect(nightIntensity(12)).toBe(1);
    expect(nightIntensity(40)).toBe(1);
  });
});

describe('the radio music bed', () => {
  it('repeats every four bars and stays light', () => {
    for (let bar = 0; bar < 4; bar++) {
      const notes = planBedBar(bar);
      expect(planBedBar(bar + 4)).toEqual(notes);
      expect(notes.length).toBeLessThanOrEqual(14);
      expect(notes.filter((n) => n.kind === 'bass').length).toBeGreaterThanOrEqual(1);
      for (const n of notes) {
        expect(n.beat).toBeGreaterThanOrEqual(0);
        expect(n.beat).toBeLessThan(4);
      }
    }
  });
});
