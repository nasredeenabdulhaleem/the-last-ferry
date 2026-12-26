// Player settings. Kept under their own key with their own version, apart
// from the save slots: deleting or importing a save never touches them.
import { NAMESPACE, type SafeStorage } from './backend';

export const SETTINGS_VERSION = 1 as const;
export const SETTINGS_KEY = `${NAMESPACE}settings`;

export type TextSize = 'small' | 'medium' | 'large';
/** 'tap': each line waits for a tap. 'timed': lines move on by themselves. */
export type LineAdvance = 'tap' | 'timed';

export interface Volumes {
  master: number;
  music: number;
  ambience: number;
  effects: number;
  voices: number;
}

export interface Settings {
  version: typeof SETTINGS_VERSION;
  textSize: TextSize;
  lineAdvance: LineAdvance;
  subtitles: boolean;
  reducedMotion: boolean;
  /** Story mode: steering is taken care of, nothing can be failed. */
  storyMode: boolean;
  volume: Volumes;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  version: SETTINGS_VERSION,
  textSize: 'medium',
  lineAdvance: 'tap',
  subtitles: true,
  reducedMotion: false,
  storyMode: false,
  volume: Object.freeze({ master: 1, music: 0.8, ambience: 0.8, effects: 0.8, voices: 1 }),
});

export function defaultSettings(overrides: Partial<Omit<Settings, 'version' | 'volume'>> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...overrides, version: SETTINGS_VERSION, volume: { ...DEFAULT_SETTINGS.volume } };
}

const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  typeof v === 'string' && (options as readonly string[]).includes(v) ? (v as T) : fallback;
const flag = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const level = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

/** Upgrades older settings shapes. There is only version 1 so far. */
const SETTINGS_STEPS: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {};

/**
 * Builds valid settings from anything. Settings are never worth failing over:
 * a field that is missing or wrong takes its default (or `base`'s value).
 */
export function normalizeSettings(raw: unknown, base: Settings = defaultSettings()): Settings {
  let o: Record<string, unknown> = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {};
  let v = typeof o.version === 'number' && Number.isInteger(o.version) ? o.version : SETTINGS_VERSION;
  while (v < SETTINGS_VERSION) {
    const step = SETTINGS_STEPS[v];
    if (!step) break;
    o = step(o);
    v++;
  }
  const vol = typeof o.volume === 'object' && o.volume !== null ? (o.volume as Record<string, unknown>) : {};
  return {
    version: SETTINGS_VERSION,
    textSize: oneOf(o.textSize, ['small', 'medium', 'large'], base.textSize),
    lineAdvance: oneOf(o.lineAdvance, ['tap', 'timed'], base.lineAdvance),
    subtitles: flag(o.subtitles, base.subtitles),
    reducedMotion: flag(o.reducedMotion, base.reducedMotion),
    storyMode: flag(o.storyMode, base.storyMode),
    volume: {
      master: level(vol.master, base.volume.master),
      music: level(vol.music, base.volume.music),
      ambience: level(vol.ambience, base.volume.ambience),
      effects: level(vol.effects, base.volume.effects),
      voices: level(vol.voices, base.volume.voices),
    },
  };
}

export interface LoadedSettings {
  settings: Settings;
  /**
   * 'stored': read from the device. 'default': nothing stored yet.
   * 'repaired': what was stored was damaged in part; good fields were kept.
   * 'too-new': written by a newer game; left untouched, defaults used.
   */
  source: 'stored' | 'default' | 'repaired' | 'too-new';
}

export class SettingsStore {
  private current: Settings | null = null;
  private tooNew = false;

  constructor(
    private readonly storage: SafeStorage,
    private readonly base: Settings = defaultSettings(),
  ) {}

  load(): LoadedSettings {
    const text = this.storage.get(SETTINGS_KEY);
    if (text === null) {
      this.current = { ...this.base, volume: { ...this.base.volume } };
      return { settings: this.get(), source: 'default' };
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      raw = null;
    }
    if (typeof raw === 'object' && raw !== null && typeof (raw as { version?: unknown }).version === 'number') {
      if ((raw as { version: number }).version > SETTINGS_VERSION) {
        this.tooNew = true;
        this.current = { ...this.base, volume: { ...this.base.volume } };
        return { settings: this.get(), source: 'too-new' };
      }
    }
    this.current = normalizeSettings(raw, this.base);
    const same = raw !== null && JSON.stringify(this.current) === JSON.stringify(raw);
    return { settings: this.get(), source: same ? 'stored' : 'repaired' };
  }

  /** The settings in use. A copy; change them with `update`. */
  get(): Settings {
    if (!this.current) this.load();
    const s = this.current!;
    return { ...s, volume: { ...s.volume } };
  }

  /** Changes some settings and stores them at once. Returns the new settings. */
  update(patch: Partial<Omit<Settings, 'version' | 'volume'>> & { volume?: Partial<Volumes> }): Settings {
    const now = this.get();
    this.current = normalizeSettings({ ...now, ...patch, volume: { ...now.volume, ...(patch.volume ?? {}) } }, now);
    // Settings from a newer game are not overwritten; changes last for this session.
    if (!this.tooNew) this.storage.set(SETTINGS_KEY, JSON.stringify(this.current));
    return this.get();
  }

  reset(): Settings {
    this.current = { ...this.base, volume: { ...this.base.volume } };
    if (!this.tooNew) this.storage.set(SETTINGS_KEY, JSON.stringify(this.current));
    return this.get();
  }
}
