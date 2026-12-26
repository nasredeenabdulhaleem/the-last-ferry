/**
 * The page behind harness.html. Two jobs:
 *
 *  1. An audition page: the panel from audition.ts on a page of its own.
 *     Open /src/audio/__render__/harness.html while `npm run dev` is running.
 *
 *  2. The render check: plays the key sounds into an offline (silent, faster
 *     than real time) audio context and measures them. run.mjs opens this page
 *     in headless Chrome with ?render=1 and reads the numbers.
 *
 * This measures; it does not listen. Whether it sounds good is for ears.
 */
import { Ambience } from '../ambience';
import { bandShare, measure, rms, spectrumPeaks, type SoundReport } from '../analysis';
import { buildAudition } from '../audition';
import { CUE_NAMES, type CueName } from '../captions';
import { createAudio, createAudioPort, storySfx } from '../index';
import { Kit } from '../kit';
import { Mixer } from '../mixer';
import { MOTIF_IDS, motifDuration, MOTIFS } from '../motifs';
import { planMurmur } from '../murmur';
import { FOLEY_SOUNDS } from '../foley';
import { CUE_SOUNDS } from '../oneshots';
import { SFX_FILE_URLS } from '../sampleGlob';
import { SampleBank, SampleIndex } from '../samples';
import { Sound } from '../sound';
import { DEFAULT_PARAMS, deriveMix, mergeParams, type Mix, type UpdateParams, type Volumes } from '../state';

const SR = 44100;
const FULL: Volumes = { master: 1, music: 1, ambience: 1, effects: 1, voice: 1, radio: 1 };

export interface RenderRow extends SoundReport {
  name: string;
  group: string;
  /** Side level / mid level: 0 = mono, towards 1 = wide. */
  width: number;
  /** Share of the spectrum below 300 Hz and above 2 kHz. */
  low: number;
  high: number;
  extra?: Record<string, number | string>;
}

type Job = {
  name: string;
  group: string;
  seconds: number;
  build(ctx: OfflineAudioContext): void | ((from: number, to: number) => void);
  /** Measure from this time on (lets a layer fade in first). */
  from?: number;
  extra?(left: Float32Array, right: Float32Array): Record<string, number | string>;
};

const wavs = new Map<string, string>();

/**
 * `?samples=1`: render with the sound files of assets/audio/sfx/ in place of
 * the synthesized sounds, wherever there is one. They are decoded once here
 * and handed to every render.
 */
const SAMPLE_INDEX = new SampleIndex(SFX_FILE_URLS);
let master: SampleBank | null = null;
function useSamples(kit: Kit): void {
  if (!master) return;
  kit.samples = new SampleBank(kit.ctx, SAMPLE_INDEX).adopt(master);
}
function newSound(ctx: OfflineAudioContext, seed: number): Sound {
  const sound = new Sound(ctx, { volumes: FULL, seed, samples: master ? SAMPLE_INDEX : undefined });
  if (master) sound.kit.samples?.adopt(master);
  return sound;
}
export async function loadSamples(): Promise<number> {
  if (SAMPLE_INDEX.size === 0) return 0;
  master = new SampleBank(new OfflineAudioContext(2, SR, SR), SAMPLE_INDEX);
  await master.loadAll();
  return SAMPLE_INDEX.size;
}

function quiet(patch: Partial<UpdateParams>): UpdateParams {
  return mergeParams({ ...DEFAULT_PARAMS, engineOn: false, wind: 0, shoreProximity: { old: 0, far: 0 } }, patch);
}

/** One ambience layer by itself: the full mix with every other layer turned off. */
function layer(name: string, seconds: number, patch: Partial<UpdateParams>, keep: (keyof Mix)[], group = 'ambience'): Job {
  return {
    name,
    group,
    seconds,
    from: 1.5,
    build(ctx) {
      const kit = new Kit(ctx, 7);
      useSamples(kit);
      const mixer = new Mixer(kit, ctx.destination, FULL);
      const ambience = new Ambience(kit, mixer);
      const mix = deriveMix(quiet(patch));
      const silent: Mix = {
        ...mix,
        engine: { ...mix.engine, gain: 0 },
        water: { lap: 0, wash: 0, slapsPerSecond: 0, slapGain: 0 },
        nightlifeOld: { gain: 0, pan: 0 },
        nightlifeFar: { gain: 0, pan: 0 },
        generator: { ...mix.generator, gain: 0 },
        rain: { bed: 0, roof: 0 },
        wind: { ...mix.wind, gain: 0 },
      };
      const only = { ...silent } as Record<string, unknown>;
      for (const key of keep) only[key] = mix[key];
      ambience.apply(only as unknown as Mix, 0);
      mixer.applyFog(mix, 0);
      return (from, to) => void ambience.schedule(from, to);
    },
  };
}

