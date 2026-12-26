/**
 * The ink story runtime. Ink sources live in /story; story/README.md is the
 * contract this folder implements.
 *
 *   const loader = createBrowserNightLoader();
 *   const data = await loader.load(1);            // null: not written yet
 *   const runner = new NightRunner(data.json);
 *   runner.applyGlobals(save.story.globals);      // before the first step
 *   const step = runner.next(SMOOTH);             // line | choices | end
 */
export * from './types';
export { parseLine, parseChoice, parseTags, choiceSetKind, formatClock } from './parse';
export { NightRunner, ROUGH, SMOOTH, type Ride } from './runner';
export {
  createNightLoader,
  createBrowserNightLoader,
  fetchNightSource,
  hashText,
  nightFile,
  type NightData,
  type NightLoader,
  type StoryManifest,
} from './loader';
export { PEOPLE, personIdOf, personName, speakerOf, nightTitle, itemName, NIGHT_TITLES, TOTAL_NIGHTS, EPILOGUE, nightName } from './people';
