/**
 * The sound engine the game talks to. One object, plain values in.
 *
 *  - Starts lazily. Browsers do not allow sound before the player has touched
 *    the page, so nothing is created until the first tap, click or key press
 *    (or an explicit `unlock()` from a button handler). Until then every call
 *    is accepted and remembered: captions still arrive, `speak()` still
 *    returns the right duration, and the world is correct the moment sound
 *    begins.
 *  - Never throws. With no Web Audio at all (an old browser, a test runner)
 *    it is the same object doing everything except making sound.
 *  - Suspends when the tab is hidden or the game is paused, and resumes
 *    cleanly, with a short fade so nothing clicks.
 *  - Everything is scheduled on the audio clock, a little ahead of time.
 */
import { CAPTIONS, CaptionGate, isCueName, type CaptionEvent, type CueName } from './captions';
import { speakerKey } from './characters';
import { BUFFER_NAMES } from './kit';
import { lineIdFromTags, slugifyId, voiceLineId } from './lineId';
import { MOTIFS, motifDuration, motifFor } from './motifs';
import type { Motif } from './motifs';
import type { RadioMode } from './radio';
import { planMurmur } from './murmur';
import type { CuePlayOptions } from './oneshots';
import { CORE_CUES, SampleIndex } from './samples';
import { Sound, type MotifOptions } from './sound';
import {
  BUS_NAMES,
  CreakTrigger,
  DEFAULT_PARAMS,
  DEFAULT_VOLUMES,
  RadioFog,
  ThunderClock,
  WorldWatcher,
  mergeParams,
  thunderMode,
  type BusName,
  type RadioSignal,
  type UpdateParams,
  type Volumes,
} from './state';
import { clamp, clamp01, num, rng } from './util';
import type { PlayingVoice } from './voice';
import { VoiceLibrary, expectedVoicePath, type NightKey } from './voiceFiles';

export type EngineState =
  /** Waiting for the player's first touch. */
  | 'locked'
  | 'running'
  /** Paused, or the tab is hidden. */
  | 'suspended'
  /** This browser has no Web Audio. Captions and timings still work. */
  | 'unavailable'
  | 'disposed';

export interface AudioEngineOptions {
  /**
   * The recordings found under assets/audio/voices/ (path -> URL). The game
   * passes the real list (voiceGlob.ts); leave it out for none.
   */
  voiceFiles?: Readonly<Record<string, string>>;
  /**
   * The sound files found under assets/audio/sfx/ (path -> URL): one-shots by
   * cue id and looping layers (samples.ts has the naming rule). The game
   * passes the real list (sampleGlob.ts); leave it out for none, and every
   * sound is synthesized.
   */
  sfxFiles?: Readonly<Record<string, string>>;
  /** Starting volumes, 0..1 each. */
  volumes?: Partial<Volumes>;
  /** Listen for the first tap/click/key and start then. Default true. */
  autoUnlock?: boolean;
  /** Changes the random details (which creak, when the next lap). Default 1. */
  seed?: number;
}

export interface CueOptions extends CuePlayOptions {
  /** Seconds to wait before the sound (and its caption). */
  delay?: number;
  /** false = play the sound without a caption. */
  caption?: boolean;
}

export interface MotifCueOptions extends MotifOptions {
  delay?: number;
  /** true = also send the phrase's caption. Default false: music mostly needs none. */
  caption?: boolean;
}

export interface SpeakOptions {
  /**
   * The line is lost to a rough ride: spray drowns it. Only a dull trace of
   * the voice is heard under a burst of water; the timing stays the same.
   */
  lost?: boolean;
  /** Heard from a little further off: slower, lower, more air, one faint echo. */
  faint?: boolean;
  /** The line's ink tags, as inkjs gives them (for example ["id:n01-girl-wait"]). */
  tags?: readonly string[];
  /** The line id directly, if the caller already has it. Wins over `tags`. */
  id?: string;
  /** Which night's folder to look in for a recording. Default: the current night. */
  night?: NightKey;
  /** Loudness multiplier, default 1. */
  gain?: number;
}

export interface SpeechHandle {
  /**
   * Seconds the line lasts, for timing the text reveal. Known at once for a
   * murmur. For a recording it starts as the murmur's length and is corrected
   * when the file has loaded (await `ready` if exactness matters).
   */
  duration: number;
  /** The id used to look for a recording. */
  readonly lineId: string;
  /** Where a recording for this line would go. */
  readonly expectedFile: string;
  /** What is playing: a recording, the synthesized murmur, or nothing (no sound yet, or radio off). */
  source: 'recording' | 'murmur' | 'silent';
  /** Resolves with the final duration once the sound has started (immediately for a murmur). */
  readonly ready: Promise<number>;
  /** Cut the line short. */
  stop(): void;
}