function scene(name: string, seconds: number, patch: Partial<UpdateParams>, more?: (s: Sound) => void, group = 'scene'): Job {
  return {
    name,
    group,
    seconds,
    from: 2,
    build(ctx) {
      const sound = newSound(ctx, 3);
      sound.apply(mergeParams({ ...DEFAULT_PARAMS }, patch), 0);
      more?.(sound);
      return (from, to) => void sound.schedule(from, to);
    },
  };
}

const MOMENTS: ReadonlyArray<readonly [string, Partial<UpdateParams>]> = [
  ['at the old jetty before cast-off, night 1 (engine off)', { night: 1, engineOn: false, speed: 0, throttle: 0, lean: 0.02, waveScale: 1, wind: 0.2, fogDepth: 0, shoreProximity: { old: 1, far: 0 } }],
  ['mid-lagoon, night 1, full ahead, clear air', { night: 1, speed: 6.6, throttle: 1, lean: 0.03, waveScale: 1, wind: 0.2, fogDepth: 0, shoreProximity: { old: 0, far: 0 } }],
  ['deep in the fog bank, night 1, creeping', { night: 1, speed: 0.95, throttle: 0.18, lean: 0.03, waveScale: 1, wind: 0.2, fogDepth: 1, shoreProximity: { old: 0, far: 0 } }],
  ['the storm on night 9, mid-lagoon', { night: 9, speed: 5.9, throttle: 1, lean: 0.1, waveScale: 2.3, rain: 1, wind: 1, weather: 'storm', fogDepth: 0, shoreProximity: { old: 0, far: 0 } }],
];

/** The score by itself for a minute: no engine, no water. */
function scoreJob(night: number): Job {
  return {
    name: `score only, night ${night} (60 s)`,
    group: 'score',
    seconds: 60,
    build(ctx) {
      const sound = newSound(ctx, 3);
      sound.setNight(night);
      return (from, to) => void sound.schedule(from, to);
    },
  };
}

function cueJob(name: CueName, seconds: number, extra?: Job['extra']): Job {
  return {
    name: `cue ${name}`,
    group: 'cue',
    seconds,
    extra,
    build(ctx) {
      const sound = newSound(ctx, 5);
      // Only the cue: no engine, no water, no score.
      sound.setMusic(false);
      if (name === 'engine-start' || name === 'engine-stop') sound.apply(quiet({ engineOn: true, waveScale: 0 }), 0);
      if (name === 'radio-tune') sound.radio.switchOn(0, false);
      sound.cue(name, name === 'engine-stop' ? 1 : 0.05);
    },
  };
}

function bellExtra(left: Float32Array): Record<string, number | string> {
  const peaks = spectrumPeaks(left, SR, { from: 0.05, count: 8, minHz: 150, floor: 0.04 });
  const strongest = [...peaks].sort((a, b) => a.freq - b.freq);
  const prime = strongest.find((p) => Math.abs(p.freq - 587.33) < 12)?.freq ?? 587.33;
  const level = (a: number, b: number): number => rms(left, a * SR, b * SR);
  return {
    partialsHz: strongest.map((p) => p.freq.toFixed(0)).join(' '),
    ratios: strongest.map((p) => (p.freq / prime).toFixed(3)).join(' '),
    'rms@0.1s': level(0.1, 0.3),
    'rms@2s': level(2, 2.2),
    'rms@4s': level(4, 4.2),
  };
}

/** Cues that need more than three seconds to be measured whole. */
const LONG_CUES: Partial<Record<CueName, number>> = {
  'gate-breaks': 14,
  thunder: 10,
  'thunder-roll': 10,
  'engine-start': 6,
  'engine-stop': 6,
  'engine-far': 6,
  'engine-third': 6,
  whistle: 6,
  'whistle-far': 6,
  'whistle-preye': 8,
  'bell-twice': 8,
  'bell-alarm': 8,
  'gate-bell': 7,
  'river-press': 10,
  'gate-open': 10,
  'gate-open-far': 12,
  'small-engine': 6,
  'bus-start': 6,
  pump: 6,
  'pump-far': 6,
  'generator-start': 7,
  'fire-far': 7,
  'frying-far': 5,
  'party-far': 6,
  'party-near': 6,
  'applause-far': 7,
  'pa-voice': 6,
  'ifeoma-hum': 12,
  'risi-singing-far': 10,
  'whistling-far': 9,
  'preye-tune-five': 6,
  'tin-whistle-five': 6,
  'phone-shout': 5,
  'water-planks': 4,
};

