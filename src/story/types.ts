/** The typed shape of what the ink story says. See story/README.md: this file mirrors that contract. */

export const PHASES = ['recap', 'jetty', 'boarding', 'crossing', 'fog', 'shore', 'dawn', 'lastbeat'] as const;
export type Phase = (typeof PHASES)[number];
export function isPhase(v: string): v is Phase {
  return (PHASES as readonly string[]).includes(v);
}

export const DO_ACTIONS = ['cast_off', 'enter_fog', 'leave_fog', 'dock', 'open_ledger', 'close_ledger'] as const;
export type DoAction = (typeof DO_ACTIONS)[number];

export type LineKind = 'speech' | 'dir' | 'ledger' | 'sound' | 'title';
export type RadioSet = 'on' | 'cut' | 'static' | 'off';

/** A cue for the picture or the sound: free vocabulary, invented by the writers. */
export interface ActCue {
  /** Who does it, e.g. `girl`. */
  who: string;
  action: string;
}
export interface LookCue {
  /** Who looks. `tari` is the player's own eye. */
  who: string;
  /** A person (`dauda`), a part (`girl.boots`) or a thing (`ledger`). */
  target: string;
}

/** Every tag a line can carry, parsed. Unknown tags are kept in `unknown`, never thrown away silently. */
export interface LineTags {
  phase: Phase | null;
  /** Save point: the knot or knot.stitch this line heads. */
  save: string | null;
  /** 0 Old Jetty .. about 70 the fog .. 100 the Far Shore. */
  route: number | null;
  /** "2358" style. */
  clock: string | null;
  /** `jetty_wide`, or `close:dauda` (kept as written, with the colon). */
  cam: string | null;
  act: ActCue[];
  look: LookCue[];
  sfx: string[];
  /** A person's phrase, `none` to clear, or null when the line has no music tag. */
  music: string | null;
  /** The line is heard through the radio. */
  radio: boolean;
  /** The set itself changes. */
  radioSet: RadioSet | null;
  fare: string | null;
  clue: string | null;
  item: string | null;
  drop: string | null;
  /** Handwriting of a LEDGER line. Tari's unless tagged. */
  hand: 'tari' | 'preye';
  show: string[];
  hide: string[];
  do: DoAction[];
  /** Seconds of silence to hold after the line: 0, 1.5 or 3. */
  beat: number;
  losable: boolean;
  card: 'night' | 'next' | null;
  /** `# id:<x>` names a voice recording (see src/audio/lineId.ts). */
  id: string | null;
  unknown: string[];
}

export interface StoryLine {
  kind: LineKind;
  /** The prefix as written: `MAMA RISI`, `DIR`, `LEDGER`... Empty if the line had none. */
  prefix: string;
  /** For speech: the name to show, e.g. `Mama Risi`. Otherwise ''. */
  speaker: string;
  /** For speech: the lower-case person id used in tags, e.g. `risi`. Otherwise ''. */
  speakerId: string;
  /** The words, without the prefix. */
  text: string;
  tags: LineTags;
  /** The raw tags as ink gave them. */
  rawTags: string[];
  /** True when the ride was rough and the line was `# losable`: show the name and a dash. */
  lost: boolean;
}

export type ChoiceKind = 'reply' | 'silence' | 'hotspot' | 'seat' | 'unseat' | 'mark' | 'dawn' | 'ask' | 'go';

export interface StoryChoice {
  /** Index to hand back to ink. */
  index: number;
  kind: ChoiceKind;
  /** The id after the colon (`risi`, `none`, `keep`...). '' for replies and silence. */
  id: string;
  /** The label, without brackets. */
  label: string;
  rawTags: string[];
}

/** How a whole set of choices should be presented. */
export type ChoiceSetKind = 'replies' | 'hotspots' | 'marks' | 'dawn' | 'actions';

export type StoryStep =
  | { type: 'line'; line: StoryLine }
  | { type: 'choices'; choices: StoryChoice[]; setKind: ChoiceSetKind }
  | { type: 'end' };

export type StoryValue = number | boolean | string;
export type StoryGlobals = Record<string, StoryValue>;

/** One thing written in the ledger. The save keeps the whole list for the whole game. */
export interface LedgerEntry {
  night: number;
  /** `fare`, `clue`, `item` (an object arrived), `drop` (it left) or `note` (a LEDGER line with no id). */
  kind: 'fare' | 'clue' | 'item' | 'drop' | 'note';
  /** The tag id, or '' for a note. */
  id: string;
  text: string;
  hand: 'tari' | 'preye';
}
