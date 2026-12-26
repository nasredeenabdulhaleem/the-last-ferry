/**
 * How a line of dialogue gets its id. The id names the recording that can
 * replace the murmur for that line (see assets/audio/voices/README.md).
 *
 * This file has no imports and no TypeScript-only syntax beyond type
 * annotations, so Node can also run it directly (see __tools__/line-id.mjs).
 *
 * Rule, in order:
 *
 *  1. If the line carries an ink tag `# id:<something>`, the id is that
 *     something, made safe for a file name: lowercase, every run of characters
 *     other than a-z and 0-9 becomes one hyphen, hyphens trimmed from the ends.
 *        `# id: N1 Girl / Wait for me`  ->  `n1-girl-wait-for-me`
 *
 *  2. Otherwise the id is `h-` followed by eight hexadecimal digits: the
 *     32-bit FNV-1a hash of the normalised text. Normalised means: Unicode
 *     NFKD, accents removed, lowercase, apostrophes removed, every run of
 *     characters other than a-z and 0-9 becomes one space, trimmed. So
 *     changing punctuation, capitals or spacing keeps the id, and changing a
 *     word changes it.
 *        `You said you'd wait for me.`  ->  text `you said youd wait for me`
 */

/** Text as it is hashed. */
export function normalizeLineText(text: string): string {
  return String(text)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2018\u2019\u02bc]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Make a tag value safe as a file name. Empty if nothing usable is left. */
export function slugifyId(value: string): string {
  return String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** 32-bit FNV-1a over the UTF-8 bytes of an ASCII string. */
function fnv1aAscii(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i) & 0xff;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The id from the text alone: `h-` and eight hex digits. */
export function hashLineId(text: string): string {
  return 'h-' + fnv1aAscii(normalizeLineText(text)).toString(16).padStart(8, '0');
}

/** The id from ink tags, or null if no usable `id:` tag is present. */
export function lineIdFromTags(tags: readonly string[] | null | undefined): string | null {
  if (!tags) return null;
  for (const tag of tags) {
    const m = /^\s*#?\s*id\s*:\s*(.+)$/i.exec(String(tag));
    if (!m) continue;
    const slug = slugifyId(m[1] as string);
    if (slug) return slug;
  }
  return null;
}

/** The id of a line: its `id:` tag if it has one, otherwise the hash of its text. */
export function voiceLineId(text: string, tags?: readonly string[] | null): string {
  return lineIdFromTags(tags) ?? hashLineId(text);
}