const JOBS: Job[] = [
  cueJob('bell', 7.5, bellExtra),
  cueJob('bell-far', 7.5),
  layer('engine idle', 5, { engineOn: true, throttle: 0 }, ['engine']),
  layer('engine full ahead', 5, { engineOn: true, throttle: 1, speed: 4.2 }, ['engine']),
  layer('water, still boat', 8, { waveScale: 1 }, ['water']),
  layer('water, full speed, swell 2', 8, { waveScale: 2, speed: 4.2 }, ['water']),
  layer('rain drizzle 0.3', 5, { rain: 0.3 }, ['rain']),
  layer('rain storm 1.0', 5, { rain: 1 }, ['rain']),
  layer('frogs and insects, at the old jetty', 8, { shoreProximity: { old: 1, far: 0 } }, ['nightlifeOld']),
  layer('generators, at the old jetty', 5, { shoreProximity: { old: 1, far: 0 } }, ['generator']),
  layer('generators, mid-lagoon', 5, { shoreProximity: { old: 0.3, far: 0 } }, ['generator']),
  layer('wind 0.8', 10, { wind: 0.8 }, ['wind']),
  ...CUE_NAMES.filter((n) => n !== 'bell' && n !== 'bell-far' && (CUE_SOUNDS[n] || FOLEY_SOUNDS[n])).map((n) =>
    cueJob(n, LONG_CUES[n] ?? 3),
  ),
  ...MOTIF_IDS.map(
    (id): Job => ({
      name: `motif ${id} (${MOTIFS[id].instrument})`,
      group: 'motif',
      seconds: motifDuration(MOTIFS[id]) + 2.5,
      build(ctx) {
        const sound = newSound(ctx, 5);
        sound.setMusic(false);
        sound.motif(id, 0.05);
      },
    }),
  ),
  {
    name: 'motif nengi, far (night 1 secret)',
    group: 'motif',
    seconds: 6,
    build(ctx) {
      const sound = newSound(ctx, 5);
      sound.setMusic(false);
      sound.motif('nengi', 0.05, { distance: 0.9, through: 'world' });
    },
  },
  ...(
    [
      ['dauda', 'Three seats, three people. God is organised tonight.', false],
      ['mama-risi', 'You see your mouth? No fish for you!', false],
      ['girl', 'No.', false],
      ['girl', "You said you'd wait for me.", false],
      ['nengi', "When I'm bigger I'll pay you with new money?", false],
      ['wariso', 'That was the small one. They told me that was only the small one.', true],
      ['tari', 'I think you have the wrong boat.', false],
      ['papa-ebi', 'This one is not your boat, my friend.', false],
    ] as const
  ).map(
    ([who, text, lost]): Job => ({
      name: `voice ${who}${lost ? ' (lost to spray)' : ''}: "${text.slice(0, 28)}${text.length > 28 ? '…' : ''}"`,
      group: 'voice',
      seconds: planMurmur(who, text, { lost }).duration + 0.6,
      build(ctx) {
        const sound = newSound(ctx, 5);
        sound.setMusic(false);
        sound.speak(planMurmur(who, text, { lost }), 'voice', 0.05);
      },
    }),
  ),
  {
    name: 'radio: bed, jingle, Sunny speaks',
    group: 'radio',
    seconds: 10,
    from: 1,
    build(ctx) {
      const sound = newSound(ctx, 5);
      sound.setMusic(false);
      sound.radio.switchOn(0, true);
      sound.motif('sunny', 0.6, { through: 'radio', gain: 1.3 });
      sound.speak(planMurmur('sunny', 'Good evening Kelewe, this is Midnight Sunny, keeping you company.'), 'radio', 4);
      sound.radio.schedule(0, 10);
    },
  },
  {
    name: 'radio: dead in the fog (last 4 s)',
    group: 'radio',
    seconds: 10,
    from: 6,
    build(ctx) {
      const sound = newSound(ctx, 5);
      sound.setMusic(false);
      sound.radio.switchOn(0, true);
      sound.radio.schedule(0, 3);
      sound.setRadioSignal('dead', 1, 3);
      sound.radio.schedule(3, 10);
    },
  },
  scoreJob(1),
  scoreJob(6),
  scoreJob(12),
  scene('at the old jetty, night 1, idling, clear air', 12, { night: 1, throttle: 0, shoreProximity: { old: 1, far: 0 }, fogDepth: 0 }),
  scene('same place and sounds, fog depth 1', 12, { night: 1, throttle: 0, shoreProximity: { old: 1, far: 0 }, fogDepth: 1 }),
  // Four moments of a crossing, with the values the real page fed the engine there (logged from the game itself),
  // and the same two sounds in each: a bell far off and somebody speaking on the boat.
  ...MOMENTS.map(([name, patch]) =>
    scene(`moment: ${name}`, 12, patch, (sound) => {
      sound.cue('bell-far', 3.5);
      sound.speak(planMurmur('mama-risi', 'God should organise this boat. My waist!'), 'voice', 7);
    }, 'moment'),
  ),
  scene(
    'everything at once: night 12, storm, full ahead, radio, bell, thunder, voice',
    16,
    { night: 12, throttle: 1, speed: 4.2, rain: 1, wind: 1, waveScale: 2.5, weather: 'storm', shoreProximity: { old: 0.6, far: 0.2 } },
    (sound) => {
      sound.radio.switchOn(0, true);
      sound.cue('bell', 2.5);
      sound.cue('thunder-roll', 3);
      sound.cue('bump', 5);
      sound.motif('tari', 6);
      sound.speak(planMurmur('mama-risi', 'God should organise this boat. My waist!'), 'voice', 4);
    },
  ),
];

