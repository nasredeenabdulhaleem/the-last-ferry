/** Turns ink text and tags into typed lines and choices. Pure: no ink, no DOM. */
import { speakerOf } from './people';
import {
  DO_ACTIONS,
  isPhase,
  type ChoiceKind,
  type ChoiceSetKind,
  type DoAction,
  type LineKind,
  type LineTags,
  type RadioSet,
  type StoryChoice,
  type StoryLine,
} from './types';

const KIND_PREFIX: Readonly<Record<string, LineKind>> = { DIR: 'dir', LEDGER: 'ledger', SOUND: 'sound', TITLE: 'title' };
const PREFIX = /^([A-Z][A-Z ]*[A-Z]):\s*(.*)$/s;

export function emptyTags(): LineTags {
  return {
    phase: null, save: null, route: null, clock: null, cam: null, act: [], look: [], sfx: [], music: null,
    radio: false, radioSet: null, fare: null, clue: null, item: null, drop: null, hand: 'tari',
    show: [], hide: [], do: [], beat: 0, losable: false, card: null, id: null, unknown: [],
  };
}

const clean = (tag: string): string => tag.trim().replace(/^#\s*/, '');

export function parseTags(raw: readonly string[] | null | undefined): LineTags {
  const t = emptyTags();
  for (const r of raw ?? []) {
    const tag = clean(r);
    if (!tag) continue;
    const colon = tag.indexOf(':');
    const key = (colon < 0 ? tag : tag.slice(0, colon)).trim().toLowerCase();
    const rest = colon < 0 ? '' : tag.slice(colon + 1).trim();
    const args = rest === '' ? [] : rest.split(':').map((a) => a.trim());
    const a0 = args[0] ?? '';
    switch (key) {
      case 'phase':
        if (isPhase(a0)) t.phase = a0;
        else t.unknown.push(tag);
        break;
      case 'save':
        if (a0) t.save = a0;
        break;
      case 'route': {
        const n = Number(a0);
        if (a0 !== '' && Number.isFinite(n)) t.route = Math.min(100, Math.max(0, n));
        else t.unknown.push(tag);
        break;
      }
      case 'clock':
        if (/^\d{4}$/.test(a0)) t.clock = a0;
        else t.unknown.push(tag);
        break;
      case 'cam':
        if (rest) t.cam = args.join(':');
        break;
      case 'act':
        if (args.length >= 2) t.act.push({ who: a0, action: args.slice(1).join(':') });
        else t.unknown.push(tag);
        break;
      case 'look':
        if (args.length >= 2) t.look.push({ who: a0, target: args.slice(1).join(':') });
        else t.unknown.push(tag);
        break;
      case 'sfx':
        if (a0) t.sfx.push(a0);
        break;
      case 'music':
        if (a0) t.music = a0;
        break;
      case 'radio':
        if (!a0) t.radio = true;
        else if (a0 === 'on' || a0 === 'cut' || a0 === 'static' || a0 === 'off') t.radioSet = a0 as RadioSet;
        else t.unknown.push(tag);
        break;
      case 'fare':
        t.fare = a0 || null;
        break;
      case 'clue':
        t.clue = a0 || null;
        break;
      case 'item':
        t.item = a0 || null;
        break;
      case 'drop':
        t.drop = a0 || null;
        break;
      case 'hand':
        t.hand = a0 === 'preye' ? 'preye' : 'tari';
        break;
      case 'show':
        if (a0) t.show.push(a0);
        break;
      case 'hide':
        if (a0) t.hide.push(a0);
        break;
      case 'do':
        if ((DO_ACTIONS as readonly string[]).includes(a0)) t.do.push(a0 as DoAction);
        else t.unknown.push(tag);
        break;
      case 'beat':
        t.beat = Math.max(t.beat, a0 === 'long' ? 3 : 1.5);
        break;
      case 'losable':
        t.losable = true;
        break;
      case 'card':
        if (a0 === 'night' || a0 === 'next') t.card = a0;
        else t.unknown.push(tag);
        break;
      case 'id':
        t.id = rest || null;
        break;
      default:
        t.unknown.push(tag);
    }
  }
  return t;
}

/** One line of ink output with its tags. Returns null for a line with no text (nothing to show). */
export function parseLine(text: string, rawTags: readonly string[] | null | undefined): StoryLine | null {
  const body = text.trim();
  if (!body) return null;
  const tags = parseTags(rawTags);
  const raw = (rawTags ?? []).map(clean);
  const m = PREFIX.exec(body);
  if (!m) {
    // No prefix: treat as a stage direction so it is never spoken by nobody.
    return { kind: 'dir', prefix: '', speaker: '', speakerId: '', text: body, tags, rawTags: raw, lost: false };
  }
  const prefix = m[1] as string;
  const words = (m[2] as string).trim();
  const kind = KIND_PREFIX[prefix];
  if (kind) return { kind, prefix, speaker: '', speakerId: '', text: words, tags, rawTags: raw, lost: false };
  const who = speakerOf(prefix);
  return { kind: 'speech', prefix, speaker: who.name, speakerId: who.id, text: words, tags, rawTags: raw, lost: false };
}

const CHOICE_KINDS: readonly ChoiceKind[] = ['silence', 'hotspot', 'seat', 'unseat', 'mark', 'dawn', 'ask', 'go'];

export function parseChoice(index: number, text: string, rawTags: readonly string[] | null | undefined): StoryChoice {
  const raw = (rawTags ?? []).map(clean).filter(Boolean);
  let kind: ChoiceKind = 'reply';
  let id = '';
  for (const tag of raw) {
    const colon = tag.indexOf(':');
    const key = (colon < 0 ? tag : tag.slice(0, colon)).trim().toLowerCase();
    if ((CHOICE_KINDS as readonly string[]).includes(key)) {
      kind = key as ChoiceKind;
      id = colon < 0 ? '' : tag.slice(colon + 1).trim();
      break;
    }
  }
  // inkjs keeps a trailing "# tag" out of the text, but be safe if a label still carries one.
  const label = text.replace(/\s+#\s*[a-z_]+(?::[^\s#]+)?\s*$/i, '').trim();
  return { index, kind, id, label, rawTags: raw };
}

/** How a set should be shown. Replies and silence go together; the README never mixes them with world choices. */
export function choiceSetKind(choices: readonly StoryChoice[]): ChoiceSetKind {
  if (choices.some((c) => c.kind === 'mark')) return 'marks';
  if (choices.some((c) => c.kind === 'dawn')) return 'dawn';
  if (choices.some((c) => c.kind === 'hotspot')) return 'hotspots';
  if (choices.every((c) => c.kind === 'reply' || c.kind === 'silence')) return 'replies';
  return 'actions';
}

/** "2358" -> "11:58 pm". */
export function formatClock(clock: string): string {
  const h = Number(clock.slice(0, 2));
  const m = clock.slice(2);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}
