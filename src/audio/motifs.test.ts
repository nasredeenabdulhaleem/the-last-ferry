import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS } from './characters';
import { INSTRUMENTS, MOTIFS, MOTIF_IDS, contour, degreeSteps, degreeToHz, degreeToMidi, motifDuration, motifFor, motifMidi } from './motifs';

describe('motif data', () => {
  it('has a phrase for every main character', () => {
    for (const id of CHARACTER_IDS) if (id !== 'stranger') expect(MOTIFS[id], id).toBeDefined();
    expect(MOTIF_IDS).toHaveLength(14);
  });

  it.each(MOTIF_IDS)('%s is a short, playable phrase', (id) => {
    const m = MOTIFS[id];
    expect(m.id).toBe(id);
    expect(m.notes.length).toBeGreaterThanOrEqual(3);
    expect(m.notes.length).toBeLessThanOrEqual(7);
    expect(INSTRUMENTS).toContain(m.instrument);
    expect(m.bpm).toBeGreaterThan(40);
    expect(m.bpm).toBeLessThan(160);
    expect(m.caption).toMatch(/^\[.+\]$/);
    for (const n of m.notes) {
      expect(n.len).toBeGreaterThan(0);
      const hz = degreeToHz(n.d, m.octave, n.acc ?? 0);
      expect(hz).toBeGreaterThan(60);
      expect(hz).toBeLessThan(2500);
    }
    expect(motifDuration(m)).toBeGreaterThan(1);
    expect(motifDuration(m)).toBeLessThan(10);
  });

  it('no two phrases are the same tune', () => {
    const seen = new Map<string, string>();
    for (const id of MOTIF_IDS) {
      const key = motifMidi(MOTIFS[id]).join(',');
      expect(seen.get(key), `${id} repeats ${seen.get(key)}`).toBeUndefined();
      seen.set(key, id);
    }
  });

  it('degrees map onto D Dorian', () => {
    expect(degreeToMidi(0)).toBe(62);
    expect(degreeToMidi(7)).toBe(74);
    expect(degreeToMidi(-1)).toBe(60);
    expect(degreeToMidi(5)).toBe(71); // B natural: the raised sixth
    expect(degreeToHz(4)).toBeCloseTo(440, 1);
  });

  it('only Wariso leaves the mode', () => {
    const outside = MOTIF_IDS.filter((id) => MOTIFS[id].notes.some((n) => n.acc));
    expect(outside).toEqual(['wariso']);
  });

  it('captions do not give the story away', () => {
    expect(MOTIFS.girl.caption.toLowerCase()).not.toMatch(/nengi|whistle|girl|child/);
    expect(MOTIFS.preye.caption.toLowerCase()).not.toMatch(/preye|father|captain/);
  });
});

describe('hidden family ties', () => {
  it("the Girl has Nengi's contour, but is not Nengi's tune moved", () => {
    const nengi = MOTIFS.nengi;
    const girl = MOTIFS.girl;
    expect(contour(girl)).toEqual(contour(nengi));
    // Not a transposition: the step sizes differ.
    expect(degreeSteps(girl)).not.toEqual(degreeSteps(nengi));
    const semis = (m: typeof nengi): number[] => motifMidi(m).map((v, _i, a) => v - (a[0] as number));
    expect(semis(girl)).not.toEqual(semis(nengi));
    // Different start, timbre, register and rhythm; much slower.
    expect(girl.notes[0]?.d).not.toBe(nengi.notes[0]?.d);
    expect(girl.instrument).not.toBe(nengi.instrument);
    expect(girl.octave).toBeLessThan(nengi.octave);
    expect(motifDuration(girl)).toBeGreaterThan(motifDuration(nengi) * 3);
    const shape = (m: typeof nengi): number[] => m.notes.map((n) => n.len / (m.notes[0] as { len: number }).len);
    expect(shape(girl)).not.toEqual(shape(nengi));
  });

  it("Nengi's whistle is a tin whistle and Preye's tune is a separate, whistled one", () => {
    expect(MOTIFS.nengi.instrument).toBe('whistle');
    expect(MOTIFS.preye.instrument).toBe('humanWhistle');
    expect(motifMidi(MOTIFS.preye)).not.toEqual(motifMidi(MOTIFS.nengi));
    expect(MOTIFS.preye.notes).toHaveLength(7);
  });

  it("Tari's phrase is the start of Preye's turned upside down, in the same rhythm", () => {
    const tari = MOTIFS.tari;
    const preye = MOTIFS.preye;
    const n = tari.notes.length;
    expect(degreeSteps(tari)).toEqual(degreeSteps(preye).slice(0, n - 1).map((s) => -s));
    expect(tari.notes.slice(0, n - 1).map((x) => x.len)).toEqual(preye.notes.slice(0, n - 1).map((x) => x.len));
  });

  it('Kunle and Ifeoma can answer each other', () => {
    expect(MOTIFS.kunle.bpm).toBe(MOTIFS.ifeoma.bpm);
    expect(contour(MOTIFS.kunle).every((c) => c > 0)).toBe(true);
    expect(contour(MOTIFS.ifeoma).every((c) => c < 0)).toBe(true);
  });
});

describe('phrases for minor characters', () => {
  it('are made from the name, always the same, and valid', () => {
    const a = motifFor('zainab');
    expect(a).not.toBeNull();
    expect(motifFor('zainab')).toEqual(a);
    expect(motifMidi(motifFor('ebi')!)).not.toEqual(motifMidi(a!));
    expect(a!.notes.length).toBeGreaterThanOrEqual(3);
    expect(a!.notes.length).toBeLessThanOrEqual(5);
    expect(motifFor('risi')?.id).toBe('mama-risi');
    expect(motifFor('halima2')?.id).toBe('halima');
    expect(motifFor('stranger')).toBeNull();
    expect(motifFor('announcer')).toBeNull();
    expect(motifFor('none')).toBeNull();
  });
});