function toWav(left: Float32Array, right: Float32Array): string {
  const frames = left.length;
  const bytes = new Uint8Array(44 + frames * 4);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + frames * 4, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, SR, true);
  view.setUint32(28, SR * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, frames * 4, true);
  for (let i = 0; i < frames; i++) {
    view.setInt16(44 + i * 4, Math.max(-1, Math.min(1, left[i] as number)) * 32767, true);
    view.setInt16(46 + i * 4, Math.max(-1, Math.min(1, right[i] as number)) * 32767, true);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function renderJob(job: Job, keepWav: boolean): Promise<RenderRow> {
  const ctx = new OfflineAudioContext(2, Math.ceil(job.seconds * SR), SR);
  // Jobs that schedule as they go are stepped along the offline clock, as the live engine steps along the real one.
  const step = job.build(ctx);
  if (step) {
    const stride = 0.5;
    step(0, stride);
    for (let t = stride; t < job.seconds; t += stride) {
      const at = t;
      void ctx.suspend(at).then(() => {
        step(at, at + stride);
        void ctx.resume();
      });
    }
  }
  const buffer = await ctx.startRendering();
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  if (keepWav) wavs.set(job.name, toWav(left, right));
  const from = Math.floor((job.from ?? 0) * SR);
  const l = left.subarray(from);
  const r = right.subarray(from);
  const mid = new Float32Array(l.length);
  const side = new Float32Array(l.length);
  for (let i = 0; i < l.length; i++) {
    mid[i] = ((l[i] as number) + (r[i] as number)) / 2;
    side[i] = ((l[i] as number) - (r[i] as number)) / 2;
  }
  const report = measure([l, r], SR);
  return {
    name: job.name,
    group: job.group,
    ...report,
    // Peak over the whole render, including the fade-in that the other numbers skip.
    peak: measure([left, right], SR).peak,
    width: rms(mid) > 0 ? rms(side) / rms(mid) : 0,
    low: bandShare(mid, SR, 0, 300),
    high: bandShare(mid, SR, 2000, SR / 2),
    extra: job.extra?.(left, right),
  };
}

export async function renderAll(keepWav = false, onRow?: (row: RenderRow) => void): Promise<RenderRow[]> {
  const rows: RenderRow[] = [];
  for (const job of JOBS) {
    const row = await renderJob(job, keepWav);
    rows.push(row);
    onRow?.(row);
  }
  return rows;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The live check: the real engine on a real (silent, headless) audio context.
 * Start before the first touch, unlock, drive it like a game for a few
 * seconds, go into the fog, pause, resume, dispose.
 */
export async function liveCheck(sfxIds: string[]): Promise<Record<string, unknown>> {
  const captions: string[] = [];
  const states: string[] = [];
  const audio = createAudio({ autoUnlock: false });
  audio.on('caption', (c) => captions.push(c.text), { all: true });
  audio.on('state', (s) => states.push(s));
  const port = createAudioPort(audio);

  // Before any sound exists: everything is accepted and remembered.
  audio.update({ throttle: 0.2, shoreProximity: { old: 1, far: 0 }, night: 5, wind: 0.3 });
  audio.radio.on();
  const early = audio.speak('dauda', 'Three seats, three people.');
  const stateBefore = audio.state;

  const unlocked = await audio.unlock();
  const began = performance.now();
  const drive = setInterval(() => {
    const t = (performance.now() - began) / 1000;
    audio.update({ speed: 2 + t, throttle: 0.8, lean: 0.1 * Math.sin(t * 2.6), waveScale: 1.5, rain: Math.min(1, t / 3) });
  }, 16);
  await wait(300);
  audio.cue('bell');
  audio.motif('nengi', { distance: 0.9, caption: true });
  port.music('risi');
  const line = audio.speak('MAMA RISI', 'You see your mouth? No fish for you.', { tags: ['id:n01-risi-fish'] });
  audio.radio.jingle();
  audio.radio.say('Eleven thirty-five. Patience is the last boat.');
  await wait(900);
  const mid = audio.stats();
  port.speak({ speakerId: 'girl', text: 'No.', lineId: 'h-00000000', radio: false, lost: true, durationMs: 900 });
  for (const id of sfxIds) port.sfx(id);
  await wait(400);
  // Into the fog.
  for (let f = 0; f <= 1.001; f += 0.1) {
    audio.setFogDepth(f);
    await wait(40);
  }
  await wait(300);
  const signalInFog = audio.radio.signal;
  audio.setFogDepth(0);
  await wait(200);
  port.radio('cut');
  port.radio('on');
  port.stopSpeech();

  audio.setPaused(true);
  await wait(450);
  const pausedState = audio.state;
  audio.setPaused(false);
  await wait(450);
  const resumedState = audio.state;
  const late = audio.stats();
  clearInterval(drive);
  audio.dispose();
  // Nothing may throw after dispose.
  audio.update({ speed: 1 });
  audio.cue('bell');
  audio.speak('tari', 'Am I late?');
  return {
    stateBefore,
    earlyDuration: early.duration,
    unlocked,
    states,
    lineSource: line.source,
    lineId: line.lineId,
    voicesMid: mid.voices,
    nodesMid: mid.nodes,
    layersMid: mid.layers,
    nodesLate: late.nodes,
    signalInFog,
    pausedState,
    resumedState,
    finalState: audio.state,
    captions,
    unknownSfx: [...port.unknownSfx],
    unmappedSfx: sfxIds.filter((id) => !storySfx(id)),
    guessedSfx: sfxIds.filter((id) => storySfx(id)?.guessed),
  };
}

declare global {
  interface Window {
    __liveResult?: Record<string, unknown>;
    __renderResults?: RenderRow[];
    __renderError?: string;
    __renderWav?: (name: string) => string | undefined;
    __sampleFiles?: number;
    __sampleProblems?: string[];
  }
}

function showTable(rows: RenderRow[]): void {
  const host = document.getElementById('results');
  if (!host) return;
  const table = document.createElement('table');
  table.innerHTML = '<tr><th>sound</th><th>s</th><th>active s</th><th>peak</th><th>rms</th><th>centroid Hz</th><th>width</th></tr>';
  for (const row of rows) {
    const tr = document.createElement('tr');
    const cells = [row.name, row.seconds.toFixed(1), row.active.toFixed(2), row.peak.toFixed(3), row.rms.toFixed(4), row.centroidHz.toFixed(0), row.width.toFixed(2)];
    cells.forEach((c) => {
      const td = document.createElement('td');
      td.textContent = c;
      tr.append(td);
    });
    if (row.bad || row.peak >= 1 || row.rms < 1e-4) tr.className = 'bad';
    table.append(tr);
  }
  host.replaceChildren(table);
}

const query = new URLSearchParams(location.search);
if (query.has('live')) {
  liveCheck((query.get('sfx') ?? '').split(',').filter(Boolean))
    .then((result) => (window.__liveResult = result))
    .catch((err: unknown) => {
      window.__renderError = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
    });
} else if (query.has('render')) {
  window.__renderWav = (name) => wavs.get(name);
  (query.has('samples') ? loadSamples() : Promise.resolve(0))
    .then((n) => {
      window.__sampleFiles = n;
      window.__sampleProblems = SAMPLE_INDEX.problems;
      return renderAll(query.has('wav'));
    })
    .then((rows) => {
      showTable(rows);
      window.__renderResults = rows;
    })
    .catch((err: unknown) => {
      window.__renderError = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
    });
} else {
  const panel = document.getElementById('panel');
  if (panel) {
    const audio = createAudio();
    const refresh = buildAudition(panel, audio);
    setInterval(refresh, 250);
    // Something to listen to straight away: the jetty on a clear night.
    audio.update({ shoreProximity: { old: 1, far: 0 }, night: 1, wind: 0.15 });
  }
  document.getElementById('run')?.addEventListener('click', () => {
    void renderAll().then(showTable);
  });
}
