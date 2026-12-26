import type { AudioPort, Game, SavePort, WorldPort } from '../game';
import type { DialogStack } from './dialogs';
import type { UiPrefs } from './prefs';

export type LedgerTab = 'fares' | 'clues' | 'objects' | 'nights';

/** What every part of the screen can reach. */
export interface UiContext {
  root: HTMLElement;
  game: Game;
  world: WorldPort;
  saves: SavePort;
  audio: AudioPort;
  prefs: UiPrefs;
  dialogs: DialogStack;
  /** Lantern gold as a CSS colour (from the world's palette). */
  gold: string;
  /** The year the ledger is being written in. The banknote says the year after. */
  year: number;
  toast(text: string, kind?: 'info' | 'warn'): void;
  /** Say something to screen readers without showing it. */
  announce(text: string): void;
  openLedger(tab?: LedgerTab): void;
  closeLedger(): void;
  ledgerIsOpen(): boolean;
  openSettings(): void;
  openLog(): void;
  openPause(): void;
  /** Re-apply text size, calm mode and so on after a settings change. */
  applyLook(): void;
  /** Redraw the start screen (after a save was made, deleted or loaded). */
  refreshStart(): void;
}
