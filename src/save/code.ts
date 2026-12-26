// The export format, shared by codes and .ferry files.
//
//   container bytes
//     0-1   "LF"
//     2     container version (1)
//     3     flags: bit 0 = body is raw DEFLATE (else stored as is)
//     4-7   length of the JSON text in bytes, big endian
//     8-11  length of the body in bytes, big endian
//     12..  body: UTF-8 JSON of a SaveBundle
//     last 4 bytes: CRC-32 of everything before them
//
//   a .ferry file is those bytes.
//   a LONG code is "FERRY" + "1" + Crockford base32 of those bytes, written in
//   groups of five: FERRY1-ABCDE-FGHJK-... It carries the whole save and
//   runs to thousands of characters.
//   a SHORT code is "FERRY" + "2" + base32 of the much smaller bytes that
//   short.ts makes: a few hundred characters, continuing from the start of
//   the current scene. It is what the game hands out by default.
//
// Reading tolerates lower case, spaces, line breaks, dashes, and the usual
// look-alikes (O for 0, I and L for 1). Everything decoded is checked by
// validate.ts before any of it is used; nothing in it is ever run.
import { crc32 } from './crc';
import { InflateError, deflateRaw, inflateRaw } from './deflate';
import { migrateToCurrent } from './migrate';
import { describe, fail, ok } from './result';
import type { StoryContract } from './migrate';
import { SHORT_VERSION, decodeShortBytes, encodeShortBytes, shortExpectedLength } from './short';
import { LIMITS, type NightCheckpoint, type Result, type SaveBundle, type SaveGame } from './types';
import { bundleShape } from './validate';

export const CODE_PREFIX = 'FERRY';
export const CONTAINER_VERSION = 1;
export const FILE_EXTENSION = '.ferry';
export const FILE_MIME = 'application/octet-stream';

const HEADER = 12;
const TRAILER = 4;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DECODE = /* @__PURE__ */ (() => {
  const map = new Map<string, number>();
  for (let i = 0; i < ALPHABET.length; i++) map.set(ALPHABET[i]!, i);
  map.set('O', 0);
  map.set('I', 1);
  map.set('L', 1);
  return map;
})();

export function base32Encode(bytes: Uint8Array): string {
  let out = '';
  let acc = 0;
  let n = 0;
  for (let i = 0; i < bytes.length; i++) {
    acc = (acc << 8) | bytes[i]!;
    n += 8;
    while (n >= 5) {
      out += ALPHABET[(acc >>> (n - 5)) & 31];
      n -= 5;
    }
    acc &= (1 << n) - 1;
  }
  if (n > 0) out += ALPHABET[(acc << (5 - n)) & 31];
  return out;
}

/** Decodes cleaned, upper-case text. null when a character or the ending is not valid. */
export function base32Decode(text: string, strict = true): Uint8Array | null {
  const out = new Uint8Array(Math.floor((text.length * 5) / 8));
  let acc = 0;
  let n = 0;
  let o = 0;
  for (let i = 0; i < text.length; i++) {
    const v = DECODE.get(text[i]!);
    if (v === undefined) return null;
    acc = (acc << 5) | v;
    n += 5;
    if (n >= 8) {
      out[o++] = (acc >>> (n - 8)) & 0xff;
      n -= 8;
    }
    acc &= (1 << n) - 1;
  }
  // Left-over bits must be padding: fewer than five, and zero.
  if (strict && (n >= 5 || acc !== 0)) return null;
  return out.subarray(0, o);
}

function u32(bytes: Uint8Array, at: number): number {
  return ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;
}

function putU32(bytes: Uint8Array, at: number, value: number): void {
  bytes[at] = value >>> 24;
  bytes[at + 1] = (value >>> 16) & 0xff;
  bytes[at + 2] = (value >>> 8) & 0xff;
  bytes[at + 3] = value & 0xff;
}

export interface EncodeOptions {
  /** false forces the built-in compressor (used by tests and old browsers). */
  native?: boolean;
}

export interface CodeOptions extends EncodeOptions {
  /**
   * The story's schema and defaults. With it, the code is the SHORT one
   * (FERRY2, a few hundred characters, continues from the start of the current
   * scene). Without it, or when the save cannot be said exactly in the short
   * form, the code is the long one (FERRY1, the whole save).
   */
  story?: StoryContract | null;
  /** 'full' asks for the long code even when a short one could be made. */
  format?: 'short' | 'full';
}

