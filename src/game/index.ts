/**
 * The game layer: the night flow over the ink story.
 *
 *   const game = createGame({ world, audio, saves, loader });
 *   createUI(document.body, game, { world, saves });   // src/ui
 *
 * `world`, `audio` and `saves` are the ports of ./ports.ts. `MockWorld` and
 * `MockAudio` stand in for the picture and the sound.
 */
import { Game, type GameDeps } from './game';

export function createGame(deps: GameDeps): Game {
  return new Game(deps);
}

export * from './ports';
export {
  Game,
  orderForScreen,
  townFromGlobals,
  townStateOf,
  emptyTown,
  hashLineId,
  parseResumeBlob,
  type GameDeps,
  type GameEvents,
  type Screen,
  type ChoiceSetView,
  type LinePresentation,
  type LogEntry,
  type NextCard,
  type ExamineResult,
  type ResumeBlob,
} from './game';
export { RideTracker, RIDE_DEFAULTS, type RideOptions } from './ride';
export { TIMING, speechMs } from './timing';
export { MockWorld, type MockWorldOptions } from './mockWorld';
export { MockAudio } from './mockAudio';
export { Emitter } from './emitter';
