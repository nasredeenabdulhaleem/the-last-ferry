/**
 * Small preferences that belong to the screen and are not in the save
 * system's Settings: for now only the described mode. Kept under their own
 * key; if storage is blocked they simply last for the session.
 */
const KEY = 'last-ferry:ui-prefs';

export interface UiPrefs {
  /** Show stage directions in words, for players who cannot see the picture. */
  describe: boolean;
}

export function loadUiPrefs(): UiPrefs {
  const prefs: UiPrefs = { describe: false };
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as Partial<UiPrefs> | null;
    if (raw && typeof raw.describe === 'boolean') prefs.describe = raw.describe;
  } catch {
    /* defaults */
  }
  return prefs;
}

export function saveUiPrefs(prefs: UiPrefs): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* session only */
  }
}
