/**
 * The audition panel: a button or slider for every sound, so the whole sound
 * design can be tried by ear in one place.
 *
 *   import { auditionPanel } from './audio/audition';
 *   registerDebugPanel(auditionPanel(audio));      // in the ?debug=1 overlay
 *
 * or, on a page of its own:
 *
 *   buildAudition(document.body, audio);
 *
 * The world sliders take control away from the game while "hold these values"
 * is ticked, so they are not overwritten on the next frame.
 */
import { CAPTIONS, CUE_NAMES } from './captions';
import { CHARACTER_IDS } from './characters';
import type { AudioEngine } from './engine';
import { MOTIFS, MOTIF_IDS, motifMidi } from './motifs';
import { voiceFor } from './murmur';
import { averageDensity, instrumentsForNight } from './score';
import { BUS_NAMES, type UpdateParams } from './state';

const SAMPLE_LINES = [
  'Three seats, three people. God is organised tonight.',
  "That's too much. You have smaller?",
  'No.',
  "You said you'd wait for me.",
  'Whose child is this?',
  'Mind the step... it is slippery.',
  'You see your mouth? No fish for you!',
];

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', style = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (style) node.style.cssText = style;
  return node;
}

function section(parent: HTMLElement, title: string): HTMLElement {
  const box = el('div', '', 'margin:6px 0 10px');
  box.append(el('div', title, 'color:#ffb65c;text-transform:uppercase;letter-spacing:.06em;font-size:10px;margin-bottom:3px'));
  parent.append(box);
  return box;
}

function button(parent: HTMLElement, label: string, onClick: () => void, title = ''): HTMLButtonElement {
  const b = el('button', label, 'margin:1px 2px 1px 0;cursor:pointer');
  b.type = 'button';
  if (title) b.title = title;
  b.addEventListener('click', onClick);
  parent.append(b);
  return b;
}

