/**
 * The mixing desk. Every sound goes into one of a few buses, and the buses
 * are what the player's volume settings and the fog act on.
 *
 *   music ----> [music volume] -> [duck under voices] --+
 *   far   ----> [ambience volume] ----------------------+-> far tone -> far level --+
 *   near  ----> [ambience volume] -> near tone -> near level ----------------------+
 *   fx / fxFar  [effects volume] -> (join near / far) ..............................|
 *   radio ----> [radio volume] -> [duck a little] -> (joins near)                  |
 *   reverb send -> one convolver -> reverb level ----------------------------------+
 *                                                                                  v
 *   voice ----> [voice volume] ---------------> width -> limiter -> soft ceiling -> master volume -> out
 *
 * "far" is what is at a distance (frogs, generators, thunder, wind) and the
 * score; "near" is the boat itself. In the fog the far side drops and dulls,
 * the reverb shrinks and the picture narrows (see fogMix in state.ts).
 *
 * `near` and `far` carry the continuous world (ambience volume). One-off
 * sounds go to `fx` (on the boat) or `fxFar` (out on the water), which sit in
 * the same two places but follow the effects volume. `nearWet`, `farWet`,
 * `fxWet` and `fxFarWet` are the same buses with some echo of the lagoon added.
 * There is exactly one reverb and one limiter in the whole game.
 */
import { aim, type Kit } from './kit';
import { volumeToGain, type BusName, type Mix, type Volumes } from './state';

/** Straight up to 0.7, then bending over so that nothing comes out above 0.92. */
function softCeiling(): Float32Array<ArrayBuffer> {
  const n = 2049;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    curve[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
  }
  return curve;
}

export class Mixer {
  /** Play into these. */
  readonly near: GainNode;
  readonly nearWet: GainNode;
  readonly far: GainNode;
  readonly farWet: GainNode;
  readonly fx: GainNode;
  readonly fxWet: GainNode;
  readonly fxFar: GainNode;
  readonly fxFarWet: GainNode;
  readonly music: GainNode;
  readonly voice: GainNode;
  readonly radio: GainNode;
  readonly reverb: GainNode;

  private readonly musicDuck: GainNode;
  private readonly radioDuck: GainNode;
  private readonly ambNear: GainNode;
  private readonly ambFar: GainNode;
  private readonly fxNearVol: GainNode;
  private readonly fxFarVol: GainNode;
  private readonly farTone: BiquadFilterNode;
  private readonly farLevel: GainNode;
  private readonly nearTone: BiquadFilterNode;
  private readonly nearLevel: GainNode;
  private readonly reverbLevel: GainNode;
  private readonly voiceEcho: GainNode;
  private readonly straight: [GainNode, GainNode];
  private readonly crossed: [GainNode, GainNode];
  private readonly master: GainNode;
  private ambienceVolume: number;
  private worldScale = 1;