/** Packs a bundle into container bytes (the content of a .ferry file). */
export async function encodeContainer(bundle: SaveBundle, options: EncodeOptions = {}): Promise<Uint8Array> {
  const raw = new TextEncoder().encode(JSON.stringify(bundle));
  const packed = await deflateRaw(raw, options);
  const compressed = packed.length < raw.length;
  const body = compressed ? packed : raw;
  const out = new Uint8Array(HEADER + body.length + TRAILER);
  out[0] = 0x4c;
  out[1] = 0x46;
  out[2] = CONTAINER_VERSION;
  out[3] = compressed ? 1 : 0;
  putU32(out, 4, raw.length);
  putU32(out, 8, body.length);
  out.set(body, HEADER);
  putU32(out, HEADER + body.length, crc32(out, 0, HEADER + body.length));
  return out;
}

/** Unpacks and fully checks container bytes. Never throws. */
export function decodeContainer(bytes: Uint8Array): Result<SaveBundle> {
  try {
    if (bytes.length >= 2 && (bytes[0] !== 0x4c || bytes[1] !== 0x46)) return fail('code-malformed', 'wrong first bytes');
    if (bytes.length < HEADER) return fail('code-truncated', 'shorter than the header');
    if (bytes[2] !== CONTAINER_VERSION) return fail(bytes[2]! > CONTAINER_VERSION ? 'code-version' : 'code-malformed', `container version ${bytes[2]}`);
    const flags = bytes[3]!;
    const rawLen = u32(bytes, 4);
    const bodyLen = u32(bytes, 8);
    const total = HEADER + bodyLen + TRAILER;
    if (bodyLen > LIMITS.fileBytes || rawLen > LIMITS.importBytes) {
      // A damaged length field looks like this too; the checksum cannot be checked without the length.
      return fail(bytes.length < 1024 ? 'code-checksum' : 'too-large', 'length field out of range');
    }
    if (bytes.length < total) return fail('code-truncated', `have ${bytes.length} of ${total} bytes`);
    if (bytes.length > total) return fail('code-checksum', 'extra bytes after the end');
    if (crc32(bytes, 0, total - TRAILER) !== u32(bytes, total - TRAILER)) return fail('code-checksum', 'checksum does not match');
    if ((flags & ~1) !== 0) return fail('code-version', 'unknown flags');
    const body = bytes.subarray(HEADER, HEADER + bodyLen);
    let raw: Uint8Array;
    if (flags & 1) {
      try {
        raw = inflateRaw(body, rawLen);
      } catch (e) {
        if (e instanceof InflateError) return fail(e.reason === 'too-large' ? 'too-large' : 'corrupt', e.message);
        return fail('corrupt', describe(e));
      }
    } else {
      raw = body;
    }
    if (raw.length !== rawLen) return fail('corrupt', 'length does not match');
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    } catch (e) {
      return fail('corrupt', describe(e));
    }
    return readBundle(parsed);
  } catch (e) {
    return fail('corrupt', describe(e));
  }
}

/** Checks a parsed bundle and upgrades every save in it to the current version. */
export function readBundle(parsed: unknown): Result<SaveBundle> {
  const shape = bundleShape(parsed);
  if (!shape.ok) return shape;
  const lines: SaveBundle['lines'] = [];
  const seen = new Set<string>();
  for (const line of shape.value) {
    const save = migrateToCurrent(line.save);
    if (!save.ok) return save;
    if (seen.has(save.value.id)) return fail('invalid', 'the same line twice');
    seen.add(save.value.id);
    const checkpoints: NightCheckpoint[] = [];
    const nights = new Set<number>();
    for (const cp of line.checkpoints) {
      const cpSave = migrateToCurrent(cp.save);
      if (!cpSave.ok) return cpSave;
      if (nights.has(cp.night) || cpSave.value.night !== cp.night) return fail('invalid', 'checkpoint does not match its night');
      nights.add(cp.night);
      checkpoints.push({ night: cp.night, save: cpSave.value });
    }
    lines.push({ save: save.value, checkpoints });
  }
  return ok({ lines });
}

/** Lays a code out for people: FERRY1-XXXXX-XXXXX, eight groups to a line. */
export function formatCode(bytes: Uint8Array, version: number = CONTAINER_VERSION): string {
  const text = base32Encode(bytes);
  const groups: string[] = [];
  for (let i = 0; i < text.length; i += 5) groups.push(text.slice(i, i + 5));
  let out = `${CODE_PREFIX}${version}`;
  for (let i = 0; i < groups.length; i++) out += (i > 0 && i % 8 === 0 ? '\n' : '-') + groups[i];
  return out;
}

/** Turns a pasted LONG code (FERRY1) back into container bytes. */
export function parseCode(text: unknown): Result<Uint8Array> {
  const r = parseAnyCode(text, [CONTAINER_VERSION]);
  return r.ok ? ok(r.value.bytes) : r;
}