export interface RadioApi {
  /** Switch the radio on. `bed: false` for talk with no music underneath. */
  on(opts?: { bed?: boolean; caption?: boolean }): void;
  off(opts?: { caption?: boolean }): void;
  /**
   * What the set is doing: 'on' (the programme), 'static' (hiss, no
   * programme), 'cut' (sudden complete silence, set still on: the 11:58
   * silence) or 'off'. The same words as the story's `# radio:` tag.
   */
  set(mode: RadioMode | 'off', opts?: { caption?: boolean }): void;
  /** Somebody speaks on air. `host` is 'sunny' (default), 'stranger' (the stiff replacement) or anybody else. */
  say(text: string, opts?: SpeakOptions & { host?: string }): SpeechHandle;
  /** The show's jingle. Returns its length in seconds. */
  jingle(): number;
  /** The dial turns. Returns the length in seconds. */
  tune(): number;
  readonly isOn: boolean;
  readonly mode: RadioMode | 'off';
  /** 'clear', 'breaking' or 'dead', following the fog. */
  readonly signal: RadioSignal;
}

export interface EngineEvents {
  caption: CaptionEvent;
  state: EngineState;
}

export interface EngineStats {
  state: EngineState;
  /** One-shot sounds ringing now. */
  voices: number;
  /** Audio nodes alive now. */
  nodes: number;
  /** Continuous layers running now. */
  layers: string[];
  /** Recordings found in assets/audio/voices/. */
  recordings: number;
  /** Files in that folder that break the naming rule. */
  recordingProblems: string[];
  /** Sound files under assets/audio/sfx/: how many there are, how many are decoded now, which loops are in use, bytes fetched. */
  samples: { files: number; decoded: number; loops: string[]; waiting: number; bytes: number; failed: number; problems: string[] };
  /** The radio as the engine has it: switched on, the story's mode, and the signal (the fog kills it). */
  radio: { on: boolean; mode: RadioMode; signal: string };
  /** Lines spoken so far, by what was heard: a recording, the murmur, nothing; how many were on the radio; how many were lost to spray. */
  spoken: { recording: number; murmur: number; silent: number; radio: number; lost: number };
  /** Recordings fetched ahead of their line, fetched only once the line had begun, the bytes of both, and how many recordings were really started (a line skipped before its file arrived is not). */
  voiceFetch: { ahead: number; late: number; bytes: number; played: number };
}

type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;

