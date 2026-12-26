import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS } from './characters';
import { MAX_LINE_SECONDS, MAX_PITCH_HZ, VOICES, countSyllables, generatedVoice, planMurmur, voiceFor, wordSyllables } from './murmur';

const LINE = 'Three seats, three people. God is organised tonight.';

describe('text to murmur', () => {
  it('is deterministic', () => {
    expect(planMurmur('dauda', LINE)).toEqual(planMurmur('dauda', LINE));
    expect(planMurmur('dauda', LINE, { faint: true })).toEqual(planMurmur('dauda', LINE, { faint: true }));
  });

  it('differs by character and by text', () => {
    expect(planMurmur('dauda', LINE)).not.toEqual(planMurmur('mama-risi', LINE));
    expect(planMurmur('dauda', LINE).syllables).not.toEqual(planMurmur('dauda', 'Three seats, three people. God is organised today.').syllables);
  });

  it('short lines are short, long lines are longer, nothing drags', () => {
    const no = planMurmur('girl', 'No.');
    expect(no.syllables).toHaveLength(1);
    expect(no.duration).toBeLessThan(0.6);
    expect(planMurmur('girl', "You said you'd wait for me.").duration).toBeGreaterThan(no.duration * 2);
    const long = planMurmur('blessing', 'word '.repeat(80) + 'and then, slowly... the end of it all, at last.');
    expect(long.duration).toBeLessThanOrEqual(MAX_LINE_SECONDS);
    expect(long.syllables.length).toBeLessThanOrEqual(22);
  });

  it('an empty line or a stage direction is silence', () => {
    expect(planMurmur('tari', '').duration).toBe(0);
    expect(planMurmur('tari', '   ').syllables).toHaveLength(0);
    expect(planMurmur('tari', '(looking at her boots)').duration).toBe(0);
    expect(planMurmur('dauda', '(looking at her boots) ...Nobody’s. Leave her.').syllables.length).toBe(5);
  });

  it('questions rise and statements fall', () => {
    for (const who of CHARACTER_IDS) {
      const q = planMurmur(who, 'You are travelling alone?').syllables;
      const s = planMurmur(who, 'You are travelling alone.').syllables;
      const lastQ = q[q.length - 1]!;
      const lastS = s[s.length - 1]!;
      expect(lastQ.pitchEnd, who).toBeGreaterThan(lastQ.pitch);
      expect(lastS.pitchEnd, who).toBeLessThan(lastS.pitch);
      expect(lastQ.pitchEnd, who).toBeGreaterThan(lastS.pitchEnd);
    }
  });

  it('punctuation makes pauses; an ellipsis trails off', () => {
    const plain = planMurmur('ese', 'Mind the step it is slippery');
    const comma = planMurmur('ese', 'Mind the step, it is slippery');
    const dots = planMurmur('ese', 'Mind the step... it is slippery');
    expect(comma.duration).toBeGreaterThan(plain.duration);
    expect(dots.duration).toBeGreaterThan(comma.duration);
  });

  it('exclamations and capitals are louder', () => {
    const loud = planMurmur('kunle', 'NO fish for you!').syllables[0]!;
    const soft = planMurmur('kunle', 'no fish for you.').syllables[0]!;
    expect(loud.gain).toBeGreaterThan(soft.gain);
  });

  it('syllables follow one another and stay in a human range', () => {
    for (const who of [...CHARACTER_IDS, 'papa-ebi', 'zainab']) {
      const plan = planMurmur(who, 'When I am bigger I will pay you with new money? Yes! I will...');
      let t = -1;
      for (const s of plan.syllables) {
        expect(s.t).toBeGreaterThan(t);
        t = s.t;
        expect(s.dur).toBeGreaterThan(0.05);
        for (const hz of [s.pitch, s.pitchEnd]) {
          expect(hz).toBeLessThanOrEqual(MAX_PITCH_HZ);
          expect(hz).toBeGreaterThan(60);
        }
        expect(s.f1).toBeGreaterThan(200);
        expect(s.f2).toBeLessThan(3000);
        expect(s.gain).toBeLessThanOrEqual(1);
      }
      expect(plan.duration).toBeGreaterThan(t);
    }
  });

  it('lost keeps the timing; faint is slower and lower', () => {
    const normal = planMurmur('wariso', LINE);
    const lost = planMurmur('wariso', LINE, { lost: true });
    expect(lost.lost).toBe(true);
    expect(lost.duration).toBe(normal.duration);
    expect(lost.syllables).toEqual(normal.syllables);
    const faint = planMurmur('wariso', LINE, { faint: true });
    expect(faint.duration).toBeGreaterThan(normal.duration);
    expect(faint.breath).toBeGreaterThan(normal.breath);
  });
});

describe('voices', () => {
  it('nobody is a chipmunk', () => {
    for (const id of CHARACTER_IDS) {
      expect(VOICES[id].pitch, id).toBeLessThanOrEqual(300);
      expect(VOICES[id].pitch, id).toBeGreaterThanOrEqual(90);
      expect(VOICES[id].rate, id).toBeLessThanOrEqual(6.5);
    }
  });

  it('every character sounds different', () => {
    const keys = CHARACTER_IDS.map((id) => `${VOICES[id].pitch}/${VOICES[id].rate}/${VOICES[id].breath}`);
    expect(new Set(keys).size).toBe(CHARACTER_IDS.length);
  });

  it('minor characters get a steady voice from their name', () => {
    expect(generatedVoice('zainab')).toEqual(generatedVoice('zainab'));
    expect(generatedVoice('zainab')).not.toEqual(generatedVoice('felix'));
    expect(voiceFor('dauda')).toBe(VOICES.dauda);
    for (const name of ['ebi', 'zainab', 'felix', 'tonye', 'caller']) {
      const v = generatedVoice(name);
      expect(v.pitch).toBeGreaterThanOrEqual(100);
      expect(v.pitch).toBeLessThanOrEqual(230);
    }
  });

  it('counts syllables by vowel groups', () => {
    expect(wordSyllables('No.')).toHaveLength(1);
    expect(wordSyllables('organised')).toHaveLength(4);
    expect(wordSyllables('smoke')).toHaveLength(1);
    expect(wordSyllables('people')).toHaveLength(2);
    expect(wordSyllables('—')).toHaveLength(0);
    expect(countSyllables('Three seats, three people.')).toBe(5);
  });
});