function range(
  parent: HTMLElement,
  label: string,
  min: number,
  max: number,
  step: number,
  value: number,
  onInput: (v: number) => void,
): HTMLInputElement {
  const row = el('label', '', 'display:flex;justify-content:space-between;align-items:center;gap:6px;min-height:18px');
  const name = el('span', label);
  const input = el('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  input.style.width = '100px';
  const out = el('span', value.toFixed(2), 'width:32px;text-align:right');
  input.addEventListener('input', () => {
    out.textContent = Number(input.value).toFixed(2);
    onInput(Number(input.value));
  });
  row.append(name, input, out);
  parent.append(row);
  return input;
}

/** Build the panel inside `root`. Returns a function that refreshes its readouts. */
export function buildAudition(root: HTMLElement, audio: AudioEngine): () => void {
  const unsubscribers: (() => void)[] = [];

  // Start and state.
  const top = section(root, 'Sound');
  const state = el('span', audio.state, 'margin-left:6px;color:#fff');
  button(top, 'start sound', () => void audio.unlock(), 'Browsers need a click before any sound');
  top.append(state);
  const statLine = el('div', '', 'opacity:.8');
  top.append(statLine);
  const mute = el('input');
  mute.type = 'checkbox';
  mute.addEventListener('change', () => audio.setMuted(mute.checked));
  const muteRow = el('label', ' mute');
  muteRow.prepend(mute);
  top.append(muteRow);

  // Captions as they arrive.
  const capBox = section(root, 'Captions (all, newest first)');
  const capLog = el('div', '', 'max-height:70px;overflow:auto;color:#fff');
  capBox.append(capLog);
  unsubscribers.push(
    audio.on(
      'caption',
      (c) => {
        const line = el('div', c.text, c.quiet ? 'opacity:.55' : '');
        capLog.prepend(line);
        while (capLog.childElementCount > 30) capLog.lastElementChild?.remove();
      },
      { all: true },
    ),
  );

  // Volumes.
  const vol = section(root, 'Volumes');
  const volumes = audio.getVolumes();
  for (const bus of BUS_NAMES) range(vol, bus, 0, 1, 0.01, volumes[bus], (v) => audio.setVolume(bus, v));

  // The world.
  const world = section(root, 'World (what update() receives)');
  const held: Partial<UpdateParams> = {};
  const hold = el('input');
  hold.type = 'checkbox';
  const push = (): void => audio.setOverride(hold.checked ? { ...held } : null);
  hold.addEventListener('change', push);
  const holdRow = el('label', ' hold these values (ignore the game)');
  holdRow.prepend(hold);
  world.append(holdRow);
  const p = audio.getParams();
  const shore = { ...p.shoreProximity };
  const set = <K extends keyof UpdateParams>(key: K, value: UpdateParams[K]): void => {
    held[key] = value;
    hold.checked = true;
    push();
  };
  range(world, 'speed m/s', -1.5, 4.2, 0.05, p.speed, (v) => set('speed', v));
  range(world, 'throttle', -0.35, 1, 0.01, p.throttle, (v) => set('throttle', v));
  range(world, 'lean rad', -0.3, 0.3, 0.005, p.lean, (v) => set('lean', v));
  range(world, 'wave scale', 0, 3, 0.05, p.waveScale, (v) => set('waveScale', v));
  range(world, 'rain', 0, 1, 0.01, p.rain, (v) => set('rain', v));
  range(world, 'wind', 0, 1, 0.01, p.wind, (v) => set('wind', v));
  range(world, 'fog depth', 0, 1, 0.01, p.fogDepth, (v) => set('fogDepth', v));
  range(world, 'near old jetty', 0, 1, 0.01, shore.old, (v) => {
    shore.old = v;
    set('shoreProximity', { ...shore });
  });
  range(world, 'near far shore', 0, 1, 0.01, shore.far, (v) => {
    shore.far = v;
    set('shoreProximity', { ...shore });
  });
  const bearing = { old: Math.PI, far: 0 };
  range(world, 'town bearing', -3.14, 3.14, 0.02, bearing.old, (v) => {
    bearing.old = v;
    set('bearing', { ...bearing });
  });
  const nightInfo = el('div', '', 'opacity:.8');
  const showNight = (night: number): void => {
    nightInfo.textContent = `${instrumentsForNight(night).join(', ')}; about ${averageDensity(night, 200).toFixed(1)} notes a bar`;
  };
  range(world, 'night', 1, 12, 1, p.night, (v) => {
    set('night', v);
    showNight(v);
  });
  world.append(nightInfo);
  showNight(p.night);
  const weatherRow = el('div');
  for (const w of ['clear', 'heat-lightning', 'drizzle', 'storm']) button(weatherRow, w, () => set('weather', w));
  world.append(weatherRow);
  const toggles = el('div');
  button(toggles, 'engine on/off', () => audio.cue(audio.getParams().engineOn ? 'engine-stop' : 'engine-start'));
  button(toggles, 'pause', () => audio.setPaused(!audio.getParams().paused));
  let music = true;
  button(toggles, 'score on/off', () => audio.setMusicActive((music = !music)));
  let focus: 'world' | 'radio' = 'world';
  button(toggles, 'radio focus', () => audio.setFocus((focus = focus === 'world' ? 'radio' : 'world')));
  // A slow automatic rock, to hear the creaks.
  let rock: ReturnType<typeof setInterval> | null = null;
  button(toggles, 'rock the boat', () => {
    if (rock !== null) {
      clearInterval(rock);
      rock = null;
      set('lean', 0);
      return;
    }
    const began = performance.now();
    rock = setInterval(() => set('lean', 0.09 * Math.sin(((performance.now() - began) / 1000) * 2.4)), 50);
  });
  world.append(toggles);
  unsubscribers.push(() => {
    if (rock !== null) clearInterval(rock);
  });

  // Cues.
  const cues = section(root, `Cues (${CUE_NAMES.length})`);
  for (const name of CUE_NAMES) button(cues, name, () => audio.cue(name), CAPTIONS[name].caption);

  // Radio.
  const radio = section(root, 'Radio');
  button(radio, 'on', () => audio.radio.on());
  button(radio, 'on, no music', () => {
    audio.radio.off({ caption: false });
    audio.radio.on({ bed: false });
  });
  button(radio, 'off', () => audio.radio.off());
  button(radio, 'static only', () => audio.radio.set('static'));
  button(radio, 'cut (11:58)', () => audio.radio.set('cut'));
  button(radio, 'back on', () => audio.radio.set('on'));
  button(radio, 'jingle', () => audio.radio.jingle());
  button(radio, 'tune', () => audio.radio.tune());
  button(radio, 'Sunny speaks', () => audio.radio.say('Good evening Kelewe, this is Midnight Sunny, keeping you company on the water.'));
  button(radio, 'stranger speaks', () => audio.radio.say('This is the evening bulletin. There is nothing to report.', { host: 'stranger' }));
  button(radio, 'into the fog (8 s)', () => {
    const began = performance.now();
    const timer = setInterval(() => {
      const u = Math.min(1, (performance.now() - began) / 8000);
      set('fogDepth', u);
      if (u >= 1) clearInterval(timer);
    }, 100);
  });
  button(radio, 'out of the fog', () => set('fogDepth', 0));

  // Motifs.
  const motifs = section(root, 'Motifs (click: near, shift-click: far away)');
  button(motifs, 'theme: dauda', () => audio.setTheme('dauda'), 'Plays once, then the score returns to it every 8 bars (night 3 on)');
  button(motifs, 'theme: none', () => audio.setTheme(null));
  motifs.append(el('br'));
  for (const id of MOTIF_IDS) {
    const m = MOTIFS[id];
    const notes = motifMidi(m)
      .map((midi) => `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`)
      .join(' ');
    const b = button(motifs, id, () => undefined, `${m.instrument}: ${notes}\n${m.about}`);
    b.addEventListener('click', (e) => audio.motif(id, { distance: e.shiftKey ? 0.85 : 0, caption: true }));
  }

  // Voices.
  const voices = section(root, 'Voices');
  const text = el('input');
  text.type = 'text';
  text.value = SAMPLE_LINES[0] as string;
  text.style.cssText = 'width:100%;box-sizing:border-box;font:inherit;background:#0b3138;color:#d8e6e4;border:1px solid #16434a';
  // Typing must not steer the boat.
  for (const type of ['keydown', 'keyup', 'keypress'] as const) text.addEventListener(type, (e) => e.stopPropagation());
  voices.append(text);
  const sampleRow = el('div');
  SAMPLE_LINES.forEach((line, i) => button(sampleRow, String(i + 1), () => (text.value = line), line));
  voices.append(sampleRow);
  const lost = el('input');
  lost.type = 'checkbox';
  const lostRow = el('label', ' lost (drowned by spray) ');
  lostRow.prepend(lost);
  const faint = el('input');
  faint.type = 'checkbox';
  const faintRow = el('label', ' faint (further off)');
  faintRow.prepend(faint);
  voices.append(lostRow, faintRow);
  const spoken = el('div', '', 'opacity:.8;word-break:break-all');
  const who = el('div');
  for (const id of [...CHARACTER_IDS, 'papa-ebi', 'zainab']) {
    button(
      who,
      id,
      () => {
        const line = audio.speak(id, text.value, { lost: lost.checked, faint: faint.checked });
        spoken.textContent = `${line.duration.toFixed(2)} s, ${line.source}; a recording would go at ${line.expectedFile}`;
        void line.ready.then((seconds) => {
          spoken.textContent = `${seconds.toFixed(2)} s, ${line.source}; a recording would go at ${line.expectedFile}`;
        });
      },
      voiceFor(id).about,
    );
  }
  voices.append(who, spoken);

  const refresh = (): void => {
    const s = audio.stats();
    state.textContent = s.state;
    statLine.textContent = `${s.voices} voices, ${s.nodes} nodes; layers: ${s.layers.join(', ') || 'none'}; recordings: ${s.recordings}`;
  };
  unsubscribers.push(audio.on('state', refresh));
  refresh();
  // Lets a page that removes the panel stop its timers and listeners.
  (root as HTMLElement & { disposeAudition?: () => void }).disposeAudition = () => {
    for (const off of unsubscribers) off();
    audio.setOverride(null);
  };
  return refresh;
}

/** The panel in the shape the debug overlay expects (see src/debug/overlay.ts). */
export function auditionPanel(audio: AudioEngine): {
  readonly id: string;
  readonly title: string;
  build(body: HTMLElement): void;
  update?(): void;
} {
  let refresh: (() => void) | null = null;
  return {
    id: 'audio',
    title: 'Sound',
    build(body: HTMLElement): void {
      refresh = buildAudition(body, audio);
    },
    update(): void {
      refresh?.();
    },
  };
}
