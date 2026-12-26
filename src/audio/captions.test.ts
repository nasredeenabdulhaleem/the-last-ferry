import { describe, expect, it } from 'vitest';
import { CAPTIONS, CUE_NAMES, CaptionGate, captionFor, isCueName, type CaptionEntry } from './captions';
import { FOLEY_SOUNDS } from './foley';
import { CUE_SOUNDS } from './oneshots';

/** Cues that are a caption only: the ambience, the weather or the radio is already making the sound. */
const CAPTION_ONLY = [
  'engine-muffle',
  'fog-enter',
  'fog-leave',
  'radio-breakup',
  'radio-dies',
  'radio-jingle',
  'radio-off',
  'radio-on',
  'radio-returns',
  'radio-stranger',
  'radio-voice',
  'rain-start',
  'rain-stop',
  'storm',
  'wind-gust',
];

describe('captions', () => {
  it('every cue has a caption in square brackets', () => {
    expect(CUE_NAMES.length).toBeGreaterThan(80);
    for (const name of CUE_NAMES) {
      const entry: CaptionEntry = captionFor(name);
      expect(entry.caption, name).toMatch(/^\[[^\[\]]+\]$/);
      expect(entry.caption.length, name).toBeLessThanOrEqual(48);
      if (entry.minGap !== undefined) expect(entry.minGap).toBeGreaterThan(0);
      expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it('has the captions the brief names', () => {
    expect(CAPTIONS.bell.caption).toBe('[bell]');
    expect(CAPTIONS['radio-dies'].caption).toBe('[radio dies]');
    expect(CAPTIONS['whistle-far'].caption).toBe('[a tin whistle, far off]');
    expect(CAPTIONS.thunder.caption).toBe('[thunder, distant]');
  });

  it('every cue has a sound, except the ones that are captions for sound made elsewhere', () => {
    const silent = CUE_NAMES.filter((n) => !CUE_SOUNDS[n] && !FOLEY_SOUNDS[n]).sort();
    expect(silent).toEqual(CAPTION_ONLY);
  });

  it('every sound belongs to a cue, and no cue has two', () => {
    for (const name of [...Object.keys(CUE_SOUNDS), ...Object.keys(FOLEY_SOUNDS)]) expect(isCueName(name), name).toBe(true);
    for (const name of Object.keys(FOLEY_SOUNDS)) expect(name in CUE_SOUNDS, name).toBe(false);
  });

  it('background details are marked quiet; story beats are not', () => {
    const quiet = (n: keyof typeof CAPTIONS): boolean => (CAPTIONS[n] as CaptionEntry).quiet === true;
    expect(quiet('creak')).toBe(true);
    expect(quiet('hull-slap')).toBe(true);
    expect(quiet('bell')).toBe(false);
    expect(quiet('radio-dies')).toBe(false);
    expect(quiet('whistle-far')).toBe(false);
  });

  it('the gate stops a caption repeating too soon', () => {
    const gate = new CaptionGate();
    expect(gate.allow('thunder', 0, 6)).toBe(true);
    expect(gate.allow('thunder', 3, 6)).toBe(false);
    expect(gate.allow('bell', 3, 0)).toBe(true);
    expect(gate.allow('thunder', 6.1, 6)).toBe(true);
    gate.reset();
    expect(gate.allow('thunder', 6.2, 6)).toBe(true);
  });
});
