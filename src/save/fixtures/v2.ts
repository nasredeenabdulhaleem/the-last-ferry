// A save as version 2 wrote it. Synthetic, kept to prove that old saves
// still load. Do not "fix" this file.
export const SAVE_V2: unknown = {
  version: 2,
  id: 'm-4t9x2k7p1',
  slot: 0,
  night: 5,
  nightTitle: 'Gate Nine',
  scene: 'fog',
  inkState:
    '{"flows":{"DEFAULT_FLOW":{"callstack":{"threads":[{"callstack":[{"exp":false,"type":0}],"threadIndex":0}],"threadCounter":0},"outputStream":["^The fog came in from the far shore.","\\n"],"choiceThreads":{},"currentChoices":[]}},"currentFlowName":"DEFAULT_FLOW","variablesState":{"proof":2},"evalStack":[],"visitCounts":{"night4.fog":1},"turnIndices":{},"turnIdx":112,"storySeed":9,"previousRandom":3,"inkSaveVersion":10,"inkFormatVersion":21}',
  globals: { story_schema: 1, proof: 2, kept_note: false, shop: 'gap', trust_dauda: 4, boots_seen: true },
  storySchema: 1,
  ledger: {
    fares: [
      { night: 1, passenger: 'banker', paid: 200 },
      { night: 2, passenger: 'shopkeeper', paid: 150 },
      { night: 3, passenger: 'groom', paid: 0 },
      { night: 4, passenger: 'hooded-girl', paid: 50 },
    ],
    clues: [
      { id: 'note-date', night: 1 },
      { id: 'shop-glow', night: 2 },
      { id: 'yellow-boots', night: 4 },
    ],
    objects: ['banknote', 'tin-whistle'],
  },
  playtimeMs: 5_400_000,
  updatedAt: 1_780_000_000_000,
  town: { lights: 0.6 },
};
