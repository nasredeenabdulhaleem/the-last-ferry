/**
 * The bridge from the game to the sound engine: an object with exactly the
 * shape of `AudioPort` in src/game/ports.ts, built over an AudioEngine.
 *
 *   const audio = createAudio();
 *   const game = createGame({ world, audio: createAudioPort(audio), saves, loader });
 *
 *   // and, every frame, from the world's own values (the port has no method for this):
 *   audio.update({ speed, throttle, lean, waveScale, rain, wind, fogDepth,
 *                  shoreProximity: { old, far }, weather });
 *
 * What it decides:
 *
 *  - A story `# sfx:<id>` plays the cue of the same name with hyphens for
 *    underscores (`boots_knock` -> `boots-knock`); the few with another name
 *    are in STORY_SFX. An id with no cue gets the nearest stand-in by the
 *    words in it (`church_bell` -> the bell) and is listed in `guessedSfx`;
 *    one that fits nothing is silent and listed in `unknownSfx`. Both warn
 *    once in the console, so a newly written sound is easy to find.
 *  - Story sounds play WITHOUT the engine's caption: a sound that matters
 *    already has its own `SOUND:` line in the story, in the writer's words.
 *    Captions still come from the engine for what it does by itself
 *    (thunder, rain, the fog, the radio dying) and for the player's own bell.
 *  - `speak` with `lost` plays spray over a dull trace of the voice.
 *  - Nobody's voice is changed for coming from tomorrow. That would give the
 *    game away.
 *  - Volumes: the save file has master, music, ambience, effects and voices.
 *    `voices` sets both the passengers and the radio.
 */
import { isCueName, type CueName } from './captions';
import type { AudioEngine } from './engine';
import type { AudioPort } from '../game/ports';

interface SfxEntry {
  /** null: on purpose no sound of its own (the ambience, the weather or the fog is already doing it). */
  cue: CueName | null;
  gain?: number;
  seconds?: number;
}

/**
 * Story sound ids (story/README.md, `# sfx:`) whose cue has a different name.
 * Every other id plays the cue of the same name with hyphens for underscores
 * (`boots_knock` -> `boots-knock`), so most new sounds need no entry here.
 */
export const STORY_SFX: Readonly<Record<string, SfxEntry>> = {
  paper_crisp: { cue: 'banknote' },
  ticket_tear: { cue: 'paper-tear' },
  coins: { cue: 'coin' },
  wet_sock_step: { cue: 'wet-step' },
  water_step_wet: { cue: 'wet-step' },
  recorder_click: { cue: 'click' },
  watch_on_glass: { cue: 'glass-tap' },
  tin_whistle: { cue: 'whistle' },
  tin_whistle_far: { cue: 'whistle-far' },
  tin_whistle_faint: { cue: 'whistle-far', gain: 0.6 },
  pa_toast: { cue: 'pa-voice' },
  radio_tuning: { cue: 'radio-tune' },
  pen_tick: { cue: 'pencil', gain: 0.6 },
  engine_start: { cue: 'engine-start' },
  engine_cough: { cue: 'engine-start' },
  engine_second: { cue: 'engine-far' },
  gate_fail_far: { cue: 'gate-breaks' },
  thunder_far: { cue: 'thunder' },
  thunder_close: { cue: 'thunder-roll' },
  storm_full: { cue: 'thunder-roll', gain: 0.8 },
  storm_peak: { cue: 'thunder-roll' },
  // The weather, the fog and the engine layer already do these from update():
  storm_cut: { cue: null },
  bank_quiet: { cue: null },
  engine_idle: { cue: null },
  engine_muffle: { cue: null },
  engine_slow: { cue: null },
  engine_second_far: { cue: 'engine-far' },
  engine_start_hard: { cue: 'engine-start' },
  bell_twice_wind: { cue: 'bell-twice', gain: 0.8 },
  heavy_set_down: { cue: 'bump', gain: 0.7 },
  hull_slam: { cue: 'bump', gain: 1.2 },
  log_knock: { cue: 'bump', gain: 0.6 },
  log_scrape: { cue: 'creak', gain: 1 },
  lamp_swing: { cue: 'creak', gain: 0.3 },
  spray_sheet: { cue: 'spray', gain: 1.3 },
  wave_over_bow: { cue: 'spray', gain: 1.2 },
  banner_slap: { cue: 'plastic-rustle' },
  nylon_rustle: { cue: 'plastic-rustle' },
  sack_rustle: { cue: 'plastic-rustle', gain: 0.8 },
  paper_fold: { cue: 'paper-soft' },
  keys_fall: { cue: 'keys' },
  paper: { cue: 'paper-soft' },
  pen: { cue: 'pencil' },
  gutter_drip: { cue: 'drip' },
  water_drip: { cue: 'drip' },
  lamp_hiss: { cue: 'frying-far', gain: 0.35 },
  radio_hum: { cue: 'radio-hiss', gain: 0.5 },
  torch_click: { cue: 'click' },
  waders: { cue: 'shoes-squelch' },
};

/**
 * For an id nobody has made a sound for yet: the nearest thing we have, picked
 * by the words in the id. Better a plausible knock than silence; the story's
 * own `SOUND:` line still says in words what it was. First match wins.
 */
