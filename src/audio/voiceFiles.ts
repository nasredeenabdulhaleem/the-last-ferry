/**
 * Finds a recording for a line, if the owner has dropped one into
 * assets/audio/voices/. Pure logic: the list of files comes in from outside
 * (voiceGlob.ts gives the real one, tests give a made-up one).
 *
 * The naming rule lives in assets/audio/voices/README.md:
 *
 *   assets/audio/voices/<character>/<night>/<line-id>.<ext>
 */

/** Formats, in the order they are tried. */
export const VOICE_EXTENSIONS = ['ogg', 'm4a', 'mp3', 'wav'] as const;
export type VoiceExtension = (typeof VOICE_EXTENSIONS)[number];

/** A night number 1..12, the last scene a year later, or a line used on any night. */
export type NightKey = number | 'epilogue' | 'any';

export function nightFolder(night: NightKey): string {
  if (night === 'epilogue' || night === 'any') return night;
  const nn = Math.max(1, Math.min(12, Math.round(Number(night)) || 1));
  return 'n' + String(nn).padStart(2, '0');
}

export interface VoiceFile {
  /** The speaker key: a character id, or a minor character's slug. */
  readonly character: string;
  /** 'n01'..'n12', 'epilogue' or 'any'. */
  readonly night: string;
  readonly lineId: string;
  readonly ext: VoiceExtension;
  readonly url: string;
}

const PATH_RE = /(?:^|\/)voices\/([^/]+)\/([^/]+)\/([^/]+)\.([a-z0-9]+)$/;
const NIGHT_RE = /^(n(0[1-9]|1[0-2])|epilogue|any)$/;
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Read a path under voices/. Returns null (and a reason) if it breaks the naming rule. */
export function parseVoicePath(path: string): Omit<VoiceFile, 'url'> | { error: string } {
  const m = PATH_RE.exec(path);
  if (!m) return { error: 'must be voices/<character>/<night>/<line-id>.<ext>' };
  const [, character, night, lineId, ext] = m as unknown as [string, string, string, string, string];
  if (!ID_RE.test(character)) {
    return { error: `character folder "${character}" must be lowercase letters, digits and hyphens` };
  }
  if (!NIGHT_RE.test(night)) return { error: `night folder "${night}" must be n01..n12, epilogue or any` };
  if (!ID_RE.test(lineId)) return { error: `line id "${lineId}" must be lowercase letters, digits and hyphens` };
  if (!(VOICE_EXTENSIONS as readonly string[]).includes(ext)) {
    return { error: `extension ".${ext}" must be one of ${VOICE_EXTENSIONS.join(', ')}` };
  }
  return { character, night, lineId, ext: ext as VoiceExtension };
}

export class VoiceLibrary {
  private readonly byKey = new Map<string, VoiceFile[]>();
  /** Files that are in the folder but do not follow the naming rule. */
  readonly problems: string[] = [];
  /** Character folders found, so a misspelt one can be noticed. */
  readonly folders = new Set<string>();

  /** `files` maps a path (any prefix, ending in voices/<character>/<night>/<id>.<ext>) to its URL. */
  constructor(files: Readonly<Record<string, string>> = {}) {
    for (const [path, url] of Object.entries(files)) {
      const parsed = parseVoicePath(path);
      if ('error' in parsed) {
        this.problems.push(`${path}: ${parsed.error}`);
        continue;
      }
      this.folders.add(parsed.character);
      const key = `${parsed.character}/${parsed.night}/${parsed.lineId}`;
      const list = this.byKey.get(key) ?? [];
      list.push({ ...parsed, url });
      list.sort((a, b) => VOICE_EXTENSIONS.indexOf(a.ext) - VOICE_EXTENSIONS.indexOf(b.ext));
      this.byKey.set(key, list);
    }
  }

  get size(): number {
    let count = 0;
    for (const list of this.byKey.values()) count += list.length;
    return count;
  }

  /**
   * Recordings for a line, best first: the exact night (each format in order),
   * then the `any` folder. Empty if there is none, and the murmur plays instead.
   */
  find(character: string, night: NightKey, lineId: string): VoiceFile[] {
    const exact = this.byKey.get(`${character}/${nightFolder(night)}/${lineId}`) ?? [];
    const any = night === 'any' ? [] : (this.byKey.get(`${character}/any/${lineId}`) ?? []);
    return [...exact, ...any];
  }
}

/** Where a recording for this line would have to be saved (first choice of format). */
export function expectedVoicePath(character: string, night: NightKey, lineId: string): string {
  return `assets/audio/voices/${character}/${nightFolder(night)}/${lineId}.ogg`;
}
