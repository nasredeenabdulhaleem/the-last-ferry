/**
 * Saving for The Last Ferry. Everything lives on the device; there is no
 * server and no account. Nothing in here throws: calls that can fail return
 * `Result<T>` = `{ ok: true, value }` or `{ ok: false, error }`, where
 * `error.message` is plain English that can be shown to the player.
 *
 * START
 *   const saves = createSaveManager({ story: { schema, defaults } });
 *     `schema` is the ink `story_schema`; `defaults` is every ink global with
 *     its starting value. On load, variables a save lacks take the default and
 *     variables the story no longer has are kept.
 *   saves.storageStatus            { mode: 'device' | 'memory', problem, message }
 *   saves.takeStorageWarning()     the warning text once, then null: show it once
 *   saves.settings.load() / .get() / .update({ textSize: 'large' }) / .reset()
 *     settings are stored apart from the slots, under their own versioned key
 *
 * START SCREEN
 *   saves.getContinue()            SaveMeta of the line played last, or null:
 *                                  night, nightTitle, scene, playtimeMs,
 *                                  updatedAt, town (for the picture), thumbnail
 *   saves.listSlots()              the three slots: state, main, latest, branches
 *   saves.load(id)                 -> { save, recovered, migratedFrom, storyChanged }
 *   saves.newGame(slot, { inkState, nightTitle }, { overwrite })
 *   saves.deleteSlot(slot)
 *
 * WHILE PLAYING (a SaveGame is the whole state; build a new object each time)
 *   saves.autosave(save)           after every choice and scene. Cheap: written
 *                                  about 0.6 s later, at most 2 s later, and at
 *                                  once when the tab is hidden or closed
 *   saves.saveNow(save)            write immediately
 *   saves.beginNight(save)         at the first scene of a night: also keeps the
 *                                  checkpoint that replaying starts from
 *   saves.finishNight(save, text)  at the end of a night: marks it finished
 *   saves.flush()                  write anything waiting
 *
 * REPLAY (text for the player is in SAVE_TEXT)
 *   saves.listReplayableNights(lineId)
 *   saves.startReplay(slot, night) a separate line that starts at the beginning
 *                                  of that night; the original is never written
 *   saves.listBranches(slot) / saves.deleteBranch(id)
 *
 * ANOTHER DEVICE (the player-facing words are in SAVE_TEXT)
 *   await saves.exportCode(lineId) the SHORT code, "FERRY2-ABCDE-...", a few
 *                                  hundred characters: variables, ledger and
 *                                  scene at the START OF THE CURRENT SCENE,
 *                                  which is where the other device continues.
 *                                  Needs `story` (above); without it, and with
 *                                  { format: 'full' }, the long "FERRY1-..."
 *                                  code of the whole save comes out instead
 *   await saves.exportFile(slot)   { blob, filename }: everything, the exact
 *                                  line, finished nights and replays too;
 *                                  downloadFile(file) starts the download
 *   saves.importCode(text, slot, { overwrite })     reads both kinds of code
 *   await saves.importFile(file, slot, { overwrite })
 *   encodeSaveCode(save, { story }) / decodeSaveCode(text, story) do the same
 *   without storage; atSavePoint(save) is exactly what a short code says
 *
 * NAMES
 *   nightLabel(13, ...) is "One year later" (the last scene is kept as night
 *   13); nightName(n) is the same helper the UI uses (src/story).
 *
 * VERSIONS
 *   A save carries `version` (now 3). Older saves are upgraded on load by the
 *   steps in migrate.ts; a save from a newer game is refused and left as it is.
 */
export * from './types';
export { SAVE_TEXT, ERROR_TEXT, nightLabel, nightLabelInline, nightName, isEpilogue, formatPlaytime } from './strings';
export {
  NAMESPACE,
  MemoryBackend,
  LocalStorageBackend,
  SafeStorage,
  openDeviceStorage,
  probeStorage,
  type StorageBackend,
  type StorageStatus,
  type StorageProblem,
} from './backend';
export {
  SETTINGS_VERSION,
  SETTINGS_KEY,
  DEFAULT_SETTINGS,
  SettingsStore,
  defaultSettings,
  normalizeSettings,
  type Settings,
  type TextSize,
  type LineAdvance,
  type Volumes,
  type LoadedSettings,
} from './settings';
export {
  migrateToCurrent,
  migrateV1toV2,
  migrateV2toV3,
  detectVersion,
  applyStoryContract,
  type StoryContract,
  type SaveV1,
  type SaveV2,
} from './migrate';
export { validateSaveGame, sanitizeThumbnail } from './validate';
export {
  CODE_PREFIX,
  FILE_EXTENSION,
  encodeSaveCode,
  decodeSaveCode,
  encodeSaveFile,
  decodeSaveFile,
  encodeContainer,
  decodeContainer,
  formatCode,
  parseCode,
  parseAnyCode,
  codeBundle,
  downloadFile,
  type FerryFile,
  type EncodeOptions,
  type CodeOptions,
} from './code';
export { SHORT_VERSION, atSavePoint, sameShortContent, encodeShortBytes, decodeShortBytes, storyTableHash, type ShortEncoded } from './short';
export {
  SaveManager,
  createSaveManager,
  metaOf,
  withNightRecord,
  withNightFinished,
  type SaveManagerOptions,
  type LoadedGame,
  type SlotSummary,
  type ReplayableNight,
  type NewGameInit,
} from './manager';