const GUESSES: readonly (readonly [RegExp, CueName])[] = [
  [/alarm/, 'bell-alarm'],
  [/bell/, 'bell'],
  [/whistl|flute|tune/, 'whistle-far'],
  [/hum|sing|song/, 'risi-singing-far'],
  [/thunder/, 'thunder'],
  [/gate|iron|steel|girder/, 'gate-groan'],
  [/generator/, 'generator-start'],
  [/pump/, 'pump'],
  [/engine|motor|boat|bus|lorry|truck|okada|car/, 'small-engine'],
  [/radio|static|hiss/, 'radio-hiss'],
  [/rain|drip|leak|drop_of/, 'drip'],
  [/river|flood|pour|surge/, 'gate-open-far'],
  [/water|wave|lap|splash|wade|puddle/, 'water-lap'],
  [/squelch|wet|mud/, 'wet-step'],
  [/run/, 'footsteps-running'],
  [/step|boot|shoe|foot|walk/, 'footsteps'],
  [/pencil|pen|write|biro/, 'pencil'],
  [/note|money|cash|naira/, 'banknote'],
  [/paper|page|ticket|book|letter|card|cloth|wrapper/, 'paper-soft'],
  [/plastic|nylon|bag|zip/, 'plastic-rustle'],
  [/coin|key|chain|tin|metal|lock|bolt|spoon|pot|pan|cup|bottle|glass/, 'keys'],
  [/click|tick|switch|knob|button|torch/, 'click'],
  [/knock|door|shutter|hatch|crate|box|drop|thud|bump|plank|wood|chair|bench/, 'boots-knock'],
  [/creak|rope|strain/, 'creak'],
  [/crowd|party|music|drum|band|clap|applause|cheer/, 'party-far'],
  [/dog|goat|bark/, 'dog-far'],
  [/baby|newborn|child|cry/, 'newborn-far'],
  [/voice|shout|call|phone|speak|laugh|murmur/, 'pa-voice'],
  [/fire|smoke|burn|crackle/, 'fire-far'],
  [/wind|gust|breeze/, 'wind-gust'],
];

/**
 * The cue for a story sound id, or null if nothing fits. `guessed` is true
 * when it was picked by the words in the id (so it should get a sound of its
 * own, or an entry in STORY_SFX).
 */
export function storySfx(id: string): (SfxEntry & { guessed: boolean }) | null {
  // null = nothing fits; an entry whose cue is null = silent on purpose.
  const key = String(id).toLowerCase().replace(/[^a-z0-9_]+/g, '_');
  const entry = STORY_SFX[key];
  if (entry) return { ...entry, guessed: false };
  const asCue = key.replace(/_/g, '-');
  if (isCueName(asCue)) return { cue: asCue, guessed: false };
  for (const [words, cue] of GUESSES) {
    if (words.test(key)) return { cue, gain: /far|faint|distant/.test(key) ? 0.6 : undefined, guessed: true };
  }
  return null;
}

export interface GameAudioPort extends AudioPort {
  /** Story sound ids that were asked for and have no sound at all. */
  readonly unknownSfx: readonly string[];
  /** Story sound ids that were played with a stand-in picked by the words in the id. */
  readonly guessedSfx: readonly string[];
  /** The engine underneath, for `update()` and the audition panel. */
  readonly engine: AudioEngine;
}

export function createAudioPort(engine: AudioEngine): GameAudioPort {
  const unknown: string[] = [];
  const guessed: string[] = [];
  let epilogue = false;
  return {
    engine,
    unknownSfx: unknown,
    guessedSfx: guessed,
    unlock() {
      void engine.unlock();
    },
    sfx(id) {
      const entry = storySfx(id);
      if (!entry) {
        if (!unknown.includes(id)) {
          unknown.push(id);
          if (typeof console !== 'undefined') console.warn(`[audio] no sound yet for story sfx "${id}"`);
        }
        return;
      }
      if (entry.guessed && !guessed.includes(id)) {
        guessed.push(id);
        if (typeof console !== 'undefined') console.warn(`[audio] story sfx "${id}" has no sound of its own; playing "${entry.cue}"`);
      }
      if (entry.cue) engine.cue(entry.cue, { gain: entry.gain, seconds: entry.seconds, caption: false });
    },
    music(id) {
      engine.setTheme(id);
    },
    radio(state) {
      engine.radio.set(state, { caption: false });
    },
    speak(line) {
      const opts = { id: line.lineId, lost: line.lost, ...(epilogue ? { night: 'epilogue' as const } : {}) };
      const handle = line.radio ? engine.radio.say(line.text, { ...opts, host: line.speakerId }) : engine.speak(line.speakerId, line.text, opts);
      // A recording has its own length (a murmur is made to the line's): tell the game, so the text waits for the voice.
      return handle.source === 'recording' ? handle.ready.then(() => (handle.source === 'recording' ? handle.duration : 0)) : undefined;
    },
    prepare(ids) {
      const cues = new Set<CueName>();
      for (const id of ids) {
        const cue = storySfx(id)?.cue;
        if (cue) cues.add(cue);
      }
      engine.prepare([...cues]);
    },
    stopSpeech() {
      engine.stopSpeech();
    },
    bell() {
      engine.cue('bell');
    },
    setNight(night) {
      // The last scene is kept as "night 13": its recordings are in voices/<character>/epilogue/.
      epilogue = night > 12;
      engine.setNight(night);
    },
    prepareVoices(lines) {
      engine.prepareVoices(lines.map((l) => ({ character: l.speakerId, lineId: l.lineId })), epilogue ? 'epilogue' : undefined);
    },
    setPhase(phase) {
      // The recap is heard with the screen black: the radio in front, the world held back.
      engine.setFocus(phase === 'recap' ? 'radio' : 'world');
    },
    setVolumes(v) {
      engine.setVolumes({
        master: v.master,
        music: v.music,
        ambience: v.ambience,
        effects: v.effects,
        voice: v.voices,
        radio: v.voices,
      });
    },
    setPaused(paused) {
      engine.setPaused(paused);
    },
    onCaption(listener) {
      return engine.on('caption', (c) => listener({ text: c.text, duration: c.duration, quiet: c.quiet }), { all: true });
    },
  };
}