function findContextCtor(): AudioContextCtor | null {
  const g = globalThis as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

const GESTURES = ['pointerdown', 'touchend', 'mousedown', 'keydown', 'click'] as const;
/** How far ahead of the audio clock things are scheduled, and how often. */
const LOOKAHEAD = 0.3;
const TICK_MS = 50;
const APPLY_EVERY = 0.04;
/** Recordings fetched ahead of the line being spoken, and how far down the story file to look for them. */
const VOICE_PREFETCH = 5;
const VOICE_LOOKAHEAD = 14;

export class AudioEngine {
  readonly radio: RadioApi;

  private ctx: AudioContext | null = null;
  private sound: Sound | null = null;
  private current: EngineState;
  private params: UpdateParams = { ...DEFAULT_PARAMS };
  private override: Partial<UpdateParams> | null = null;
  private volumes: Volumes;
  private muted = false;
  private musicActive = true;
  private focus: 'world' | 'radio' = 'world';
  private theme: Motif | null = null;
  private readonly library: VoiceLibrary;
  private readonly sampleIndex: SampleIndex;
  private readonly decoded = new Map<string, AudioBuffer>();
  private readonly radioFog = new RadioFog();
  private readonly watcher = new WorldWatcher();
  private readonly creaks: CreakTrigger;
  private readonly thunderClock: ThunderClock;
  private readonly gate = new CaptionGate();
  private readonly listeners: { [K in keyof EngineEvents]: Set<{ fn: (e: EngineEvents[K]) => void; all: boolean }> } = {
    caption: new Set(),
    state: new Set(),
  };
  private readonly seed: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly timeouts = new Set<ReturnType<typeof setTimeout>>();
  private scheduledUntil = 0;
  private lastUpdate = -1;
  private lastApply = -1;
  private engineOn = true;
  private radioOn = false;
  private wanted: CueName[] = [];
  private readonly spoken = { recording: 0, murmur: 0, silent: 0, radio: 0, lost: 0 };
  private radioBed = true;
  private radioMode: RadioMode = 'on';
  private lastIntegrityFog = -1;
  private passengerVoice: PlayingVoice | null = null;
  /** Recordings being fetched now (url -> the fetch), so a line never downloads twice. */
  private readonly loading = new Map<string, Promise<AudioBuffer | null>>();
  /** Recordings fetched: ahead of their line, or only when the line was already being spoken; their bytes; and how many were really started. */
  private readonly voiceFetch = { ahead: 0, late: 0, bytes: 0, played: 0 };
  /** The night's spoken lines in story order (`character/lineId`), and where each one is in it. */
  private voiceOrder: { character: string; lineId: string }[] = [];
  private voiceAt = new Map<string, number[]>();
  private voiceNight: NightKey | null = null;
  private radioVoice: PlayingVoice | null = null;
  private gesturesBound = false;
  private warned = new Set<string>();
  private readonly onGesture = (): void => void this.unlock();
  private readonly onVisibility = (): void => this.applyRunState();

  constructor(opts: AudioEngineOptions = {}) {
    this.seed = opts.seed ?? 1;
    this.volumes = { ...DEFAULT_VOLUMES };
    this.setVolumes(opts.volumes ?? {});
    this.library = new VoiceLibrary(opts.voiceFiles ?? {});
    this.sampleIndex = new SampleIndex(opts.sfxFiles ?? {});
    this.creaks = new CreakTrigger(rng(this.seed + 11));
    this.thunderClock = new ThunderClock(rng(this.seed + 12));
    this.current = findContextCtor() ? 'locked' : 'unavailable';

    this.radio = this.makeRadioApi();

    if (this.current === 'locked' && opts.autoUnlock !== false) this.bindGestures();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
    if (this.library.problems.length > 0) {
      this.warn(`voice files that break the naming rule were ignored:\n  ${this.library.problems.join('\n  ')}`);
    }
    if (this.sampleIndex.problems.length > 0) {
      this.warn(`sound files that break the naming rule were ignored:\n  ${this.sampleIndex.problems.join('\n  ')}`);
    }
  }

  // ---------------------------------------------------------------- state

  get state(): EngineState {
    return this.current;
  }

  /** Subscribe. Captions marked quiet (a creak, a ripple) are only sent if `all` is true. Returns an unsubscribe function. */
  on<K extends keyof EngineEvents>(type: K, fn: (event: EngineEvents[K]) => void, opts: { all?: boolean } = {}): () => void {
    const entry = { fn, all: opts.all === true };
    const set = this.listeners[type] as Set<typeof entry>;
    set.add(entry);
    return () => void set.delete(entry);
  }

  /**
   * Start sound. Call from a click or key handler if you do not want to rely
   * on the automatic first-touch start. Resolves true once sound is running.
   */
  async unlock(): Promise<boolean> {
    if (this.current === 'disposed' || this.current === 'unavailable') return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      // iOS Safari only wakes up if a sound is started inside the touch handler itself.
      const blip = ctx.createBufferSource();
      blip.buffer = ctx.createBuffer(1, 1, 22050);
      blip.connect(ctx.destination);
      blip.start(0);
    } catch {
      // not fatal
    }
    try {
      if (ctx.state !== 'running') await ctx.resume();
    } catch {
      // stays locked; the next gesture tries again
    }
    if (this.isDisposed() || ctx.state !== 'running') return false;
    this.unbindGestures();
    this.ensureSound();
    this.applyRunState();
    return this.sound !== null;
  }

  /** The game is paused or running again. The same as `update({ paused })`. */
  setPaused(paused: boolean): void {
    this.update({ paused });
  }

  // --------------------------------------------------------------- inputs

  /**
   * Tell the engine what the world is doing. Call it every frame (or less
   * often); pass whatever you have, missing fields keep their last value.
   */
  update(patch: Partial<UpdateParams>): void {
    if (this.current === 'disposed') return;
    this.guard(() => {
      const wasPaused = this.effective().paused;
      this.params = mergeParams(this.params, patch);
      const p = this.effective();
      const clock = this.clock();
      const dt = this.lastUpdate < 0 ? 0 : clock - this.lastUpdate;
      this.lastUpdate = clock;

      if (p.paused !== wasPaused) this.applyRunState();
      if (p.paused) return;

      if (p.engineOn !== this.engineOn) {
        this.engineOn = p.engineOn;
        this.fire(p.engineOn ? 'engine-start' : 'engine-stop');
      }

      const creak = this.creaks.step(p.lean, p.waveScale, dt);
      if (creak > 0) {
        if (this.live()) this.sound?.ambience.creak(this.now(), creak);
        this.caption('creak');
      }

      for (const cue of this.watcher.step(p)) this.fire(cue);
      for (const cue of this.thunderClock.step(clock, thunderMode(p.weather), p.lightning)) this.fire(cue);

      const radioCue = this.radioFog.step(p.fogDepth);
      if (radioCue && this.radioOn && this.radioMode === 'on') this.caption(radioCue);
      if (radioCue || Math.abs(p.fogDepth - this.lastIntegrityFog) > 0.02) {
        this.lastIntegrityFog = p.fogDepth;
        if (this.live()) this.sound?.setRadioSignal(this.radioFog.signal, p.fogDepth);
      }

      if (this.live() && clock - this.lastApply >= APPLY_EVERY) {
        this.lastApply = clock;
        this.sound?.apply(p);
      }
    });
  }

  /** The night, 1..12: how much music there is. The same as `update({ night })`. */
  setNight(night: number): void {
    this.update({ night });
  }

  /**
   * The engine is off, without the sound of it dying: the ferry at her mooring
   * as a night opens. The story's `# sfx:engine_start` (or `update({ engineOn:
   * true })`) starts it again, with the cough.
   */
  restEngine(): void {
    if (!this.engineOn) return;
    this.engineOn = false;
    this.params = { ...this.params, engineOn: false };
    if (this.live()) this.guard(() => this.sound?.apply(this.effective()));
  }

  /** 0 = clear air, 1 = deep in the fog bank. The same as `update({ fogDepth })`. */
  setFogDepth(depth: number): void {
    this.update({ fogDepth: depth });
  }

  /**
   * What the player is attending to. 'radio' holds the engine, water and the
   * rest of the continuous world well back (the recap is heard over a black
   * screen); 'world' is normal.
   */
  setFocus(focus: 'world' | 'radio'): void {
    this.focus = focus;
    if (this.sound) this.guard(() => this.sound?.mixer.setWorldScale(focus === 'radio' ? 0.3 : 1));
  }

  /** Stop or restart the score (for the silence on the empty jetty, night 12). Notes already sounding ring out. */
  setMusicActive(active: boolean): void {
    this.musicActive = active;
    this.sound?.setMusic(active);
  }

  /**
   * For the audition page: values that win over whatever the game sends, so a
   * slider is not overwritten on the next frame. Pass null to hand control back.
   */
  setOverride(patch: Partial<UpdateParams> | null): void {
    this.override = patch;
    this.update({});
  }

  // --------------------------------------------------------------- volume

  /** Set one bus volume, 0..1. Buses: master, music, ambience, voice, radio. */
  setVolume(bus: BusName, value: number): void {
    if (!(BUS_NAMES as readonly string[]).includes(bus)) return;
    this.volumes[bus] = clamp01(num(value, this.volumes[bus]));
    if (this.sound) this.guard(() => this.sound?.setVolume(bus, bus === 'master' && this.muted ? 0 : this.volumes[bus]));
  }

  setVolumes(volumes: Partial<Volumes>): void {
    for (const bus of BUS_NAMES) {
      const v = volumes[bus];
      if (v !== undefined) this.setVolume(bus, v);
    }
  }

  getVolumes(): Volumes {
    return { ...this.volumes };
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.setVolume('master', this.volumes.master);
  }

  get isMuted(): boolean {
    return this.muted;
  }

  // ----------------------------------------------------------------- cues

  /**
   * Play a named sound and send its caption. Returns the sound's length in
   * seconds (0 if it has none). Unknown names are ignored with one warning.
   */
  cue(name: CueName, opts: CueOptions = {}): number {
    if (this.current === 'disposed') return 0;
    if (!isCueName(name)) {
      this.warn(`unknown cue "${String(name)}"`);
      return 0;
    }
    if (name === 'radio-on') {
      this.radio.on(opts);
      return 0;
    }
    if (name === 'radio-off') {
      this.radio.off(opts);
      return 0;
    }
    if (name === 'engine-start' || name === 'engine-stop') {
      this.engineOn = name === 'engine-start';
      this.params = { ...this.params, engineOn: this.engineOn };
    }
    const delay = clamp(num(opts.delay, 0), 0, 60);
    if (delay > 0.03) {
      this.later(delay, () => this.fire(name, { ...opts, delay: 0 }));
      return 0;
    }
    return this.fire(name, opts);
  }

  /**
   * Play a character's phrase. Returns its length in seconds. Accepts any
   * reasonable spelling of the name. `distance` (0..1) makes it far away.
   */
  motif(character: string, opts: MotifCueOptions = {}): number {
    if (this.current === 'disposed') return 0;
    const motif = motifFor(character);
    if (!motif) return 0;
    const id = motif.id;
    const length = motifDuration(motif, clamp(num(opts.tempo, 1), 0.25, 4));
    const play = (): void => {
      if (this.live()) this.guard(() => this.sound?.motif(motif, this.now(), opts));
      if (opts.caption) this.emitCaption(`motif:${id}`, motif.caption, false, Math.max(2.5, length + 1));
    };
    const delay = clamp(num(opts.delay, 0), 0, 60);
    if (delay > 0.03) this.later(delay, play);
    else play();
    return length;
  }

  /**
   * A passenger says a line: a soft wordless murmur shaped by the text, or the
   * recording for that line if one has been dropped into assets/audio/voices/.
   * Returns at once with the duration, so the text reveal can keep time.
   */
  speak(character: string, text: string, opts: SpeakOptions = {}): SpeechHandle {
    return this.say(speakerKey(character), text, opts, 'voice');
  }

  /** Cut off whoever is speaking (the line was skipped). */
  stopSpeech(): void {
    this.passengerVoice?.stop();
    this.radioVoice?.stop();
    this.passengerVoice = this.radioVoice = null;
    this.guard(() => this.sound?.ducker.release());
  }

  /**
   * Whose phrase the music keeps returning to (the story's `# music:<id>`).
   * Plays the phrase once now; from night 3 the score brings it back softly
   * every eight bars until `setTheme(null)`. Returns the phrase's length.
   */
  setTheme(character: string | null): number {
    if (this.current === 'disposed') return 0;
    const motif = character === null ? null : motifFor(character);
    this.theme = motif;
    if (this.live()) this.guard(() => this.sound?.setTheme(motif, this.now()));
    return motif ? motifDuration(motif) : 0;
  }

  // ---------------------------------------------------------------- debug

  stats(): EngineStats {
    return {
      state: this.current,
      voices: this.sound ? this.sound.kit.limiter.count(this.now()) : 0,
      nodes: this.sound?.kit.liveNodes ?? 0,
      layers: this.sound?.ambience.running ?? [],
      recordings: this.library.size,
      recordingProblems: [...this.library.problems],
      samples: {
        ...(this.sound?.kit.samples?.stats ?? { files: this.sampleIndex.size, decoded: 0, loops: [], waiting: 0, bytes: 0, failed: 0 }),
        problems: [...this.sampleIndex.problems],
      },
      radio: { on: this.radioOn, mode: this.radioMode, signal: this.radioFog.signal },
      spoken: { ...this.spoken },
      voiceFetch: { ...this.voiceFetch },
    };
  }

  /** The current values after merging (and any audition override). */
  getParams(): UpdateParams {
    return this.effective();
  }

  /** Stop everything and let go of the audio device. The engine cannot be used afterwards. */
  dispose(): void {
    if (this.current === 'disposed') return;
    this.unbindGestures();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    for (const t of this.timeouts) clearTimeout(t);
    this.timeouts.clear();
    this.guard(() => this.sound?.dispose());
    this.sound = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) {
      ctx.onstatechange = null;
      try {
        void ctx.close().catch(() => undefined);
      } catch {
        // already closed
      }
    }
    this.decoded.clear();
    this.setState('disposed');
    this.listeners.caption.clear();
    this.listeners.state.clear();
  }

  // -------------------------------------------------------------- private

  private isDisposed(): boolean {
    return this.current === 'disposed';
  }

  private effective(): UpdateParams {
    return this.override ? mergeParams(this.params, this.override) : this.params;
  }

  /** Seconds on a steady clock that runs whether or not sound does. */
  private clock(): number {
    return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  }

  private now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /** Is sound actually coming out? */
  private live(): boolean {
    return this.sound !== null && this.ctx !== null && this.ctx.state === 'running';
  }

  private guard(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      this.warn(err instanceof Error ? err.message : String(err));
    }
  }

  private warn(message: string): void {
    if (this.warned.has(message)) return;
    this.warned.add(message);
    if (typeof console !== 'undefined') console.warn(`[audio] ${message}`);
  }

  private later(seconds: number, fn: () => void): void {
    const id = setTimeout(() => {
      this.timeouts.delete(id);
      if (this.current !== 'disposed') this.guard(fn);
    }, seconds * 1000);
    this.timeouts.add(id);
  }

  private setState(state: EngineState): void {
    if (state === this.current) return;
    this.current = state;
    for (const l of [...this.listeners.state]) this.guard(() => l.fn(state));
  }

  private emitCaption(cue: string, text: string, quiet: boolean, duration: number, minGap = 0): void {
    if (!this.gate.allow(cue, this.clock(), minGap)) return;
    const event: CaptionEvent = { cue, text, quiet, duration };
    for (const l of [...this.listeners.caption]) {
      if (quiet && !l.all) continue;
      this.guard(() => l.fn(event));
    }
  }

  private caption(name: CueName, soundSeconds = 0): void {
    const entry: { caption: string; quiet?: boolean; minGap?: number } = CAPTIONS[name];
    this.emitCaption(name, entry.caption, entry.quiet === true, clamp(soundSeconds + 1, 2.5, 6), entry.minGap ?? 0);
  }

  /** Sound plus caption, now. */
  private fire(name: CueName, opts: CueOptions = {}): number {
    let length = 0;
    if (this.live()) {
      this.guard(() => {
        // The engine layer must exist before it can cough into life.
        if (name === 'engine-start') this.sound?.apply(this.effective());
        length = this.sound?.cue(name, this.now(), opts) ?? 0;
      });
    }
    if (opts.caption !== false) this.caption(name, length);
    return length;
  }

  private say(character: string, text: string, opts: SpeakOptions, target: 'voice' | 'radio'): SpeechHandle {
    const plan = planMurmur(character, String(text ?? ''), { lost: opts.lost, faint: opts.faint });
    const lineId = (opts.id ? slugifyId(opts.id) : '') || lineIdFromTags(opts.tags) || voiceLineId(String(text ?? ''));
    const night: NightKey = opts.night ?? this.params.night;
    const gain = clamp(num(opts.gain, 1), 0, 2);
    let stopped = false;
    let playing: PlayingVoice | null = null;
    let settle: (seconds: number) => void = () => undefined;
    const handle: SpeechHandle = {
      duration: plan.duration,
      lineId,
      expectedFile: expectedVoicePath(character, night, lineId),
      source: 'silent',
      ready: new Promise<number>((resolve) => (settle = resolve)),
      stop: () => {
        stopped = true;
        playing?.stop();
      },
    };
    if (target === 'radio') this.spoken.radio++;
    if (opts.lost) this.spoken.lost++;
    void handle.ready.then(() => this.spoken[handle.source]++);
    const audible = this.live() && this.current !== 'disposed' && (target === 'voice' || (this.radioOn && this.radioMode === 'on'));
    if (!audible || plan.duration <= 0) {
      settle(handle.duration);
      return handle;
    }

    // One passenger speaks at a time, and one voice on the radio: a new line cuts the old one.
    const slot = target === 'voice' ? 'passengerVoice' : 'radioVoice';
    this[slot]?.stop();
    this[slot] = null;

    const murmur = (): void => {
      if (stopped || !this.live()) return settle(handle.duration);
      this.guard(() => {
        playing = this.sound?.speak(plan, target, this.now(), gain) ?? null;
        this[slot] = playing;
      });
      handle.source = playing ? 'murmur' : 'silent';
      handle.duration = plan.duration;
      settle(handle.duration);
    };

    // A line drowned by spray is never worth a recording: the murmur's trace does it.
    const files = opts.lost ? [] : this.library.find(character, night, lineId);
    if (files.length === 0) {
      this.prefetchAfter(character, lineId, night);
      murmur();
      return handle;
    }
    handle.source = 'recording';
    void (async () => {
      for (const file of files) {
        const buffer = await this.load(file.url);
        if (!buffer) continue;
        if (stopped || !this.live()) return settle(handle.duration);
        this[slot]?.stop();
        this.guard(() => {
          playing = this.sound?.playRecording(buffer, target, this.now(), gain) ?? null;
          this[slot] = playing;
        });
        if (playing) this.voiceFetch.played++;
        handle.duration = buffer.duration;
        return settle(handle.duration);
      }
      // No file could be played: fall back to the murmur.
      murmur();
    })();
    // After this line's own file has been asked for: the next few.
    this.prefetchAfter(character, lineId, night);
    return handle;
  }

  /**
   * The night's spoken lines, in the order the story file has them. With it
   * the recordings of the next few lines are fetched and decoded while the
   * current one plays, so a voice starts on time. Nothing is fetched before
   * the player's first touch (there is no sound context to decode into), and
   * only lines that have a recording are fetched at all.
   */
  prepareVoices(lines: readonly { character: string; lineId: string }[], night?: NightKey): void {
    this.voiceOrder = lines.map((l) => ({ character: speakerKey(l.character), lineId: l.lineId }));
    this.voiceAt = new Map();
    this.voiceNight = night ?? null;
    this.voiceOrder.forEach((l, i) => {
      const key = `${l.character}/${l.lineId}`;
      const at = this.voiceAt.get(key);
      if (at) at.push(i);
      else this.voiceAt.set(key, [i]);
    });
    // The night's opening lines, once sound is running.
    this.later(1.2, () => this.prefetchFrom(0, this.voiceNight ?? this.params.night, VOICE_PREFETCH));
  }

  /** Fetch ahead from every place this line stands in the night's order (a line said in two scenes has two). */
  private prefetchAfter(character: string, lineId: string, night: NightKey): void {
    const at = this.voiceAt.get(`${character}/${lineId}`);
    if (!at) return;
    for (const i of at.slice(0, 3)) this.prefetchFrom(i + 1, night, at.length > 1 ? 3 : VOICE_PREFETCH);
  }

  private prefetchFrom(start: number, night: NightKey, count: number): void {
    if (!this.ctx || !this.live()) return;
    const urls: string[] = [];
    for (let i = start; i < this.voiceOrder.length && i < start + VOICE_LOOKAHEAD && urls.length < count; i++) {
      const line = this.voiceOrder[i] as { character: string; lineId: string };
      const file = this.library.find(line.character, night, line.lineId)[0];
      if (file && !urls.includes(file.url)) urls.push(file.url);
    }
    // One after another, nearest first: the line being spoken has the connection to itself.
    void (async () => {
      for (const url of urls) if (!this.decoded.has(url)) await this.load(url, true);
    })();
  }

  private load(url: string, ahead = false): Promise<AudioBuffer | null> {
    const cached = this.decoded.get(url);
    if (cached) {
      // Used again: keep it longest.
      this.decoded.delete(url);
      this.decoded.set(url, cached);
      return Promise.resolve(cached);
    }
    const running = this.loading.get(url);
    if (running) return running;
    const job = this.fetchRecording(url, ahead).finally(() => this.loading.delete(url));
    this.loading.set(url, job);
    return job;
  }

  private async fetchRecording(url: string, ahead: boolean): Promise<AudioBuffer | null> {
    const ctx = this.ctx;
    if (!ctx || typeof fetch !== 'function') return null;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.arrayBuffer();
      // The callback form also works on old Safari, where decodeAudioData returns no promise.
      const buffer = await new Promise<AudioBuffer>((resolve, reject) => {
        const maybe = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
        if (maybe && typeof maybe.then === 'function') maybe.then(resolve, reject);
      });
      if (this.decoded.size >= 24) {
        const oldest = this.decoded.keys().next().value;
        if (oldest !== undefined) this.decoded.delete(oldest);
      }
      this.decoded.set(url, buffer);
      if (ahead) this.voiceFetch.ahead++;
      else this.voiceFetch.late++;
      this.voiceFetch.bytes += data.byteLength;
      return buffer;
    } catch (err) {
      this.warn(`could not play recording ${url}: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  private makeRadioApi(): RadioApi {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const engine = this;
    return {
      on(opts = {}) {
        if (engine.isDisposed()) return;
        engine.radioBed = opts.bed !== false;
        const was = engine.radioOn;
        engine.radioOn = true;
        if (engine.live()) {
          engine.guard(() => {
            engine.sound?.radio.switchOn(engine.now(), engine.radioBed);
            engine.sound?.radio.setMode(engine.radioMode, engine.now());
            engine.sound?.setRadioSignal(engine.radioFog.signal, engine.effective().fogDepth);
          });
        }
        if (!was && opts.caption !== false) engine.caption('radio-on');
      },
      off(opts = {}) {
        if (engine.isDisposed() || !engine.radioOn) return;
        engine.radioOn = false;
        engine.radioVoice = null;
        if (engine.live()) engine.guard(() => engine.sound?.radio.switchOff(engine.now()));
        if (opts.caption !== false) engine.caption('radio-off');
      },
      set(mode, opts = {}) {
        if (engine.isDisposed()) return;
        if (mode === 'off') return this.off(opts);
        const before = engine.radioMode;
        engine.radioMode = mode;
        if (!engine.radioOn) this.on({ bed: engine.radioBed, caption: opts.caption });
        else if (engine.live()) engine.guard(() => engine.sound?.radio.setMode(mode, engine.now()));
        if (mode === before || opts.caption === false) return;
        if (mode === 'cut') engine.caption('radio-dies');
        else if (before === 'cut' && engine.radioFog.signal !== 'dead') engine.caption('radio-returns');
      },
      say(text, opts = {}) {
        const host = speakerKey(opts.host ?? 'sunny');
        const handle = engine.say(host, text, opts, 'radio');
        const heard = engine.radioOn && engine.radioMode === 'on' && engine.radioFog.signal !== 'dead';
        if (heard && !engine.isDisposed()) engine.caption(host === 'sunny' ? 'radio-voice' : 'radio-stranger');
        return handle;
      },
      jingle() {
        if (engine.isDisposed()) return 0;
        const length = motifDuration(MOTIFS.sunny);
        if (!engine.radioOn) return length;
        if (engine.live()) engine.guard(() => engine.sound?.motif('sunny', engine.now(), { through: 'radio', gain: 1.3 }));
        if (engine.radioFog.signal !== 'dead' && engine.radioMode === 'on') engine.caption('radio-jingle', length);
        return length;
      },
      tune() {
        if (engine.isDisposed() || !engine.radioOn) return 0;
        return engine.fire('radio-tune');
      },
      get isOn() {
        return engine.radioOn;
      },
      get mode() {
        return engine.radioOn ? engine.radioMode : 'off';
      },
      get signal() {
        return engine.radioFog.signal;
      },
    };
  }

  private bindGestures(): void {
    if (this.gesturesBound || typeof window === 'undefined') return;
    this.gesturesBound = true;
    for (const type of GESTURES) window.addEventListener(type, this.onGesture, { capture: true, passive: true });
  }

  private unbindGestures(): void {
    if (!this.gesturesBound || typeof window === 'undefined') return;
    this.gesturesBound = false;
    for (const type of GESTURES) window.removeEventListener(type, this.onGesture, { capture: true });
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = findContextCtor();
    if (!Ctor) return null;
    try {
      let ctx: AudioContext;
      try {
        ctx = new Ctor({ latencyHint: 'balanced' });
      } catch {
        ctx = new Ctor();
      }
      ctx.onstatechange = () => {
        if (this.isDisposed()) return;
        // iOS can interrupt the context (a phone call, the silent switch). It needs a new touch to come back.
        if (this.shouldRun() && ctx.state !== 'running') {
          this.setState('suspended');
          this.bindGestures();
        } else if (ctx.state === 'running' && this.sound) {
          this.setState('running');
        }
      };
      this.ctx = ctx;
      return ctx;
    } catch (err) {
      this.warn(`could not start audio: ${err instanceof Error ? err.message : String(err)}`);
      this.setState('unavailable');
      return null;
    }
  }

  private ensureSound(): void {
    const ctx = this.ctx;
    if (this.sound || !ctx) return;
    try {
      const sound = new Sound(ctx, {
        volumes: { ...this.volumes, master: this.muted ? 0 : this.volumes.master },
        seed: this.seed,
        samples: this.sampleIndex,
        warn: (message) => this.warn(message),
      });
      this.sound = sound;
      const p = this.effective();
      sound.setMusic(this.musicActive);
      sound.mixer.setWorldScale(this.focus === 'radio' ? 0.3 : 1);
      sound.apply(p);
      sound.setRadioSignal(this.radioFog.signal, p.fogDepth);
      if (this.radioOn) {
        sound.radio.switchOn(ctx.currentTime, this.radioBed);
        sound.radio.setMode(this.radioMode, ctx.currentTime);
      }
      if (this.theme) sound.setTheme(this.theme, ctx.currentTime + 2);
      this.scheduledUntil = ctx.currentTime;
      this.warmUp();
      this.fetchSamples();
    } catch (err) {
      this.warn(`could not build the sound graph: ${err instanceof Error ? err.message : String(err)}`);
      this.sound = null;
      this.setState('unavailable');
    }
  }

  /** Make the stored sounds one at a time in idle moments, so the first bell or thunder does not hitch. */
  private warmUp(): void {
    const names = [...BUFFER_NAMES];
    const step = (): void => {
      const sound = this.sound;
      if (!sound) return;
      let name = names.shift();
      while (name && sound.kit.hasBuffer(name)) name = names.shift();
      if (!name) return;
      const next = name;
      this.guard(() => sound.kit.buffer(next));
      this.later(0.12, step);
    };
    this.later(0.4, step);
  }

  /**
   * Sound files, in the order they matter. The loops are asked for by the
   * layers themselves as soon as they run (the first `apply` above did that).
   * Then the sounds the boat makes by itself, then everything else, one file
   * at a time with a pause between, so nothing competes with the picture.
   * None of this happens before the player's first touch.
   */
  private fetchSamples(): void {
    const bank = this.sound?.kit.samples;
    if (!bank) return;
    this.later(0.6, () => bank.prefetch(CORE_CUES, 120));
    this.later(2.5, () => bank.prefetch(this.wanted, 350));
  }

  /**
   * The cues the night being played can ask for: their files are fetched one
   * at a time in idle moments (after the first touch), so that each is there
   * the first time it is needed. Anything else is fetched on first use.
   */
  prepare(cues: readonly CueName[]): void {
    this.wanted = [...cues];
    const bank = this.sound?.kit.samples;
    if (bank) this.later(1.5, () => bank.prefetch(this.wanted, 350));
  }

  private shouldRun(): boolean {
    if (this.isDisposed() || !this.sound) return false;
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    return !hidden && !this.effective().paused;
  }

  /** Run or suspend to match pause and tab visibility. */
  private applyRunState(): void {
    const ctx = this.ctx;
    const sound = this.sound;
    if (!ctx || !sound || this.isDisposed()) return;
    if (this.shouldRun()) {
      const start = (): void => {
        if (this.isDisposed() || !this.shouldRun()) return;
        this.guard(() => {
          sound.mixer.fade(1, ctx.currentTime, 0.25, { ...this.volumes, master: this.muted ? 0 : this.volumes.master });
          this.scheduledUntil = Math.max(this.scheduledUntil, ctx.currentTime);
          sound.apply(this.effective());
        });
        if (this.timer === null) this.timer = setInterval(() => this.tick(), TICK_MS);
        this.setState('running');
      };
      if (ctx.state === 'running') start();
      else {
        ctx.resume().then(start, () => {
          this.setState('suspended');
          this.bindGestures();
        });
      }
    } else {
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
      this.setState('suspended');
      if (ctx.state === 'running') {
        this.guard(() => sound.mixer.fade(0, ctx.currentTime, 0.08, this.volumes));
        this.later(0.14, () => {
          if (!this.shouldRun() && ctx.state === 'running') void ctx.suspend().catch(() => undefined);
        });
      }
    }
  }

  /** Runs every 50 ms while sound is live: schedules the next stretch of everything. */
  private tick(): void {
    const ctx = this.ctx;
    const sound = this.sound;
    if (!ctx || !sound || ctx.state !== 'running') return;
    this.guard(() => {
      const now = ctx.currentTime;
      const from = Math.max(this.scheduledUntil, now);
      const to = now + LOOKAHEAD;
      if (to <= from) return;
      this.scheduledUntil = to;
      for (const name of sound.schedule(from, to)) this.caption(name);
    });
  }
}
