/**
 * One night of ink, driven the way story/README.md says ("How the engine
 * drives a night"). The runner knows ink; it knows nothing of timing, the
 * picture or the screen.
 */
import { Story } from 'inkjs';
import { choiceSetKind, parseChoice, parseLine } from './parse';
import type { StoryGlobals, StoryLine, StoryStep, StoryValue } from './types';

export const ROUGH = 0;
export const SMOOTH = 1;
export type Ride = typeof ROUGH | typeof SMOOTH;

/** The only story variables the engine may write (state.ink section 1). */
const ENGINE_INPUTS = new Set(['ride', 'ride_overall']);

const LEDGER_FLOW = 'ledger';

type Vars = Record<string, unknown>;

export class NightRunner {
  private story: Story | null;
  private readonly names: string[];
  private readonly defaultValues: StoryGlobals;
  /** Runtime errors and warnings from ink, newest last. Never thrown at the player. */
  readonly problems: string[] = [];
  ended = false;

  /** `json` is the compiled night (text or parsed). */
  constructor(json: string | object) {
    const story = new Story(json as string);
    story.onError = (message) => {
      this.problems.push(String(message));
    };
    this.story = story;
    // The names of every global, read once from ink's own state. Public API only.
    const state = JSON.parse(story.state.toJson()) as { variablesState?: Record<string, unknown> };
    this.names = Object.keys(state.variablesState ?? {});
    // toJson only lists variables that differ from their defaults in some
    // versions; ask the story for every name it declares to be sure.
    const declared = (story as unknown as { variablesState: { _defaultGlobalVariables?: Map<string, unknown>; _globalVariables?: Map<string, unknown> } })
      .variablesState;
    const all = declared._globalVariables ?? declared._defaultGlobalVariables;
    if (all) for (const k of all.keys()) if (!this.names.includes(k)) this.names.push(k);
    this.defaultValues = this.globals();
  }

  private get s(): Story {
    if (!this.story) throw new Error('This night has been disposed.');
    return this.story;
  }
  private get vars(): Vars {
    return this.s.variablesState as unknown as Vars;
  }

  /** Every global at its value before any line ran. */
  defaults(): StoryGlobals {
    return { ...this.defaultValues };
  }

  has(name: string): boolean {
    return this.names.includes(name);
  }

  get(name: string): StoryValue | undefined {
    if (!this.has(name)) return undefined;
    const v = this.vars[name];
    return typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string' ? v : undefined;
  }

  num(name: string): number {
    const v = this.get(name);
    return typeof v === 'number' ? v : v === true ? 1 : 0;
  }

  /** Every global, by name. */
  globals(): StoryGlobals {
    const out: StoryGlobals = {};
    for (const name of this.names) {
      const v = this.vars[name];
      if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') out[name] = v;
    }
    return out;
  }

  /**
   * README step 2: copy saved globals in by name. Names the story lacks are
   * skipped; names the save lacks keep the story's default. A value of the
   * wrong type (a damaged save) is skipped too.
   */
  applyGlobals(saved: Readonly<StoryGlobals>): void {
    for (const name of this.names) {
      if (!Object.prototype.hasOwnProperty.call(saved, name)) continue;
      const value = saved[name];
      const now = this.vars[name];
      if (typeof value !== typeof now) continue;
      this.vars[name] = value;
    }
  }

  /** The engine's own inputs. Anything else is ink's to write. */
  setEngineInput(name: 'ride' | 'ride_overall', value: Ride): void {
    if (ENGINE_INPUTS.has(name) && this.has(name)) this.vars[name] = value;
  }

  /** For the debug panel only. */
  debugSet(name: string, value: StoryValue): boolean {
    if (!this.has(name) || typeof this.vars[name] !== typeof value) return false;
    this.vars[name] = value;
    return true;
  }

  /** Resume a save point, or skip the recap: `jump('jetty')`. */
  jump(path: string): boolean {
    try {
      this.s.ChoosePathString(path);
      this.ended = false;
      return true;
    } catch (e) {
      this.problems.push(`jump ${path}: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }

  /**
   * The next thing the story has: a line, a set of choices, or the end.
   * `ride` is written before every Continue (README: "The ride"). A
   * `# losable` line comes back with `lost: true` when the ride is rough.
   */
  next(ride: Ride): StoryStep {
    const s = this.s;
    while (s.canContinue) {
      this.setEngineInput('ride', ride);
      const text = s.Continue() ?? '';
      const line = parseLine(text, s.currentTags);
      if (!line) continue;
      if (line.tags.losable && ride === ROUGH) line.lost = true;
      return { type: 'line', line };
    }
    const cs = s.currentChoices;
    if (cs.length > 0) {
      const choices = cs.map((c, i) => parseChoice(i, c.text, c.tags));
      return { type: 'choices', choices, setKind: choiceSetKind(choices) };
    }
    this.ended = true;
    return { type: 'end' };
  }

  choose(index: number): void {
    this.s.ChooseChoiceIndex(index);
  }

  /** The exact place in the story, for a save taken between two lines. */
  stateJson(): string {
    return this.s.state.toJson();
  }

  /** Back to an exact place. False if this text does not fit this story (it changed since the save). */
  loadStateJson(json: string): boolean {
    try {
      this.s.state.LoadJson(json);
      this.ended = false;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * The player examines a ledger object. Runs `examine_<id>` in its own flow
   * and comes back to where the story was. It shares the variables, so it may
   * set a clue. Returns [] if there is no such knot.
   */
  examine(itemId: string): StoryLine[] {
    const s = this.s;
    const lines: StoryLine[] = [];
    let switched = false;
    try {
      s.SwitchFlow(LEDGER_FLOW);
      switched = true;
      s.ChoosePathString(`examine_${itemId}`);
      let guard = 0;
      while (s.canContinue && guard++ < 40) {
        const line = parseLine(s.Continue() ?? '', s.currentTags);
        if (line) lines.push(line);
      }
    } catch (e) {
      this.problems.push(`examine_${itemId}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (switched) {
        try {
          s.RemoveFlow(LEDGER_FLOW);
        } catch {
          try {
            s.SwitchToDefaultFlow();
          } catch {
            /* nothing more to do */
          }
        }
      }
    }
    return lines;
  }

  /** Lets go of the story so the night's memory can be freed. */
  dispose(): void {
    this.story = null;
  }
  get disposed(): boolean {
    return this.story === null;
  }
}
