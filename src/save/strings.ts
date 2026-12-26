// Every sentence the save system wants the player to read, in one place.
// Plain English. The UI shows these as they are.
import type { SaveErrorCode } from './types';

export function nightLabel(night: number, title: string): string {
  return title ? `Night ${night}: ${title}` : `Night ${night}`;
}

export function formatPlaytime(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export const SAVE_TEXT = {
  continueLabel: (night: number, title: string) => `Continue: ${nightLabel(night, title)}`,
  emptySlot: 'Empty',
  slotName: (slot: number) => `Save ${slot + 1}`,

  autosave: 'The game saves by itself after every choice and every scene, on this device.',

  replayTitle: 'Replay a night',
  replayExplanation:
    'Replaying a night starts a separate copy of your story from the beginning of that night. ' +
    'Your original story is kept exactly as it is, and you can go back to it at any time. ' +
    'Choices you make in the replay change only the replay.',
  replayConfirm: (night: number, title: string) =>
    `Start a replay of ${nightLabel(night, title)}? Your original story will not change.`,
  replayLabel: (night: number, title: string) => `Replay of ${nightLabel(night, title).replace(/^N/, 'n')}`,
  replayListEmpty: 'Finish a night and it will appear here.',
  replayDelete: 'Delete this replay? Your original story is not affected.',
  replayNotAvailable:
    'This night cannot be replayed here. Nights finished before the save was moved by code cannot be replayed; use a save file to keep them.',

  storageBlocked:
    'This browser is not letting the game save on this device (this happens in private windows, or when site storage is turned off). ' +
    'You can keep playing, but your progress will be lost when you close this tab. ' +
    'To keep it, use "Continue on another device" in the menu and copy the code.',
  storageFull:
    'The storage for this site is full, so the game can no longer save on this device. ' +
    'You can keep playing, but new progress will be lost when you close this tab. ' +
    'To keep it, use "Continue on another device" in the menu and copy the code.',

  exportTitle: 'Continue on another device',
  exportExplanation:
    'Copy this code, or save it as a file, and open it in the game on your other device. No account is needed. ' +
    'The code carries your story up to this moment. The file also carries your finished nights and replays.',
  importExplanation: 'Paste a code from another device, or choose a .ferry file.',
  importOverwrite: (slot: number) => `Save ${slot + 1} already has a story in it. Replace it?`,
  importDone: (night: number, title: string) => `Loaded. You are on ${nightLabel(night, title).replace(/^N/, 'n')}.`,
  deleteSlot: (slot: number) => `Delete save ${slot + 1} and its replays? This cannot be undone.`,
  recovered: 'The last save was damaged, so the game went back to the one just before it. You have lost a few seconds at most.',
} as const;

export const ERROR_TEXT: Record<SaveErrorCode, string> = {
  'not-found': 'There is no save here.',
  corrupt: 'This save is damaged and cannot be opened.',
  invalid: 'This save has something in it that the game does not understand, so it was not loaded.',
  'too-new':
    'This save was made with a newer version of the game. Reload the page to get the latest version, then try again. The save has not been changed.',
  'story-too-new':
    'This save comes from a newer version of the story. Reload the page to get the latest version, then try again. The save has not been changed.',
  'too-large': 'This save is too large to store.',
  'write-failed': 'The game could not save just now. Your earlier save is still safe.',
  'slot-occupied': 'This save slot already has a story in it.',
  'bad-slot': 'There is no such save slot.',
  'night-not-replayable': SAVE_TEXT.replayNotAvailable,
  'too-many-branches': 'You have the most replays this save can hold. Delete an old replay to start a new one.',
  'not-a-branch': 'Only replays can be deleted here. To remove the original story, delete the whole save.',
  'code-empty': 'Paste your code first.',
  'code-malformed':
    'This does not look like a Last Ferry code. Check that you copied all of it, from FERRY to the last letter.',
  'code-truncated': 'The end of this code is missing. Copy the whole code and try again.',
  'code-checksum':
    'This code has a mistake in it, maybe a wrong or missing letter. Copy it again from the other device.',
  'code-version': 'This code was made with a newer version of the game. Reload the page to get the latest version, then try again.',
  'file-unreadable': 'This file could not be read. Choose a .ferry file saved from the game.',
};