/** Turns pasted text, long or short, back into bytes, and says which kind it is. */
export function parseAnyCode(text: unknown, versions: readonly number[] = [CONTAINER_VERSION, SHORT_VERSION]): Result<{ version: number; bytes: Uint8Array }> {
  if (typeof text !== 'string') return fail('code-malformed', 'not text');
  if (text.length > LIMITS.codeChars) return fail('too-large', 'pasted text too long');
  const clean = text.replace(/[\s\-_.,:;"'`\u200b\u00a0]+/g, '').toUpperCase();
  if (clean.length === 0) return fail('code-empty');
  if (!clean.startsWith(CODE_PREFIX)) {
    return fail(CODE_PREFIX.startsWith(clean) ? 'code-truncated' : 'code-malformed', 'does not start with FERRY');
  }
  const version = clean[CODE_PREFIX.length];
  if (version === undefined) return fail('code-truncated', 'nothing after FERRY');
  if (!versions.some((v) => String(v) === version)) {
    return fail(/^[2-9A-Z]$/.test(version) ? 'code-version' : 'code-malformed', `code version ${version}`);
  }
  const short = version === String(SHORT_VERSION);
  const body = clean.slice(CODE_PREFIX.length + 1);
  if (/[^0-9A-Z]/.test(body) || body.includes('U')) return fail('code-malformed', 'a character that codes never use');
  const bytes = base32Decode(body);
  if (!bytes) {
    // The ending does not line up with whole bytes. If the code is also
    // shorter than it says it is, it was cut off; otherwise it was changed.
    const partial = base32Decode(body, false) ?? new Uint8Array(0);
    const total = short ? shortExpectedLength(partial) : partial.length >= HEADER ? HEADER + u32(partial, 8) + TRAILER : Infinity;
    return fail(partial.length < total ? 'code-truncated' : 'code-checksum', 'bad ending');
  }
  return ok({ version: Number(version), bytes });
}

/** A bundle of one line with no checkpoints and no picture: what a code carries. */
export function codeBundle(save: SaveGame): SaveBundle {
  return { lines: [{ save: { ...save, thumbnail: null }, checkpoints: [] }] };
}

/**
 * Makes the text code for one save. Works without any storage.
 * With `options.story` it is the short code; see `CodeOptions`.
 */
export async function encodeSaveCode(save: SaveGame, options: CodeOptions = {}): Promise<string> {
  if (options.story && options.format !== 'full') {
    const short = encodeShortBytes(save, options.story);
    if (short) return formatCode(short.bytes, SHORT_VERSION);
  }
  return formatCode(await encodeContainer(codeBundle(save), options));
}

/**
 * Reads a pasted code, long or short. Never throws; every failure is a typed,
 * friendly error. A short code can only be read with the story's schema and
 * defaults (`story`); `now` dates the save a short code turns into.
 */
export function decodeSaveCode(text: unknown, story?: StoryContract | null, now?: number): Result<SaveBundle> {
  const parsed = parseAnyCode(text);
  if (!parsed.ok) return parsed;
  if (parsed.value.version === SHORT_VERSION) {
    const save = decodeShortBytes(parsed.value.bytes, story, now);
    return save.ok ? ok({ lines: [{ save: save.value, checkpoints: [] }] }) : save;
  }
  return decodeContainer(parsed.value.bytes);
}

export interface FerryFile {
  blob: Blob;
  filename: string;
}

export async function encodeSaveFile(bundle: SaveBundle, filename: string, options: EncodeOptions = {}): Promise<FerryFile> {
  const bytes = await encodeContainer(bundle, options);
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return { blob: new Blob([copy], { type: FILE_MIME }), filename };
}

/** Reads a .ferry file (or a text file holding a code). Never throws or rejects. */
export async function decodeSaveFile(file: unknown, story?: StoryContract | null, now?: number): Promise<Result<SaveBundle>> {
  try {
    if (typeof file !== 'object' || file === null || typeof (file as Blob).arrayBuffer !== 'function') {
      return fail('file-unreadable', 'not a file');
    }
    const blob = file as Blob;
    if (blob.size > LIMITS.fileBytes) return fail('too-large', `file is ${blob.size} bytes`);
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await blob.arrayBuffer());
    } catch (e) {
      return fail('file-unreadable', describe(e));
    }
    if (bytes.length === 0) return fail('file-unreadable', 'empty file');
    if (bytes[0] === 0x4c && bytes[1] === 0x46) return decodeContainer(bytes);
    // Maybe someone saved the text code into a file.
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return fail('file-unreadable', 'neither a save file nor text');
    }
    const result = decodeSaveCode(text, story, now);
    if (!result.ok && (result.error.code === 'code-malformed' || result.error.code === 'code-empty')) {
      return fail('file-unreadable', result.error.detail);
    }
    return result;
  } catch (e) {
    return fail('file-unreadable', describe(e));
  }
}

/** Starts a browser download of an exported file. Returns false where there is no page. */
export function downloadFile(file: FerryFile): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  try {
    const url = URL.createObjectURL(file.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch {
    return false;
  }
}
