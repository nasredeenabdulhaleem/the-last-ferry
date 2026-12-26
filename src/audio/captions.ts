/**
 * Every sound cue and its caption, in one table.
 *
 * `cue(name)` plays the sound and emits the caption through `on('caption')`,
 * so a player with the sound off (or who cannot hear) misses nothing that
 * matters to the story. Captions are short, lowercase and in square brackets.
 *
 *  - `quiet: true` marks background detail (a creak, a ripple). These are not
 *    emitted unless the listener asked for them (`captions: 'all'`).
 *  - `minGap` is the shortest time in seconds between two of the same caption,
 *    so a storm does not fill the screen with "[thunder]".
 */
export interface CaptionEntry {
  readonly caption: string;
  readonly quiet?: boolean;
  readonly minGap?: number;
}

export const CAPTIONS = {
  // The boat
  bell: { caption: '[bell]' },
  'bell-twice': { caption: '[bell, twice]' },
  'bell-far': { caption: '[a bell, far across the water]' },
  'engine-start': { caption: '[engine coughs, then starts]' },
  'engine-stop': { caption: '[engine dies away]' },
  'engine-far': { caption: '[a second engine, out in the fog]' },
  'engine-third': { caption: '[a third engine starts, deep in the fog]' },
  bump: { caption: '[the hull knocks against something]', minGap: 4 },
  creak: { caption: '[wood creaks]', quiet: true, minGap: 8 },
  'hull-slap': { caption: '[water slaps the hull]', quiet: true, minGap: 10 },
  seat: { caption: '[somebody sits down]', quiet: true, minGap: 2 },
  'engine-muffle': { caption: '[the engine sounds muffled]', minGap: 10 },
  spray: { caption: '[spray over the bow]', quiet: true, minGap: 4 },

  // Weather and the world
  thunder: { caption: '[thunder, distant]', minGap: 6 },
  'thunder-roll': { caption: '[thunder rolls, closer]', minGap: 6 },
  'wind-gust': { caption: '[wind gusts]', minGap: 12 },
  'rain-start': { caption: '[rain begins]', minGap: 20 },
  storm: { caption: '[rain hammers the canopy]', minGap: 30 },
  'rain-stop': { caption: '[rain eases off]', minGap: 20 },
  'fog-enter': { caption: '[sound goes close and quiet]', minGap: 10 },
  'fog-leave': { caption: '[the night opens out again]', minGap: 10 },
  'gate-groan': { caption: '[metal groans, upstream]', minGap: 4 },
  'gate-breaks': { caption: '[a deep roar, upstream]' },

  // The radio
  'radio-on': { caption: '[radio clicks on]' },
  'radio-off': { caption: '[radio clicks off]' },
  'radio-tune': { caption: '[radio tuning]' },
  'radio-jingle': { caption: '[radio jingle]' },
  'radio-voice': { caption: '[Midnight Sunny, on the radio]', minGap: 20 },
  'radio-stranger': { caption: '[an unfamiliar voice on the radio]', minGap: 20 },
  'radio-breakup': { caption: '[radio breaking up]', minGap: 8 },
  'radio-dies': { caption: '[radio dies]', minGap: 6 },
  'radio-returns': { caption: '[radio crackles back]', minGap: 8 },

  // Whistles
  whistle: { caption: '[a tin whistle]' },
  'whistle-far': { caption: '[a tin whistle, far off]' },
  'whistle-preye': { caption: '[somebody whistles, deep in the fog]' },

  // Small things
  coin: { caption: '[coins]', minGap: 2 },
  banknote: { caption: '[a crisp new banknote]' },
  pencil: { caption: '[pencil on paper]', quiet: true, minGap: 3 },
  footsteps: { caption: '[footsteps on the jetty]', minGap: 3 },
  'footsteps-running': { caption: '[running footsteps on the jetty]', minGap: 3 },
  'paper-tear': { caption: '[a ticket is torn]' },
  'boots-squeak': { caption: '[rubber boots squeak]', minGap: 2 },
  'wet-step': { caption: '[a wet footstep]', minGap: 2 },
  'ice-shift': { caption: '[ice shifts in a cooler]', minGap: 2 },
  locker: { caption: '[a locker bangs shut]' },
  'book-close': { caption: '[the ledger closes]' },
  shutter: { caption: '[a shutter rattles down]' },
  click: { caption: '[click]', quiet: true },
  'glass-tap': { caption: '[something set down on glass]' },
  'phone-lift': { caption: '[a telephone receiver is lifted]' },

  // More of the story's own sounds (each is the story's `# sfx:` id with hyphens)
  'bell-alarm': { caption: '[the bell, rung on and on]' },
  'gate-bell': { caption: '[a bell beaten at the gate]' },
  'boots-knock': { caption: '[boots knock on the wood]', minGap: 2 },
  'boots-squeak-run': { caption: '[running boots, squeaking]' },
  hatch: { caption: '[a hatch pulled shut]' },
  'rope-drop': { caption: '[a rope dropped on the planks]' },
  'knock-shutter': { caption: '[knocking on a metal shutter]' },
  'paper-drop': { caption: '[something small drops on the boards]' },
  'mud-scrape': { caption: '[mud scraped off a shoe]' },
  'shoes-squelch': { caption: '[wet shoes on the steps]' },
  'clock-tick': { caption: '[the clock ticks, once]' },
  'stove-click': { caption: '[a stove knob clicks off]' },
  'gate-tick': { caption: '[the iron ticks underfoot]' },
  'tin-shut': { caption: '[a cash tin snaps shut]' },
  keys: { caption: '[keys]', minGap: 2 },
  'key-scrape': { caption: '[a key turned over in the hand]' },
  'lock-turn': { caption: '[a lock turns]' },
  'chain-off': { caption: '[a chain runs out through iron]' },
  'paper-soft': { caption: '[soft, damp paper]' },
  'plastic-rustle': { caption: '[plastic rustles]' },
  'zip-strain': { caption: '[a zip straining]' },
  'crabs-scratch': { caption: '[scratching inside the cooler]' },
  drip: { caption: '[dripping]', minGap: 4 },
  'water-lap': { caption: '[water laps at the step]', minGap: 4 },
  'water-step': { caption: '[water slaps the step]', minGap: 4 },
  'water-planks': { caption: '[water under the planks]', minGap: 4 },
  'river-press': { caption: '[the river leaning on the gate]' },
  'fuel-pour': { caption: '[fuel glugs into the tank]' },
  'gate-crack': { caption: '[a crack, upstream]' },
  'gate-scrape': { caption: '[a gate scrapes open]' },
  'gate-open': { caption: '[the gate lifts; the river goes through]' },
  'gate-open-far': { caption: '[a long, steady pour, far upstream]' },
  'small-engine': { caption: '[a small engine, coming in]' },
  'bus-start': { caption: '[a bus coughs awake, up the road]' },
  pump: { caption: '[a pump thudding]', minGap: 6 },
  'pump-far': { caption: '[a pump thudding, far off]', minGap: 6 },
  'generator-start': { caption: '[a generator starts, up the bank]' },
  'fire-far': { caption: '[shouting and fire, up the bank]' },
  'frying-far': { caption: '[oil hissing in a pan]' },
  'lamp-out': { caption: '[the lamp goes out]' },
  'radio-hiss': { caption: '[a radio hissing between stations]' },
  'dog-far': { caption: '[a dog, far off]' },
  'dog-sigh': { caption: '[a dog sighs]', quiet: true },
  'newborn-far': { caption: '[a newborn cries, once, far behind]' },
  'phone-shout': { caption: '[shouting down a telephone]' },
  'ifeoma-hum': { caption: '[a woman humming, very low]' },
  'kunle-hum-breaks': { caption: '[a hummed tune that breaks off]' },
  'risi-singing-far': { caption: '[singing, up the bank]' },
  'whistling-far': { caption: '[somebody whistling, up the bank]' },
  'preye-tune-five': { caption: '[five whistled notes of an old tune]' },
  'preye-tune-sixth': { caption: '[the sixth note, whistled]' },
  'phone-ring': { caption: '[a telephone rings]' },
  'tin-whistle-five': { caption: '[a tin whistle: five notes, nearly right]' },

  // The far shore
  'party-far': { caption: '[music and voices, far across the water]', minGap: 10 },
  'party-near': { caption: '[a party, close by]', minGap: 10 },
  'applause-far': { caption: '[applause, far off]', minGap: 6 },
  'pa-voice': { caption: '[a voice on a loudspeaker, far off]', minGap: 6 },

  // The interface
  'ui-tick': { caption: '[tick]', quiet: true },
  'ui-mark': { caption: '[a mark in the ledger]', quiet: true },
} as const satisfies Record<string, CaptionEntry>;

