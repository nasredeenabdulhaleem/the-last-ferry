/**
 * Who can speak or have a tune. Ids are lowercase with hyphens; they are also
 * the folder names under assets/audio/voices/.
 */
export const CHARACTER_IDS = [
  'tari',
  'nengi',
  'boma',
  'halima',
  'dauda',
  'mama-risi',
  'kunle',
  'ifeoma',
  'sunny',
  'ese',
  'wariso',
  'blessing',
  'girl',
  'preye',
  'stranger',
] as const;

export type CharacterId = (typeof CHARACTER_IDS)[number];

/** Other spellings the story or UI might use, squeezed to letters only. */
const ALIASES: Readonly<Record<string, CharacterId>> = {
  mamarisi: 'mama-risi',
  mama: 'mama-risi',
  risi: 'mama-risi',
  midnightsunny: 'sunny',
  nurseese: 'ese',
  nurse: 'ese',
  mrwariso: 'wariso',
  captainpreye: 'preye',
  captain: 'preye',
  father: 'preye',
  hoodedgirl: 'girl',
  thegirl: 'girl',
  halimasani: 'halima',
  inspector: 'halima',
  player: 'tari',
  othertari: 'tari',
  otherhalima: 'halima',
  thechild: 'girl',
  child: 'girl',
  radiostranger: 'stranger',
  announcer: 'stranger',
};

/**
 * Turn any reasonable spelling ("MAMA RISI", "mama_risi", "risi", "Midnight
 * Sunny", "halima2") into a character id. Unknown names become 'stranger'.
 */
export function resolveCharacter(name: string): CharacterId {
  const key = speakerKey(name);
  return (CHARACTER_IDS as readonly string[]).includes(key) ? (key as CharacterId) : 'stranger';
}

/**
 * The key a speaker is filed under: a character id when the name is one of
 * the main cast (in any spelling, including the story's ids such as `risi`,
 * `halima2`, `announcer`), otherwise the name itself as a lowercase slug
 * (`Papa Ebi` -> `papa-ebi`, `zainab` -> `zainab`). Minor characters get a
 * voice of their own from this key (murmur.ts) and can have recordings in a
 * folder of this name.
 */
export function speakerKey(name: string): string {
  const squeezed = String(name).toLowerCase().replace(/[^a-z]/g, '');
  for (const id of CHARACTER_IDS) {
    if (id.replace(/-/g, '') === squeezed) return id;
  }
  const alias = ALIASES[squeezed];
  if (alias) return alias;
  const slug = String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'stranger';
}