  constructor(
    private readonly kit: Kit,
    destination: AudioNode,
    volumes: Volumes,
  ) {
    const ctx = kit.ctx;
    this.master = kit.gain(volumeToGain(volumes.master));

    // One gentle limiter so a busy moment cannot clip.
    const limiter = kit.own(ctx.createDynamicsCompressor());
    limiter.threshold.value = -9;
    limiter.knee.value = 9;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.25;
    // And a soft ceiling after it: whatever happens, the output stays under full scale.
    const ceiling = kit.own(ctx.createWaveShaper());
    ceiling.curve = softCeiling();
    limiter.connect(ceiling).connect(this.master).connect(destination);

    // Stereo width: mix a little of each side into the other.
    const widthIn = kit.gain(1);
    widthIn.channelCount = 2;
    widthIn.channelCountMode = 'explicit';
    widthIn.channelInterpretation = 'speakers';
    const split = kit.own(ctx.createChannelSplitter(2));
    const merge = kit.own(ctx.createChannelMerger(2));
    this.straight = [kit.gain(1), kit.gain(1)];
    this.crossed = [kit.gain(0), kit.gain(0)];
    widthIn.connect(split);
    split.connect(this.straight[0], 0).connect(merge, 0, 0);
    split.connect(this.straight[1], 1).connect(merge, 0, 1);
    split.connect(this.crossed[0], 0).connect(merge, 0, 1);
    split.connect(this.crossed[1], 1).connect(merge, 0, 0);
    merge.connect(limiter);

    // Near and far.
    this.nearTone = kit.filter('lowpass', 18000, 0.5);
    this.nearLevel = kit.gain(1);
    this.farTone = kit.filter('lowpass', 18000, 0.5);
    this.farLevel = kit.gain(1);
    this.nearTone.connect(this.nearLevel).connect(widthIn);
    this.farTone.connect(this.farLevel).connect(widthIn);

    const ambience = volumeToGain(volumes.ambience);
    this.ambienceVolume = ambience;
    this.ambNear = kit.gain(ambience);
    this.ambFar = kit.gain(ambience);
    this.ambNear.connect(this.nearTone);
    this.ambFar.connect(this.farTone);
    this.near = kit.gain(1);
    this.far = kit.gain(1);
    this.near.connect(this.ambNear);
    this.far.connect(this.ambFar);

    // The one reverb.
    this.reverb = kit.gain(1);
    const convolver = kit.own(ctx.createConvolver());
    convolver.buffer = kit.buffer('reverb');
    this.reverbLevel = kit.gain(0.5);
    this.reverb.connect(convolver).connect(this.reverbLevel).connect(widthIn);

    this.nearWet = kit.gain(1);
    this.nearWet.connect(this.near);
    const nearSend = kit.gain(0.3);
    this.nearWet.connect(nearSend).connect(this.reverb);
    this.farWet = kit.gain(1);
    this.farWet.connect(this.far);
    const farSend = kit.gain(0.55);
    this.farWet.connect(farSend).connect(this.reverb);

    // One-off sounds: the same two places, their own volume.
    const effects = volumeToGain(volumes.effects);
    this.fxNearVol = kit.gain(effects);
    this.fxFarVol = kit.gain(effects);
    this.fxNearVol.connect(this.nearTone);
    this.fxFarVol.connect(this.farTone);
    this.fx = kit.gain(1);
    this.fxFar = kit.gain(1);
    this.fx.connect(this.fxNearVol);
    this.fxFar.connect(this.fxFarVol);
    this.fxWet = kit.gain(1);
    this.fxWet.connect(this.fx);
    const fxSend = kit.gain(0.3);
    this.fxWet.connect(fxSend).connect(this.reverb);
    this.fxFarWet = kit.gain(1);
    this.fxFarWet.connect(this.fxFar);
    const fxFarSend = kit.gain(0.55);
    this.fxFarWet.connect(fxFarSend).connect(this.reverb);

    // Music.
    this.music = kit.gain(volumeToGain(volumes.music));
    this.musicDuck = kit.gain(1);
    this.music.connect(this.musicDuck).connect(this.farTone);
    const musicSend = kit.gain(0.4);
    this.musicDuck.connect(musicSend).connect(this.reverb);

    // Radio: it sits on the boat.
    this.radio = kit.gain(volumeToGain(volumes.radio));
    this.radioDuck = kit.gain(1);
    this.radio.connect(this.radioDuck).connect(this.nearTone);

    // Voices: close and dry, with a trace of the place around them.
    this.voice = kit.gain(volumeToGain(volumes.voice));
    this.voice.connect(limiter);
    this.voiceEcho = kit.gain(0.1);
    this.voice.connect(this.voiceEcho).connect(this.reverb);
  }

  setVolume(bus: BusName, value: number, now = this.kit.now): void {
    const g = volumeToGain(value);
    const set = (node: GainNode): void => aim(node.gain, g, now, 0.05);
    switch (bus) {
      case 'master':
        set(this.master);
        break;
      case 'music':
        set(this.music);
        break;
      case 'ambience':
        this.ambienceVolume = g;
        aim(this.ambNear.gain, g * this.worldScale, now, 0.05);
        aim(this.ambFar.gain, g * this.worldScale, now, 0.05);
        break;
      case 'effects':
        set(this.fxNearVol);
        set(this.fxFarVol);
        break;
      case 'voice':
        set(this.voice);
        break;
      case 'radio':
        set(this.radio);
        break;
    }
  }

  /** The fog: far things fade and dull, the echo shrinks, the picture narrows. */
  applyFog(mix: Pick<Mix, 'far' | 'near' | 'reverb' | 'width'>, now: number, seconds = 0.3): void {
    aim(this.farTone.frequency, mix.far.cutoff, now, seconds);
    aim(this.farLevel.gain, mix.far.gain, now, seconds);
    aim(this.nearTone.frequency, mix.near.cutoff, now, seconds);
    aim(this.nearLevel.gain, mix.near.gain, now, seconds);
    aim(this.reverbLevel.gain, 0.5 * mix.reverb, now, seconds);
    aim(this.voiceEcho.gain, 0.1 * mix.reverb, now, seconds);
    const a = (1 + mix.width) / 2;
    const b = (1 - mix.width) / 2;
    for (const g of this.straight) aim(g.gain, a, now, seconds);
    for (const g of this.crossed) aim(g.gain, b, now, seconds);
  }

  /** Hold the continuous world back (1 = normal). Used when the radio is all there is to attend to. */
  setWorldScale(scale: number, now = this.kit.now): void {
    this.worldScale = scale;
    aim(this.ambNear.gain, this.ambienceVolume * scale, now, 0.6);
    aim(this.ambFar.gain, this.ambienceVolume * scale, now, 0.6);
  }

  /** Music steps back under voices; the radio steps back a little. */
  duck(musicGain: number, now: number): void {
    const down = musicGain < 1;
    aim(this.musicDuck.gain, musicGain, now, down ? 0.08 : 0.5);
    aim(this.radioDuck.gain, down ? 0.6 : 1, now, down ? 0.08 : 0.5);
  }

  /** Fade everything out or back in (pause, tab hidden) without a click. */
  fade(to: number, now: number, seconds: number, volumes: Volumes): void {
    const target = volumeToGain(volumes.master) * to;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(target, now, seconds / 3);
  }
}
