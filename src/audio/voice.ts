/**
 * Turns a murmur plan (murmur.ts) into sound.
 *
 * One line is one small voice: a soft buzz (the throat) and a little noise
 * (the breath) going through two resonant filters (the mouth). The filters
 * move from vowel to vowel and the buzz rises and falls with the plan. The
 * whole line costs one oscillator, one noise player and a handful of filters,
 * however long it is.
 */
import type { Kit } from './kit';
import type { MurmurPlan } from './murmur';

/** Overtones of the throat buzz: each one weaker than the last, so it hums and does not rasp. */
const GLOTTAL = Array.from({ length: 20 }, (_, i) => 1 / Math.pow(i + 1, 1.35));

export interface PlayingVoice {
  /** Audio-clock time the line ends. */
  readonly end: number;
  /** Cut the line short with a quick fade. */
  stop(): void;
}

export function playMurmur(kit: Kit, plan: MurmurPlan, out: AudioNode, t0: number, gain = 1): PlayingVoice {
  const first = plan.syllables[0];
  if (!first || plan.duration <= 0) return { end: t0, stop: () => undefined };
  const end = t0 + plan.duration + 0.15;

  const buzz = kit.osc(kit.wave('glottal', GLOTTAL), first.pitch);
  const voiced = kit.gain(0);
  const noise = kit.source('noise', true, 1);
  const airBand = kit.filter('bandpass', 2200, 0.5);
  const air = kit.gain(0);
  const mouth = kit.gain(1);
  const f1 = kit.filter('bandpass', first.f1, 2.5);
  const f1Gain = kit.gain(2.2);
  const f2 = kit.filter('bandpass', first.f2, 4);
  const f2Gain = kit.gain(2.6);
  const chest = kit.filter('lowpass', 380, 0.7);
  const chestGain = kit.gain(0.12);
  const soften = kit.filter('lowpass', 3200, 0.7);
  const master = kit.gain(0.32 * gain);

  buzz.connect(voiced).connect(mouth);
  noise.connect(airBand).connect(air).connect(mouth);
  mouth.connect(f1).connect(f1Gain).connect(soften);
  mouth.connect(f2).connect(f2Gain).connect(soften);
  voiced.connect(chest).connect(chestGain).connect(soften);
  soften.connect(master).connect(out);

  const chain: AudioNode[] = [voiced, airBand, air, mouth, f1, f1Gain, f2, f2Gain, chest, chestGain, soften, master];

  // Drowned by spray: only a dull trace of the voice is left.
  if (plan.lost) {
    soften.frequency.value = 700;
    master.gain.value = 0.32 * gain * 0.3;
  }

  // A little further away: one faint, dull echo.
  if (plan.faint) {
    const delay = kit.own(kit.ctx.createDelay(0.5));
    delay.delayTime.value = 0.19;
    const echoTone = kit.filter('lowpass', 1100, 0.7);
    const echo = kit.gain(0.24);
    soften.connect(delay).connect(echoTone).connect(echo).connect(master);
    chain.push(delay, echoTone, echo);
  }

  voiced.gain.setValueAtTime(0, t0);
  air.gain.setValueAtTime(0, t0);
  buzz.frequency.setValueAtTime(first.pitch, t0);
  for (const s of plan.syllables) {
    const at = t0 + s.t;
    const attack = Math.min(0.03, s.dur * 0.3);
    const releaseAt = at + s.dur * 0.72;
    // Pitch slides to this syllable, then moves through it.
    buzz.frequency.setTargetAtTime(s.pitch, at, 0.012);
    if (s.pitchEnd !== s.pitch) buzz.frequency.setTargetAtTime(s.pitchEnd, at + s.dur * 0.35, s.dur * 0.3);
    // Mouth shape.
    f1.frequency.setTargetAtTime(s.f1, at, 0.018);
    f2.frequency.setTargetAtTime(s.f2, at, 0.018);
    // Loudness: up, hold, most of the way down (a murmur never fully closes between syllables).
    voiced.gain.setTargetAtTime(s.gain, at, attack / 2);
    voiced.gain.setTargetAtTime(s.gain * 0.12, releaseAt, s.dur * 0.12);
    // Breath leads each syllable slightly, like a soft consonant.
    air.gain.setTargetAtTime(s.gain * (0.25 + plan.breath * 1.6), Math.max(t0, at - 0.012), 0.01);
    air.gain.setTargetAtTime(s.gain * plan.breath * 0.9, at + attack, 0.03);
    air.gain.setTargetAtTime(s.gain * plan.breath * 0.15, releaseAt, s.dur * 0.12);
  }
  const lineEnd = t0 + plan.duration - 0.1;
  voiced.gain.setTargetAtTime(0, lineEnd, 0.03);
  air.gain.setTargetAtTime(0, lineEnd, 0.04);

  kit.run(noise, t0, end);
  kit.run(buzz, t0, end, ...chain);

  let stopped = false;
  return {
    end,
    stop(): void {
      if (stopped) return;
      stopped = true;
      const now = kit.now;
      try {
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(0, now, 0.02);
        buzz.stop(now + 0.15);
        noise.stop(now + 0.15);
      } catch {
        // already finished
      }
    },
  };
}
