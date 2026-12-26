/**
 * People ids. The numbers are the CONST values in story/state.ink section 3;
 * people.test.ts fails if the two drift apart.
 */
export const PEOPLE: readonly { n: number; id: string; name: string; prefix: string }[] = [
  { n: 1, id: 'risi', name: 'Mama Risi', prefix: 'MAMA RISI' },
  { n: 2, id: 'dauda', name: 'Dauda', prefix: 'DAUDA' },
  { n: 3, id: 'girl', name: 'The child', prefix: 'GIRL' },
  { n: 4, id: 'nengi', name: 'Nengi', prefix: 'NENGI' },
  { n: 5, id: 'kunle', name: 'Kunle', prefix: 'KUNLE' },
  { n: 6, id: 'kunle2', name: 'Kunle', prefix: '' },
  { n: 7, id: 'ifeoma', name: 'Ifeoma', prefix: 'IFEOMA' },
  { n: 8, id: 'ese', name: 'Nurse Ese', prefix: 'ESE' },
  { n: 9, id: 'boma', name: 'Boma', prefix: 'BOMA' },
  { n: 10, id: 'halima', name: 'Halima', prefix: 'HALIMA' },
  { n: 11, id: 'halima2', name: 'Halima', prefix: 'OTHER HALIMA' },
  { n: 12, id: 'sunny', name: 'Midnight Sunny', prefix: 'SUNNY' },
  { n: 13, id: 'wariso', name: 'Mr Wariso', prefix: 'WARISO' },
  { n: 14, id: 'blessing', name: 'Blessing', prefix: 'BLESSING' },
  { n: 15, id: 'blessing2', name: 'Blessing', prefix: '' },
  { n: 16, id: 'tari2', name: 'Tari', prefix: 'OTHER TARI' },
  { n: 17, id: 'ebi', name: 'Papa Ebi', prefix: 'PAPA EBI' },
  { n: 18, id: 'zainab', name: 'Zainab', prefix: 'ZAINAB' },
  { n: 19, id: 'felix', name: 'Felix', prefix: 'FELIX' },
  { n: 20, id: 'tonye', name: 'Tonye', prefix: 'TONYE' },
];

/** Speakers who are not in the seat table. */
const EXTRA_SPEAKERS: Readonly<Record<string, { id: string; name: string }>> = {
  TARI: { id: 'tari', name: 'Tari' },
  ANNOUNCER: { id: 'announcer', name: 'Announcer' },
};

export function personIdOf(n: number): string | null {
  return PEOPLE.find((p) => p.n === n)?.id ?? null;
}

export function personName(id: string): string {
  if (id === 'tari') return 'Tari';
  return PEOPLE.find((p) => p.id === id)?.name ?? id.charAt(0).toUpperCase() + id.slice(1);
}

/** `MAMA RISI` -> { id: 'risi', name: 'Mama Risi' }. Unknown prefixes get a tidy name and a slug id. */
export function speakerOf(prefix: string): { id: string; name: string } {
  const extra = EXTRA_SPEAKERS[prefix];
  if (extra) return extra;
  const p = PEOPLE.find((x) => x.prefix === prefix);
  if (p) return { id: p.id, name: p.name };
  const name = prefix
    .toLowerCase()
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  return { id: prefix.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name };
}

/** Titles from the bible, used when a night's file cannot say its own (a save label, the replay list). */
export const NIGHT_TITLES: readonly string[] = [
  'Exact Change',
  'Smoke',
  'The Wrong Suit',
  'Yellow Boots',
  'Gate Nine',
  'The Same Woman',
  'Dead Air',
  'The Man Who Owned the Far Shore',
  'What You Told Me Not to Say',
  'Full Boat',
  'The Third Seat',
  'Nobody from Tomorrow',
];
export const TOTAL_NIGHTS = 12;
/** The true last scene is kept as "night 13" (state.ink: night = 13; file epilogue.ink). */
export const EPILOGUE = 13;

export function nightTitle(night: number): string {
  if (night === EPILOGUE) return 'Exact Change';
  return NIGHT_TITLES[night - 1] ?? '';
}

/** What a night is called on screen: "Night 4", or for the epilogue "One year later". */
export function nightName(night: number): string {
  return night === EPILOGUE ? 'One year later' : `Night ${night}`;
}

/** Names of ledger objects, for the objects page. */
export const ITEM_NAMES: Readonly<Record<string, string>> = {
  banknote: 'A new banknote',
  old_page: 'A loose page',
  burned_key: 'A burned key',
  letter: 'A letter',
  coins: 'Small coins',
  photos: 'Photographs',
  gate_log: 'A page of the gate log',
  old_ledger: 'The old ledger',
  ticket: 'A ticket',
  report: 'A copy of a report',
  sunny_note: 'A note of times',
  transmitter: 'A small transmitter',
  watch: 'A watch',
  recording: 'A recording',
  cap: 'A cap',
  wristband: 'A clinic wristband',
};

export function itemName(id: string): string {
  return ITEM_NAMES[id] ?? id.replace(/_/g, ' ');
}