export type CueName = keyof typeof CAPTIONS;

export const CUE_NAMES = Object.keys(CAPTIONS) as CueName[];

export function isCueName(name: string): name is CueName {
  return Object.prototype.hasOwnProperty.call(CAPTIONS, name);
}

export function captionFor(name: CueName): CaptionEntry {
  return CAPTIONS[name];
}

/** What a caption listener receives. */
export interface CaptionEvent {
  /** The cue name, or `motif:<id>` for a character's tune. */
  readonly cue: string;
  /** The text to show, for example "[bell]". */
  readonly text: string;
  /** Background detail, only sent to listeners that asked for all captions. */
  readonly quiet: boolean;
  /** A sensible time to keep it on screen, in seconds. */
  readonly duration: number;
}

/**
 * Decides whether a caption may be shown now. Keeps the last time each cue was
 * captioned, so repeating sounds do not repeat their caption too often.
 */
export class CaptionGate {
  private readonly last = new Map<string, number>();

  /** `now` in seconds on any steady clock. Returns true if the caption should be emitted. */
  allow(cue: string, now: number, minGap = 0): boolean {
    const before = this.last.get(cue);
    if (before !== undefined && now - before < minGap) return false;
    this.last.set(cue, now);
    return true;
  }

  reset(): void {
    this.last.clear();
  }
}
