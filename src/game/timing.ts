/** How long things stay on screen. All in milliseconds. */
import type { StoryLine } from '../story';

export const TIMING = {
  /** A spoken line in timed mode: base + per word (the same sum story/check/walk.mjs uses). */
  speechBase: 1000,
  speechPerWord: 360,
  speechMin: 1700,
  /** A tap is ignored for this long after a line appears, so a double tap cannot skip a line unread. */
  tapGuard: 220,
  /** A stage direction that is not shown: time for the picture to do it. */
  dirHidden: 1400,
  /** ...and when it carries nothing for the picture or the ear. */
  dirBare: 500,
  /** A stage direction shown in words (described mode). */
  dirShownBase: 1400,
  dirShownPerWord: 300,
  /** A line written in the ledger. */
  ledger: 2200,
  /** A sound caption. */
  sound: 2600,
  /** A line lost to a rough ride: the name and a dash. */
  lost: 1300,
  /** The night's own title card. */
  titleCard: 3400,
  /** Replies in timed mode: after this the silence choice is taken. */
  replyTimeout: 12_000,
  /** The bell on the jetty only counts once the choices have been up this long. */
  bellGuard: 700,
} as const;

export function wordCount(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export function speechMs(text: string): number {
  return Math.max(TIMING.speechMin, TIMING.speechBase + wordCount(text) * TIMING.speechPerWord);
}

/** True when a hidden stage direction gives the picture or the ear something to do. */
export function hasCues(line: StoryLine): boolean {
  const t = line.tags;
  return (
    t.act.length > 0 || t.look.length > 0 || t.sfx.length > 0 || t.show.length > 0 || t.hide.length > 0 ||
    t.cam !== null || t.do.length > 0 || t.phase !== null
  );
}
